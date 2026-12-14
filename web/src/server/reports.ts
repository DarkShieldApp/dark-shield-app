import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  validateReportForm,
  type ReportFormInput,
} from '../lib/reports/validation';
import {
  QUERY_ERROR_CODES,
  type ReportCredibilitySummary,
  type ReportQueryResult,
  type ReportSummaryItem,
} from '../lib/reports/query';
import { getReportsCredibility, type CredibilityResult } from './credibility';
import {
  createAuthenticatedSupabaseClient,
  isPostgrestAuthenticationError,
  isAuthUnavailable,
  verifyBearer,
} from './session';
import {
  createServerSecretClient,
  createServerSupabaseClient,
} from './supabase';

import {
  normalizeReportTarget,
  parseAndValidateQueryParams,
} from './report-target';
import { ReportApiError } from './report-error';
import { encodeCursor } from './cursor';

function readStringField(
  source: Record<string, unknown>,
  primaryKey: string,
): string {
  const rawValue = source[primaryKey];
  if (rawValue === undefined || rawValue === null) {
    return '';
  }

  if (typeof rawValue !== 'string') {
    throw new ReportApiError(
      400,
      'INVALID_FIELD_TYPE',
      `El campo "${primaryKey}" debe ser una cadena de texto.`,
    );
  }

  return rawValue;
}

export function parseAndValidateReportPayload(
  rawBody: unknown,
): ReportFormInput {
  if (
    typeof rawBody !== 'object' ||
    rawBody === null ||
    Array.isArray(rawBody)
  ) {
    throw new ReportApiError(
      400,
      'INVALID_PAYLOAD',
      'El cuerpo de la petición debe ser un objeto JSON válido.',
    );
  }

  const record = rawBody as Record<string, unknown>;
  if (
    Object.keys(record).some(
      (key) =>
        ![
          'targetUrl',
          'category',
          'title',
          'description',
          'stepsToReproduce',
        ].includes(key),
    )
  )
    throw new ReportApiError(
      400,
      'INVALID_PAYLOAD',
      'El reporte contiene campos no admitidos.',
    );
  const input: ReportFormInput = {
    targetUrl: readStringField(record, 'targetUrl').trim(),
    category: readStringField(record, 'category').trim(),
    title: readStringField(record, 'title').trim(),
    description: readStringField(record, 'description').trim(),
    stepsToReproduce: readStringField(record, 'stepsToReproduce').trim(),
  };

  const validation = validateReportForm(input);
  if (!validation.valid) {
    throw new ReportApiError(
      400,
      'VALIDATION_ERROR',
      'Los datos del reporte contienen errores de validación.',
      validation.errors,
    );
  }

  return input;
}

/**
 * Verifica el Bearer y el permiso `reports.create`. La comparten el alta de
 * reportes (HU-05) y la ayuda de IA para estructurarlos (HU-12).
 */
export async function authorizeReportCreator(
  accessToken: string | null,
  injectedClient?: SupabaseClient,
): Promise<string> {
  const token = accessToken?.trim();
  if (!token) {
    throw new ReportApiError(
      401,
      'UNAUTHENTICATED',
      'Debes iniciar sesión para registrar un reporte.',
    );
  }

  const client = injectedClient ?? createAuthenticatedSupabaseClient(token);

  const { userId, error: authError } = await verifyBearer(client, token);
  if (isAuthUnavailable(authError))
    throw new ReportApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'No se pudo verificar la sesión.',
    );
  if (!userId) {
    throw new ReportApiError(
      401,
      'UNAUTHENTICATED',
      'La sesión no es válida o ha caducado.',
    );
  }

  const { data: access, error, status } = await client.rpc('my_permissions');
  if (error && isPostgrestAuthenticationError(error, status))
    throw new ReportApiError(
      401,
      'UNAUTHENTICATED',
      'La sesión no es válida o ha caducado.',
    );
  if (error)
    throw new ReportApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'No se pudieron consultar los permisos.',
    );
  if (
    !Array.isArray(access?.permissions) ||
    !access.permissions.includes('reports.create')
  ) {
    throw new ReportApiError(
      403,
      'FORBIDDEN',
      'No tienes permiso para crear reportes.',
    );
  }
  return userId;
}

