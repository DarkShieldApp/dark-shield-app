import 'server-only';
import { abuseCode, abuseMessage, abuseStatus } from './anti-abuse';

import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ALLOWED_EVIDENCE_TYPES,
  EVIDENCE_MAX_FILES,
  EVIDENCE_SIGNATURE_BYTES,
  EVIDENCE_STORAGE_EXTENSIONS,
  validateEvidenceDeclaration,
  isValidEvidenceName,
  validateEvidenceFile,
  type EvidenceBatchError,
  type EvidenceKind,
} from '../lib/evidences/rules';
import {
  EvidenceApiError,
  authorize,
  checkReadError,
  type RequestContext,
} from './evidence-access';
import { recalculateReportCredibility } from './credibility';
import { createServerSecretClient } from './supabase';
import { reencodeEvidenceImage } from './evidence-images';

import { isUuid } from '../lib/uuid';
import { decodeCursor, encodeCursor } from './cursor';

/**
 * Evidencias de reportes (HU-06/T4). Contrato en docs/domain-design.md y
 * docs/api/openapi.yaml. El Bearer identifica al usuario. Solo el servidor
 * publica la copia recodificada y la RPC revalida el permiso al confirmar.
 */
export const EVIDENCE_BUCKET = 'report-evidences';

/** Caducidad de las URL firmadas de lectura (rango acordado: 60 s a 5 min). */
export const EVIDENCE_SIGNED_URL_SECONDS = 120;

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 50;

export interface EvidenceResource {
  id: string;
  reportId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  moderationStatus: string;
  createdAt: string;
}

export interface EvidenceListItem extends EvidenceResource {
  url: string;
  urlExpiresAt: string;
}

export interface EvidenceServiceOptions {
  /** Cliente ya creado (pruebas); por defecto, uno sin privilegios con el token. */
  client?: SupabaseClient;
  writer?: SupabaseClient;
  reencode?: (bytes: Uint8Array, kind: EvidenceKind) => Promise<Uint8Array>;
  newId?: () => string;
  now?: () => Date;
  logError?: (message: string, error: unknown) => void;
  /**
   * Recálculo de la credibilidad tras guardar (HU-06/T5); por defecto,
   * `recalculateReportCredibility` (HU-09/T2) con el lector de agregados del servidor.
   */
  recalculateCredibility?: typeof recalculateReportCredibility;
  /**
   * Se llama tras guardar la evidencia y recalcular la credibilidad; un fallo
   * se registra y no cambia la respuesta.
   */
  onEvidenceSaved?: (evidence: EvidenceResource) => Promise<void>;
}

interface BodyContext extends RequestContext {
  readBody: () => Promise<unknown>;
}

interface ListContext extends RequestContext {
  searchParams: URLSearchParams;
}

interface EvidenceRow {
  id: string;
  report_id: string;
  storage_path?: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  moderation_status: string;
  created_at: string;
}

const RESOURCE_COLUMNS =
  'id, report_id, original_name, mime_type, size_bytes, moderation_status, created_at';

const defaultLogError = (message: string) => console.error(message);

function rejected(details: EvidenceBatchError[]): EvidenceApiError {
  return new EvidenceApiError(
    400,
    'EVIDENCE_REJECTED',
    'Alguno de los archivos no se puede aceptar como evidencia.',
    details,
  );
}

function invalidRequest(message: string): EvidenceApiError {
  return new EvidenceApiError(400, 'INVALID_REQUEST', message);
}

const storageFailed = () =>
  new EvidenceApiError(
    500,
    'EVIDENCE_STORAGE_FAILED',
    'No se pudo completar la operación en el almacenamiento de evidencias.',
  );

const persistenceFailed = () =>
  new EvidenceApiError(
    500,
    'EVIDENCE_PERSISTENCE_FAILED',
    'No se pudo completar la operación en la base de datos.',
  );

function toResource(row: EvidenceRow): EvidenceResource {
  return {
    id: row.id,
    reportId: row.report_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    moderationStatus: row.moderation_status,
    createdAt: row.created_at,
  };
}

async function readObjectBody(
  readBody: () => Promise<unknown>,
): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await readBody();
  } catch {
    throw invalidRequest('El cuerpo de la petición no es un JSON válido.');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalidRequest('El cuerpo de la petición debe ser un objeto JSON.');
  }
  return value as Record<string, unknown>;
}

