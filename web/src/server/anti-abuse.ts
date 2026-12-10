import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { createServerSecretClient } from './supabase';
import { PRIVATE_HEADERS } from './http';

export type AbuseCode = 'RATE_LIMITED' | 'WRITE_SUSPENDED' | 'DUPLICATE';
export function abuseCode(value: unknown): AbuseCode | null {
  if (!value || typeof value !== 'object' || !('abuse' in value)) return null;
  const code = value.abuse;
  return code === 'RATE_LIMITED' ||
    code === 'WRITE_SUSPENDED' ||
    code === 'DUPLICATE'
    ? code
    : null;
}
export function abuseStatus(code: AbuseCode) {
  return code === 'DUPLICATE' ? 409 : 429;
}
export function abuseMessage(code: AbuseCode) {
  return code === 'DUPLICATE'
    ? 'La contribución está duplicada.'
    : 'La operación está limitada temporalmente.';
}
export function abuseResponse(code: AbuseCode, retryAfter?: number) {
  return Response.json(
    { error: { code, message: abuseMessage(code) } },
    {
      status: abuseStatus(code),
      headers: {
        ...PRIVATE_HEADERS,
        ...(Number.isInteger(retryAfter) && retryAfter! > 0
          ? { 'Retry-After': String(retryAfter) }
          : {}),
      },
    },
  );
}
export function unavailable() {
  return Response.json(
    {
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Servicio temporalmente no disponible.',
      },
    },
    { status: 503, headers: PRIVATE_HEADERS },
  );
}
export function identityKey(kind: string, value: string) {
  const key = process.env.ABUSE_HMAC_KEY;
  if (!key) throw new Error('Missing abuse identity secret');
  return createHmac('sha256', key)
    .update(kind + '\0' + value)
    .digest('hex');
}
/** Only enable a header that the trusted ingress ALWAYS overwrites. Never use XFF from clients. */
export function requestIpKey(request: Request) {
  const header = process.env.ABUSE_TRUSTED_IP_HEADER;
  const ip = header
    ? request.headers.get(header)?.trim()
    : process.env.NODE_ENV !== 'production' &&
        process.env.ABUSE_LOCAL_MODE === 'true'
      ? '127.0.0.1'
      : null;
  if (!ip || !isIP(ip)) throw new Error('Missing trusted IP');
  let normalized =
    isIP(ip) === 6 ? new URL(`http://[${ip}]/`).hostname.slice(1, -1) : ip;
  if (normalized.startsWith('::ffff:')) {
    const parts = normalized
      .slice(7)
      .split(':')
      .map((p) => parseInt(p, 16));
    if (parts.length === 2)
      normalized = parts.flatMap((p) => [p >> 8, p & 255]).join('.');
  }
  return identityKey('ip', normalized);
}
export async function abuseRpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await createServerSecretClient().rpc(name, args);
  if (error || !data || typeof data !== 'object')
    throw new Error('Abuse control unavailable');
  return data;
}
export async function publicReadGuard(
  request: Request,
): Promise<Response | null> {
  try {
    const result = await abuseRpc('abuse_public_read', {
      ip_key: requestIpKey(request),
    });
    const code = abuseCode(result);
    if (code) return abuseResponse(code, result.retryAfter);
    return result.allowed === true ? null : unavailable();
  } catch {
    return unavailable();
  }
}
export async function guardedSignIn<T>(
  request: Request,
  identifier: string,
  authenticate: () => Promise<T | null>,
): Promise<T | null | Response> {
  const begin = await abuseRpc('abuse_login_begin', {
    account_key: identityKey('login', identifier.toLowerCase()),
    ip_key: requestIpKey(request),
  });
  const denied = abuseCode(begin);
  if (denied) return abuseResponse(denied);
  if (typeof begin.token !== 'string') throw new Error('Missing reservation');
  let session: T | null;
  try {
    session = await authenticate();
  } catch (error) {
    await abuseRpc('abuse_login_finish', {
      attempt: begin.token,
      outcome: 'cancelled',
    });
    throw error;
  }
  const end = await abuseRpc('abuse_login_finish', {
    attempt: begin.token,
    outcome: session ? 'success' : 'failed',
  });
  const code = abuseCode(end);
  if (code) return abuseResponse(code);
  if (end.allowed !== true) throw new Error('Invalid login result');
  return session;
}