export async function createReport(
  rawBody: unknown,
  accessToken: string | null,
  injectedClient?: SupabaseClient,
  writer?: SupabaseClient,
) {
  const input = parseAndValidateReportPayload(rawBody);
  const userId = await authorizeReportCreator(accessToken, injectedClient);
  const target = normalizeReportTarget(input.targetUrl);
  const { data, error: saveError } = await (
    writer ?? createServerSecretClient()
  ).rpc('create_verified_report', {
    actor: userId,
    report_title: input.title,
    report_description: input.description,
    steps: input.stepsToReproduce,
    category: input.category,
    page: target.pageKey,
    host: target.targetHost,
    domain_name: target.registrableDomain,
  });
  if (saveError?.code === '42501')
    throw new ReportApiError(
      403,
      'FORBIDDEN',
      'No tienes permiso para crear reportes.',
    );
  if (
    saveError ||
    typeof data?.id !== 'string' ||
    typeof data?.createdAt !== 'string'
  ) {
    throw new ReportApiError(
      500,
      'REPORT_PERSISTENCE_FAILED',
      'No se pudo guardar el reporte.',
    );
  }
  return { id: data.id as string, createdAt: data.createdAt as string };
}

export interface QueryReportsOptions {
  /** Registro de fallos de la credibilidad; por defecto, `console.error`. */
  logError?: (message: string, error: unknown) => void;
}

function toCredibilitySummary(
  result: CredibilityResult,
): ReportCredibilitySummary {
  return {
    level: result.level,
    sufficientData: result.sufficientData,
    updatedAt: result.updatedAt,
    factors: {
      visibleEvidences: result.factors.visibleEvidences,
      validations: result.factors.validations,
      invalidations: result.factors.invalidations,
      assessors: result.factors.assessors,
    },
  };
}

/**
 * HU-01/T7: credibilidad de la página con una sola RPC restringida al servidor. Si falla, se registra y cada reporte queda con `null`: la consulta
 * no se convierte en error ni en lista vacía y no se inventa ningún valor.
 */
async function attachCredibility(
  items: ReportSummaryItem[],
  client: SupabaseClient | undefined,
  logError: NonNullable<QueryReportsOptions['logError']>,
): Promise<ReportSummaryItem[]> {
  let byId = new Map<string, CredibilityResult>();
  try {
    byId = await getReportsCredibility(
      items.map(({ id }) => id),
      { client },
    );
  } catch (error) {
    logError(
      'No se pudo obtener la credibilidad de los reportes consultados',
      error,
    );
  }
  return items.map((item) => {
    const result = byId.get(item.id.toLowerCase());
    return {
      ...item,
      credibility: result ? toCredibilitySummary(result) : null,
    };
  });
}

export async function queryReports(
  rawParams: Record<string, unknown> | URLSearchParams,
  injectedClient?: SupabaseClient,
  options: QueryReportsOptions = {},
): Promise<ReportQueryResult> {
  const query = parseAndValidateQueryParams(rawParams);
  const client = injectedClient ?? createServerSupabaseClient();

  let dbQuery = client
    .from('reports')
    .select('id, title, description, pattern_type, page_key, created_at')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(query.limit + 1);

  if (query.scope === 'page') {
    dbQuery = dbQuery.eq('page_key', query.lookupKey);
  } else {
    dbQuery = dbQuery.eq('registrable_domain', query.lookupKey);
  }

  if (query.cursor) {
    dbQuery = dbQuery.or(
      `created_at.lt.${query.cursor.createdAt},and(created_at.eq.${query.cursor.createdAt},id.lt.${query.cursor.id})`,
    );
  }

  const { data, error } = await dbQuery;

  if (error) {
    throw new ReportApiError(
      500,
      QUERY_ERROR_CODES.QUERY_FAILED,
      'Error al consultar los reportes en la base de datos.',
    );
  }

  const rows = data ?? [];

  // HU01-FL-03 — Diferenciar vacío de error:
  // Una página sin reportes devuelve un listado vacío con 200 OK, no un error
  if (rows.length === 0) {
    return {
      items: [],
      nextCursor: null,
    };
  }

  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

  const baseItems: ReportSummaryItem[] = pageRows.map((row) => ({
    id: row.id,
    credibility: null,
    title: row.title,
    description: row.description,
    category: row.pattern_type,
    targetUrl: row.page_key,
    createdAt: row.created_at,
  }));
  const items = await attachCredibility(
    baseItems,
    injectedClient,
    options.logError ?? ((message) => console.error(message)),
  );

  const lastItem = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastItem ? encodeCursor(lastItem.created_at, lastItem.id) : null;

  return {
    items,
    nextCursor,
  };
}
