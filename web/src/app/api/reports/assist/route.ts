import { NextResponse } from 'next/server';
import { SupabaseConfigurationError } from '../../../../lib/supabase/config';
import { suggestReport } from '../../../../server/ai/report-assist';
import { PRIVATE_HEADERS } from '../../../../server/http';
import { ReportApiError } from '../../../../server/report-error';
import { extractBearerToken } from '../../../../server/session';

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: PRIVATE_HEADERS },
  );
}

/** HU-12: propone un borrador de reporte con IA. No guarda nada. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(
      400,
      'INVALID_JSON',
      'El cuerpo de la petición no es un JSON válido.',
    );
  }

  try {
    const result = await suggestReport(
      body,
      extractBearerToken(request.headers.get('authorization')),
    );
    return NextResponse.json(result, { status: 200, headers: PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof ReportApiError)
      return errorResponse(error.status, error.code, error.message);
    if (error instanceof SupabaseConfigurationError)
      return errorResponse(
        503,
        'SERVICE_UNAVAILABLE',
        'El servicio de base de datos no está configurado en el servidor.',
      );
    return errorResponse(
      500,
      'INTERNAL_ERROR',
      'Error inesperado al pedir ayuda a la IA.',
    );
  }
}
