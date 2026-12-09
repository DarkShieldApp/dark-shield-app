import { PRIVATE_HEADERS } from '../../../server/http';
import { NextResponse } from 'next/server';
import { SupabaseConfigurationError } from '../../../lib/supabase/config';
import { ReportApiError } from '../../../server/report-error';
import { createReport, queryReports } from '../../../server/reports';

import { extractBearerToken } from '../../../server/session';
import { abuseLimit } from '../../../server/abuse-limit';

export async function POST(request: Request) {
  const limited = abuseLimit(request, 'report-create', 5, 60 * 60_000);
  if (limited) return limited;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_JSON',
          message: 'El cuerpo de la petición no es un JSON válido.',
        },
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }

  const accessToken = extractBearerToken(request.headers.get('authorization'));

  try {
    const report = await createReport(body, accessToken);
    return NextResponse.json(
      { report },
      { status: 201, headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    if (error instanceof ReportApiError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        },
        { status: error.status, headers: PRIVATE_HEADERS },
      );
    }

    if (error instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message:
              'El servicio de base de datos no está configurado en el servidor.',
          },
        },
        { status: 503, headers: PRIVATE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Error inesperado al procesar la creación del reporte.',
        },
      },
      { status: 500, headers: PRIVATE_HEADERS },
    );
  }
}

export async function GET(request: Request) {
  const limited = abuseLimit(request, 'report-search', 60);
  if (limited) return limited;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_QUERY',
          message: 'La URL de la petición de consulta no es válida.',
        },
      },
      { status: 400 },
    );
  }

  try {
    const result = await queryReports(url.searchParams);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ReportApiError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        },
        { status: error.status },
      );
    }

    if (error instanceof SupabaseConfigurationError) {
      return NextResponse.json(
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message:
              'El servicio de base de datos no está configurado en el servidor.',
          },
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Error inesperado al consultar los reportes.',
        },
      },
      { status: 500 },
    );
  }
}
