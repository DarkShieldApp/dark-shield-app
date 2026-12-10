import 'server-only';
import {
  createAuthenticatedSupabaseClient,
  extractBearerToken,
  verifyBearer,
  isAuthUnavailable,
} from './session';
import { PRIVATE_HEADERS } from './http';
import { isUuid } from '../lib/uuid';
import { unavailable } from './anti-abuse';

const fail = (status: number, code: string) =>
  Response.json(
    {
      error: {
        code,
        message: 'No se pudo completar la operación administrativa.',
      },
    },
    { status, headers: PRIVATE_HEADERS },
  );
export async function abuseAdmin(request: Request) {
  try {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) return fail(401, 'UNAUTHENTICATED');
    const client = createAuthenticatedSupabaseClient(token);
    const { userId, error: authError } = await verifyBearer(client, token);
    if (isAuthUnavailable(authError)) return unavailable();
    if (!userId || authError) return fail(401, 'UNAUTHENTICATED');
    let name: string;
    let args: Record<string, unknown>;
    if (request.method === 'GET') {
      const p = new URL(request.url).searchParams;
      const a = p.get('beforeAlert');
      const s = p.get('beforeSanction');
      if ((a && !/^\d{1,18}$/.test(a)) || (s && !isUuid(s)))
        return fail(400, 'INVALID_INPUT');
      name = 'abuse_admin_list';
      args = { before_alert: a, before_sanction: s };
    } else {
      const b: unknown = await request.json().catch(() => null);
      if (!b || typeof b !== 'object' || Array.isArray(b))
        return fail(400, 'INVALID_INPUT');
      const body = b as Record<string, unknown>;
      name = 'abuse_admin_mutate';
      if (
        body.operation === 'impose' &&
        typeof body.userId === 'string' &&
        isUuid(body.userId) &&
        (body.until === null ||
          (typeof body.until === 'string' &&
            Number.isFinite(Date.parse(body.until)) &&
            Date.parse(body.until) > Date.now()))
      ) {
        args = {
          operation: 'impose',
          target_user: body.userId,
          until_at: body.until,
        };
      } else if (
        body.operation === 'lift' &&
        typeof body.sanctionId === 'string' &&
        isUuid(body.sanctionId)
      ) {
        args = { operation: 'lift', sanction_id: body.sanctionId };
      } else if (
        body.operation === 'review' &&
        typeof body.alertId === 'string' &&
        /^\d{1,18}$/.test(body.alertId) &&
        (body.decision === 'confirmed' || body.decision === 'dismissed')
      ) {
        args = {
          operation: 'review',
          alert_id: body.alertId,
          review_decision: body.decision,
        };
      } else return fail(400, 'INVALID_INPUT');
    }
    const { data, error } = await client.rpc(name, args);
    if (error?.code === '42501') return fail(403, 'FORBIDDEN');
    if (error?.code === '22023' || error?.code === '22P02')
      return fail(400, 'INVALID_INPUT');
    if (error?.code === '23505') return fail(409, 'ALREADY_REVIEWED');
    if (error || !data) return unavailable();
    return Response.json(data, { headers: PRIVATE_HEADERS });
  } catch {
    return unavailable();
  }
}
