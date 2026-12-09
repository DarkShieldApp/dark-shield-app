import { PRIVATE_HEADERS as responseHeaders } from '../../../../server/http';
import { SupabaseConfigurationError } from '../../../../lib/supabase/config';
import { normalizeUsername } from '../../../../lib/auth/username';
import { authenticateUsername } from '../../../../server/username-auth';
import { abuseLimit } from '../../../../server/abuse-limit';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 4096;

function errorResponse(status: number, code: string, message: string) {
  return Response.json(
    { error: { code, message } },
    { status, headers: responseHeaders },
  );
}

async function readCredentials(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      parts.push(chunk.value);
    }
    return JSON.parse(Buffer.concat(parts, length).toString('utf8'));
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const limited = abuseLimit(request, 'username-sign-in', 10);
  if (limited) return limited;
  if (
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return errorResponse(400, 'INVALID_REQUEST', 'La solicitud no es válida.');
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(400, 'INVALID_REQUEST', 'La solicitud no es válida.');
  }

  let body: unknown;
  try {
    body = await readCredentials(request);
  } catch {
    return errorResponse(400, 'INVALID_REQUEST', 'La solicitud no es válida.');
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    !('username' in body) ||
    !('password' in body) ||
    typeof body.username !== 'string' ||
    typeof body.password !== 'string' ||
    body.password.length < 1 ||
    body.password.length > 1024
  ) {
    return errorResponse(400, 'INVALID_REQUEST', 'La solicitud no es válida.');
  }

  const username = normalizeUsername(body.username);
  if (!username) {
    return errorResponse(
      401,
      'INVALID_CREDENTIALS',
      'No se pudo iniciar sesión.',
    );
  }

  try {
    const session = await authenticateUsername(username, body.password);
    if (!session) {
      return errorResponse(
        401,
        'INVALID_CREDENTIALS',
        'No se pudo iniciar sesión.',
      );
    }

    return Response.json(session, {
      status: 200,
      headers: responseHeaders,
    });
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return errorResponse(
        503,
        'SERVICE_UNAVAILABLE',
        'El inicio de sesión con nombre de usuario no está configurado.',
      );
    }

    return errorResponse(
      503,
      'SERVICE_UNAVAILABLE',
      'El servicio de autenticación no está disponible.',
    );
  }
}
