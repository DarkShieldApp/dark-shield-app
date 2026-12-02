import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EvidenceBatchError } from '../lib/evidences/rules';
import { isUuid } from '../lib/uuid';
import { SupabaseConfigurationError } from '../lib/supabase/config';
import {
  createAuthenticatedSupabaseClient,
  isAuthUnavailable,
  isPostgrestAuthenticationError,
  verifyBearer,
} from './session';

export class EvidenceApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: EvidenceBatchError[];

  constructor(
    status: number,
    code: string,
    message: string,
    details?: EvidenceBatchError[],
  ) {
    super(message);
    this.name = 'EvidenceApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestContext {
  reportId: string;
  accessToken: string | null;
}

export function checkReadError(
  error: { code?: string },
  status: number | undefined,
) {
  if (isPostgrestAuthenticationError(error, status))
    throw new EvidenceApiError(
      401,
      'UNAUTHENTICATED',
      'Sesión no válida o caducada.',
    );
  if (status === 0 || status === 429 || (status ?? 0) >= 502)
    throw new EvidenceApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'El servicio de datos no está disponible.',
    );
}

/**
 * Sesión (401); si se exige, perfil activo (403) y permiso `evidences.add`
 * (403); y reporte legible (404), en este orden. Devuelve el cliente que se usará en el resto de la operación.
 */
export async function authorize(
  { reportId, accessToken }: RequestContext,
  options: { client?: SupabaseClient },
  requireActiveProfile: boolean,
): Promise<{ client: SupabaseClient; userId: string; reportId: string }> {
  const token = accessToken?.trim();
  const unauthenticated = new EvidenceApiError(
    401,
    'UNAUTHENTICATED',
    'Sesión no válida o caducada.',
  );
  if (!token) throw unauthenticated;

  const client = options.client ?? createAuthenticatedSupabaseClient(token);
  const { userId, error } = await verifyBearer(client, token);
  if (isAuthUnavailable(error))
    throw new EvidenceApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'No se pudo verificar la sesión.',
    );
  if (!userId) throw unauthenticated;

  if (requireActiveProfile) {
    const {
      data: profile,
      error: profileError,
      status: profileStatus,
    } = await client
      .from('profiles')
      .select('id, is_active, role_code')
      .eq('id', userId)
      .maybeSingle();
    if (profileError) {
      checkReadError(profileError, profileStatus);

      throw new EvidenceApiError(
        500,
        'PROFILE_LOOKUP_FAILED',
        'No se pudo comprobar el estado del perfil.',
      );
    }
    if (!profile?.is_active || profile.id !== userId) {
      throw new EvidenceApiError(
        403,
        'FORBIDDEN_INACTIVE_PROFILE',
        'Tu cuenta de colaborador no está activa para aportar evidencias.',
      );
    }
    // HU-06/CA1: la RPC de HU-14/T3 deriva el sujeto de auth.uid() y lee la
    // matriz vigente; no se deduce el permiso a partir de role_code.
    const {
      data: effective,
      error: permissionError,
      status: permissionStatus,
    } = await client.rpc('my_permissions');
    if (permissionError) {
      checkReadError(permissionError, permissionStatus);

      throw new EvidenceApiError(
        500,
        'PERMISSION_LOOKUP_FAILED',
        'No se pudieron comprobar los permisos.',
      );
    }
    const permissions = (effective as { permissions?: unknown } | null)
      ?.permissions;
    if (
      !Array.isArray(permissions) ||
      !permissions.every((permission) => typeof permission === 'string') ||
      !permissions.includes('evidences.add')
    ) {
      throw new EvidenceApiError(
        403,
        'FORBIDDEN_MISSING_PERMISSION',
        'No tienes permiso para aportar evidencias.',
      );
    }
  }

  const notFound = new EvidenceApiError(
    404,
    'REPORT_NOT_FOUND',
    'El reporte no existe o no está disponible.',
  );
  if (!isUuid(reportId)) throw notFound;
  const canonicalReportId = reportId.toLowerCase();
  const {
    data: report,
    error: reportError,
    status: reportStatus,
  } = await client
    .from('reports')
    .select('id')
    .eq('id', canonicalReportId)
    .maybeSingle();
  if (reportError) {
    checkReadError(reportError, reportStatus);

    throw new EvidenceApiError(
      500,
      'REPORT_LOOKUP_FAILED',
      'No se pudo comprobar el reporte.',
    );
  }
  if (!report) throw notFound;

  return { client, userId, reportId: canonicalReportId };
}

/** Ejecuta una operación y la traduce al formato de respuesta de la API. */
export async function runEvidenceOperation(
  successStatus: number,
  operation: () => Promise<unknown>,
  logError: (message: string, error: unknown) => void = (message) =>
    console.error(message),
): Promise<{ status: number; body: unknown }> {
  try {
    return { status: successStatus, body: await operation() };
  } catch (error) {
    if (error instanceof EvidenceApiError) {
      return {
        status: error.status,
        body: {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        },
      };
    }
    if (error instanceof SupabaseConfigurationError) {
      return {
        status: 503,
        body: {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message:
              'El servicio de base de datos no está configurado en el servidor.',
          },
        },
      };
    }
    logError('Error inesperado en la API de evidencias', error);
    return {
      status: 500,
      body: {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Error inesperado al procesar la evidencia.',
        },
      },
    };
  }
}