async function removeObjects(
  client: SupabaseClient,
  paths: string[],
  logError: (message: string, error: unknown) => void,
) {
  try {
    const { error } = await client.storage.from(EVIDENCE_BUCKET).remove(paths);
    if (error) throw error;
  } catch {
    logError('No se pudo completar la limpieza de la subida.', null);
  }
}

function objectPath(
  userId: string,
  reportId: string,
  id: string,
  kind: EvidenceKind,
) {
  return `${userId}/${reportId}/${id}.${EVIDENCE_STORAGE_EXTENSIONS[kind]}`;
}

/** Paso 1 del contrato: valida lo declarado y devuelve URL firmadas de subida. */
export async function requestEvidenceUploads(
  context: BodyContext,
  options: EvidenceServiceOptions = {},
): Promise<{
  uploads: {
    uploadId: string;
    path: string;
    token: string;
    signedUrl: string;
  }[];
}> {
  const { client, userId, reportId } = await authorize(context, options, true);
  const body = await readObjectBody(context.readBody);
  const files = body.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw invalidRequest('Indica al menos un archivo en "files".');
  }
  if (files.length > EVIDENCE_MAX_FILES) {
    throw rejected([{ index: null, code: 'EVIDENCE_TOO_MANY' }]);
  }

  const declarations = files.map((file: unknown) => {
    const record = file as Record<string, unknown> | null;
    if (
      typeof record !== 'object' ||
      record === null ||
      typeof record.name !== 'string' ||
      typeof record.type !== 'string' ||
      typeof record.size !== 'number'
    ) {
      throw invalidRequest(
        'Cada archivo debe indicar "name" y "type" como texto y "size" como número.',
      );
    }
    return {
      name: record.name,
      type: record.type,
      size: record.size,
    };
  });

  const errors: EvidenceBatchError[] = [];
  const kinds: EvidenceKind[] = [];
  declarations.forEach((declaration, index) => {
    const result = validateEvidenceDeclaration(declaration);
    if (result.ok) kinds.push(result.evidence.kind);
    else errors.push({ index, code: result.code });
  });
  if (errors.length > 0) throw rejected(errors);

  // Cuenta todas sus evidencias del reporte (la RLS le deja ver las suyas,
  // también ocultas). El trigger de la base de datos es la garantía final.
  const {
    data: count,
    error: countError,
    status: countStatus,
  } = await client.rpc('my_evidence_count', { report: reportId });
  if (countError) checkReadError(countError, countStatus);
  if (countError || !Number.isInteger(count) || count < 0)
    throw persistenceFailed();
  if (count + kinds.length > EVIDENCE_MAX_FILES) {
    throw rejected([{ index: null, code: 'EVIDENCE_TOO_MANY' }]);
  }

  const newId = options.newId ?? randomUUID;
  const bucket = client.storage.from(EVIDENCE_BUCKET);
  const uploads = [];
  for (const kind of kinds) {
    const uploadId = newId();
    const path = objectPath(userId, reportId, uploadId, kind);
    const { data, error } = await bucket.createSignedUploadUrl(path);
    if (error) checkStorageError(error);
    if (error || !data) throw storageFailed();
    uploads.push({
      uploadId,
      path,
      token: data.token,
      signedUrl: data.signedUrl,
    });
  }
  return { uploads };
}

function kindFromName(name: string): EvidenceKind | null {
  const extension = name.toLowerCase().split('.').pop() ?? '';
  const type = ALLOWED_EVIDENCE_TYPES.find((allowed) =>
    allowed.extensions.includes(extension),
  );
  return type?.kind ?? null;
}

function checkStorageError(error: { status?: number; statusCode?: string }) {
  const status = Number(error.statusCode ?? error.status);
  if (status === 401 || status === 429 || status >= 502)
    checkReadError({}, status);
}

function isNotFound(error: unknown): boolean {
  const { status, statusCode, message } = error as {
    status?: number;
    statusCode?: string;
    message?: string;
  };
  return (
    status === 404 || statusCode === '404' || /not found/i.test(message ?? '')
  );
}

