import { isUuid } from '../lib/uuid';
import { ReportApiError } from './report-error';
import { QUERY_ERROR_CODES } from '../lib/reports/query';

export function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id })).toString('base64url');
}

// El cursor llega del cliente y sus valores se interpolan en el filtro `or`
// de PostgREST: solo se aceptan un timestamptz ISO 8601 y un UUID.
const CURSOR_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export function decodeCursor(cursor: string): {
  createdAt: string;
  id: string;
} {
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof parsed.createdAt === 'string' &&
      typeof parsed.id === 'string' &&
      CURSOR_TIMESTAMP_REGEX.test(parsed.createdAt) &&
      !Number.isNaN(Date.parse(parsed.createdAt)) &&
      isUuid(parsed.id)
    ) {
      return { createdAt: parsed.createdAt, id: parsed.id };
    }
  } catch {}
  throw new ReportApiError(
    400,
    QUERY_ERROR_CODES.INVALID_CURSOR,
    'El cursor de paginación no es válido.',
  );
}
