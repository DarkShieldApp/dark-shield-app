import { beforeEach, describe, expect, it, vi } from 'vitest';
const {
  rpc,
  authenticate,
  queryReports,
  createReport,
  verifyBearer,
  authorizeAssessment,
  recalculate,
} = vi.hoisted(() => ({
  rpc: vi.fn(),
  authenticate: vi.fn(),
  queryReports: vi.fn(),
  createReport: vi.fn(),
  verifyBearer: vi.fn(),
  authorizeAssessment: vi.fn(),
  recalculate: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../src/server/supabase', () => ({
  createServerSecretClient: () => ({ rpc }),
}));
vi.mock('../../src/server/username-auth', () => ({
  authenticateUsername: authenticate,
}));
vi.mock('../../src/server/reports', () => ({ queryReports, createReport }));
vi.mock('../../src/server/assessment-authorization', () => ({
  checkAssessmentAuthorization: authorizeAssessment,
}));
vi.mock('../../src/server/credibility', () => ({
  recalculateReportCredibility: recalculate,
}));
vi.mock('../../src/server/session', () => ({
  createAuthenticatedSupabaseClient: () => ({ rpc }),
  extractBearerToken: (header: string | null) =>
    header?.startsWith('Bearer ') ? header.slice(7) : null,
  verifyBearer,
  isAuthUnavailable: () => false,
}));
import {
  abuseCode,
  abuseResponse,
  identityKey,
  requestIpKey,
} from '../../src/server/anti-abuse';
import {
  GET as getReports,
  POST as postReport,
} from '../../src/app/api/reports/route';
import { POST as login } from '../../src/app/api/auth/sign-in/route';
import { submitAssessment } from '../../src/server/assessments';
import { abuseAdmin } from '../../src/server/abuse-admin';
import { ReportApiError } from '../../src/server/report-error';
const id = '23000000-0000-4000-8000-000000000001';
const response = (data: unknown) => ({ data, error: null });
function req(
  path: string,
  method = 'GET',
  body?: unknown,
  ip = '203.0.113.1',
  token = true,
) {
  return new Request('http://localhost' + path, {
    method,
    headers: {
      'x-ingress-client-ip': ip,
      'x-forwarded-for': '192.0.2.99',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer valid' } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const loginReq = (username = 'example', ip = '203.0.113.1') =>
  req('/api/auth/sign-in', 'POST', { username, password: 'wrong' }, ip, false);
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('ABUSE_HMAC_KEY', 'fixture-key-not-for-production');
  vi.stubEnv('ABUSE_TRUSTED_IP_HEADER', 'x-ingress-client-ip');
});
describe('HU-23 HTTP / DSM (RPC boundary mocks, real PostgreSQL separately in pgTAP)', () => {
  it('T1 P1 MM1 MM5 stable IP identity; spoofed XFF ignored and equivalent IPv6 normalized', () => {
    expect(requestIpKey(req('/api/reports'))).toBe(
      identityKey('ip', '203.0.113.1'),
    );
    expect(
      requestIpKey(req('/api/reports', 'GET', undefined, '::ffff:203.0.113.1')),
    ).toBe(requestIpKey(req('/api/reports')));
    expect(
      requestIpKey(
        req('/api/reports', 'GET', undefined, '2001:0db8:0:0:0:0:0:1'),
      ),
    ).toBe(requestIpKey(req('/api/reports', 'GET', undefined, '2001:db8::1')));
    expect(
      requestIpKey(req('/api/reports', 'GET', undefined, '203.0.113.2')),
    ).not.toBe(requestIpKey(req('/api/reports')));
    expect(() =>
      requestIpKey(req('/api/reports', 'GET', undefined, '1.2.3.4, 5.6.7.8')),
    ).toThrow();
  });
  it('T2 P2 RF1 public 429 and Retry-After; no query on denial', async () => {
    rpc.mockResolvedValue(response({ abuse: 'RATE_LIMITED', retryAfter: 42 }));
    const result = await getReports(req('/api/reports'));
    expect(result.status).toBe(429);
    expect(result.headers.get('Retry-After')).toBe('42');
    expect(queryReports).not.toHaveBeenCalled();
  });
  it('T3 P3 RF1 public legitimate GET, no-store', async () => {
    rpc.mockResolvedValue(response({ allowed: true, count: 1 }));
    queryReports.mockResolvedValue({ items: [], nextCursor: null });
    const result = await getReports(req('/api/reports'));
    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toContain('no-store');
  });
  it('T3 P3 RF2 successful login releases the reservation and returns tokens', async () => {
    rpc
      .mockResolvedValueOnce(response({ token: id }))
      .mockResolvedValueOnce(response({ allowed: true }));
    authenticate.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    const result = await login(loginReq());
    expect(result.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith('abuse_login_finish', {
      attempt: id,
      outcome: 'success',
    });
  });
  it('RF2 MM2 fifth failed login 429; blocked login does not reach Auth', async () => {
    rpc
      .mockResolvedValueOnce(response({ token: id }))
      .mockResolvedValueOnce(response({ abuse: 'RATE_LIMITED' }))
      .mockResolvedValueOnce(response({ abuse: 'RATE_LIMITED' }));
    authenticate.mockResolvedValue(null);
    expect((await login(loginReq())).status).toBe(429);
    expect((await login(loginReq())).status).toBe(429);
    expect(authenticate).toHaveBeenCalledTimes(1);
  });
  it('RF2 MM2 same response for existing and nonexistent username; no password in counter RPC', async () => {
    rpc.mockImplementation(async (name: string) =>
      response(name.endsWith('begin') ? { token: id } : { allowed: true }),
    );
    authenticate.mockResolvedValue(null);
    const a = await login(loginReq('existing'));
    const b = await login(loginReq('missing'));
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual(await b.json());
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('wrong');
  });
  it('T4 P4 duplicate report and assessment return 409', async () => {
    createReport.mockRejectedValue(
      new ReportApiError(409, 'DUPLICATE', 'Duplicado'),
    );
    expect((await postReport(req('/api/reports', 'POST', {}))).status).toBe(
      409,
    );
    authorizeAssessment.mockResolvedValue({ allowed: true, revision: id });
    rpc.mockResolvedValue(response({ abuse: 'DUPLICATE' }));
    expect(
      (
        await submitAssessment(
          req('/api/reports/' + id + '/assessments', 'POST', {
            action: 'validate',
          }),
          { params: Promise.resolve({ reportId: id }) },
        )
      ).status,
    ).toBe(409);
    expect(recalculate).not.toHaveBeenCalled();
  });
  it('T5 P5 coordinated assessment preserves successful receipt; flags tested in PostgreSQL', async () => {
    authorizeAssessment.mockResolvedValue({ allowed: true, revision: id });
    rpc.mockResolvedValue(
      response({
        id,
        reportId: id,
        action: 'validate',
        createdAt: '2026-12-10T12:00:00Z',
      }),
    );
    expect(
      (
        await submitAssessment(
          req('/api/reports/' + id + '/assessments', 'POST', {
            action: 'validate',
          }),
          { params: Promise.resolve({ reportId: id }) },
        )
      ).status,
    ).toBe(201);
    expect(recalculate).toHaveBeenCalled();
  });
  it('T6 P6 RF6 admin lists pending alerts, user denied by database', async () => {
    verifyBearer.mockResolvedValue({ userId: id, error: null });
    rpc
      .mockResolvedValueOnce(
        response({
          alerts: [{ kind: 'duplicate', decision: null }],
          sanctions: [],
        }),
      )
      .mockResolvedValueOnce({ data: null, error: { code: '42501' } });
    const result = await abuseAdmin(req('/api/admin/abuse'));
    expect(result.status).toBe(200);
    expect((await result.json()).alerts[0].decision).toBeNull();
    expect((await abuseAdmin(req('/api/admin/abuse'))).status).toBe(403);
  });
  it('T7 P7 suspended write yields 429; lift routed to authoritative DB', async () => {
    expect(abuseResponse('WRITE_SUSPENDED').status).toBe(429);
    expect(abuseCode({ abuse: 'WRITE_SUSPENDED' })).toBe('WRITE_SUSPENDED');
    verifyBearer.mockResolvedValue({ userId: id, error: null });
    rpc.mockResolvedValue(response({ ok: true }));
    expect(
      (
        await abuseAdmin(
          req('/api/admin/abuse', 'POST', {
            operation: 'lift',
            sanctionId: id,
          }),
        )
      ).status,
    ).toBe(200);
    expect(rpc).toHaveBeenCalledWith('abuse_admin_mutate', {
      operation: 'lift',
      sanction_id: id,
    });
  });
  it('MM5 fail closed on unavailable PostgreSQL or invalid ingress', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'offline' } });
    expect((await getReports(req('/api/reports'))).status).toBe(503);
    expect(queryReports).not.toHaveBeenCalled();
    vi.stubEnv('ABUSE_TRUSTED_IP_HEADER', '');
    vi.stubEnv('ABUSE_LOCAL_MODE', 'false');
    expect((await getReports(req('/api/reports'))).status).toBe(503);
  });
  it('RF6 no anonymous admin API access or forged target', async () => {
    expect(
      (
        await abuseAdmin(
          req('/api/admin/abuse', 'GET', undefined, '203.0.113.1', false),
        )
      ).status,
    ).toBe(401);
    verifyBearer.mockResolvedValue({ userId: id, error: null });
    expect(
      (
        await abuseAdmin(
          req('/api/admin/abuse', 'POST', {
            operation: 'impose',
            userId: 'not-a-uuid',
            until: null,
          }),
        )
      ).status,
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});