/**
 * Paso 3 del contrato: comprueba el objeto subido con sus bytes reales, guarda
 * una copia recodificada sin metadatos, registra la evidencia y borra el
 * original. Si el resultado de la transacción es ambiguo, conserva la copia definitiva.
 */
export async function confirmEvidence(
  context: BodyContext,
  options: EvidenceServiceOptions = {},
): Promise<{ evidence: EvidenceResource }> {
  const { client, userId, reportId } = await authorize(context, options, true);
  const logError = options.logError ?? defaultLogError;
  const body = await readObjectBody(context.readBody);
  if (typeof body.uploadId !== 'string' || !isUuid(body.uploadId)) {
    throw invalidRequest(
      '"uploadId" debe ser el UUID devuelto al pedir la subida.',
    );
  }
  if (typeof body.originalName !== 'string') {
    throw invalidRequest(
      '"originalName" debe ser el nombre original del archivo.',
    );
  }
  const name = body.originalName.normalize('NFC');
  if (!isValidEvidenceName(name))
    throw rejected([{ index: 0, code: 'EVIDENCE_NAME_INVALID' }]);
  const declaredKind = kindFromName(name);
  if (!declaredKind)
    throw rejected([{ index: 0, code: 'EVIDENCE_TYPE_NOT_ALLOWED' }]);

  const bucket = client.storage.from(EVIDENCE_BUCKET);
  const rawPath = objectPath(
    userId,
    reportId,
    body.uploadId.toLowerCase(),
    declaredKind,
  );
  const { data: blob, error: downloadError } = await bucket.download(rawPath);
  if (downloadError || !blob) {
    if (!downloadError || isNotFound(downloadError)) {
      throw new EvidenceApiError(
        400,
        'EVIDENCE_UPLOAD_MISSING',
        'No se encontró el archivo subido para esta evidencia.',
      );
    }
    checkStorageError(downloadError);
    throw storageFailed();
  }

  const fail = async (error: EvidenceApiError, paths = [rawPath]) => {
    await removeObjects(client, paths, logError);
    return error;
  };

  // Validación con los bytes reales: tamaño, MIME guardado y magic bytes.
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const check = validateEvidenceFile({
    name,
    type: blob.type,
    size: bytes.byteLength,
    head: bytes.subarray(0, EVIDENCE_SIGNATURE_BYTES),
  });
  if (!check.ok) throw await fail(rejected([{ index: 0, code: check.code }]));
  const { kind, mimeType } = check.evidence;

  // Copia sin EXIF, GPS ni otros metadatos (DoD, punto 4).
  let cleaned: Uint8Array;
  try {
    cleaned = await (options.reencode ?? reencodeEvidenceImage)(bytes, kind);
  } catch {
    throw await fail(
      rejected([{ index: 0, code: 'EVIDENCE_CONTENT_MISMATCH' }]),
    );
  }
  const recheck = validateEvidenceFile({
    name,
    type: mimeType,
    size: cleaned.byteLength,
    head: cleaned.subarray(0, EVIDENCE_SIGNATURE_BYTES),
  });
  if (!recheck.ok)
    throw await fail(rejected([{ index: 0, code: recheck.code }]));

  const evidenceId = (options.newId ?? randomUUID)();
  const finalPath = `verified/${reportId}/${evidenceId}.${EVIDENCE_STORAGE_EXTENSIONS[kind]}`;
  const writer = options.writer ?? createServerSecretClient();
  const { error: uploadError } = await writer.storage
    .from(EVIDENCE_BUCKET)
    .upload(finalPath, cleaned, {
      contentType: mimeType,
      upsert: false,
    });
  if (uploadError) throw await fail(storageFailed());

  const { data: row, error: insertError } = await writer.rpc(
    'confirm_verified_evidence',
    {
      evidence_id: evidenceId,
      report: reportId,
      actor: userId,
      object_name: finalPath,
      original: name,
      mime: mimeType,
      bytes: cleaned.byteLength,
      digest: createHash('sha256').update(cleaned).digest('hex'),
    },
  );
  const denied = abuseCode(row);
  if (denied) {
    await removeObjects(writer, [finalPath], logError);
    throw await fail(
      new EvidenceApiError(abuseStatus(denied), denied, abuseMessage(denied)),
    );
  }
  if (insertError || !row) {
    const { code, message } = (insertError ?? {}) as {
      code?: string;
      message?: string;
    };
    const error =
      code === '23514' && message?.includes('EVIDENCE_TOO_MANY')
        ? rejected([{ index: null, code: 'EVIDENCE_TOO_MANY' }])
        : code === '23505'
          ? new EvidenceApiError(
              409,
              'EVIDENCE_DUPLICATE',
              'Esta imagen ya está asociada al reporte.',
            )
          : persistenceFailed();
    // Un fallo de transporte puede llegar después del commit. Solo compensamos
    // el objeto definitivo cuando PostgreSQL ha rechazado la transacción.
    if (code && /^[0-9A-Z]{5}$/.test(code))
      await removeObjects(writer, [finalPath], logError);
    throw await fail(
      code === '42501'
        ? new EvidenceApiError(
            403,
            'FORBIDDEN_MISSING_PERMISSION',
            'No tienes permiso para aportar evidencias.',
          )
        : error,
    );
  }

  await removeObjects(client, [rawPath], logError);
  if (
    row.id !== evidenceId ||
    row.report_id !== reportId ||
    row.original_name !== name ||
    row.mime_type !== mimeType ||
    row.size_bytes !== cleaned.byteLength ||
    row.moderation_status !== 'visible' ||
    typeof row.created_at !== 'string' ||
    !Number.isFinite(Date.parse(row.created_at))
  )
    throw persistenceFailed();
  const evidence = toResource(row);

  // HU-06/T5: recalcula la credibilidad del reporte. Solo se llega aquí si la
  // evidencia quedó registrada; un fallo ya lo registra la propia función con
  // su causa y no cambia el 201 ni compensa la evidencia.
  try {
    await (options.recalculateCredibility ?? recalculateReportCredibility)(
      evidence.reportId,
      { cause: 'evidence_added', triggerId: evidence.id },
      { logError },
    );
  } catch {
    // Ya registrado; la respuesta no cambia.
  }

  if (options.onEvidenceSaved) {
    try {
      await options.onEvidenceSaved(evidence);
    } catch (error) {
      logError(`Fallo tras guardar la evidencia ${evidence.id}`, error);
    }
  }
  return { evidence };
}

/** Evidencias del reporte que la RLS deja leer, con URL firmadas de lectura. */
export async function listReportEvidences(
  context: ListContext,
  options: EvidenceServiceOptions = {},
): Promise<{ items: EvidenceListItem[]; nextCursor: string | null }> {
  const { client, reportId } = await authorize(context, options, false);

  let limit = DEFAULT_LIST_LIMIT;
  const rawLimit = context.searchParams.get('limit')?.trim();
  if (rawLimit) {
    limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
      throw invalidRequest(
        `"limit" debe ser un entero entre 1 y ${MAX_LIST_LIMIT}.`,
      );
    }
  }
  let cursor: { createdAt: string; id: string } | null = null;
  const rawCursor = context.searchParams.get('cursor')?.trim();
  if (rawCursor) {
    try {
      cursor = decodeCursor(rawCursor);
    } catch {
      throw invalidRequest('El cursor de paginación no es válido.');
    }
  }

  let query = client
    .from('report_evidences')
    .select(`${RESOURCE_COLUMNS}, storage_path`)
    .eq('report_id', reportId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit + 1);
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }
  const { data, error, status } = await query;
  if (error) {
    checkReadError(error, status);
    throw persistenceFailed();
  }

  const rows = (data ?? []) as EvidenceRow[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null;
  if (page.length === 0) return { items: [], nextCursor };

  const { data: signed, error: signError } = await client.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrls(
      page.map((row) => row.storage_path ?? ''),
      EVIDENCE_SIGNED_URL_SECONDS,
    );
  if (signError) checkStorageError(signError);
  if (signError || !signed) throw storageFailed();

  const now = (options.now ?? (() => new Date()))();
  const urlExpiresAt = new Date(
    now.getTime() + EVIDENCE_SIGNED_URL_SECONDS * 1000,
  ).toISOString();
  return {
    items: page.map((row, index) => {
      const url = signed[index]?.signedUrl;
      if (!url) throw storageFailed();
      return { ...toResource(row), url, urlExpiresAt };
    }),
    nextCursor,
  };
}
