// Supplemental smoke of actual TypeScript guard; only RPC transport is stubbed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const queue = [],
  calls = [];
const environment = {
  ...process.env,
  ABUSE_HMAC_KEY: 'synthetic-only',
  ABUSE_TRUSTED_IP_HEADER: 'x-test-ingress',
};
const mod = { exports: {} };
const source = fs.readFileSync(
  path.join(__dirname, '../src/server/anti-abuse.ts'),
  'utf8',
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const mocked = (name) => {
  if (name === 'server-only') return {};
  if (name === './http')
    return { PRIVATE_HEADERS: { 'Cache-Control': 'private, no-store' } };
  if (name === './supabase')
    return {
      createServerSecretClient: () => ({
        rpc: async (method, args) => {
          calls.push([method, args]);
          assert.ok(queue.length);
          return queue.shift();
        },
      }),
    };
  return require(name);
};
vm.runInNewContext(compiled, {
  exports: mod.exports,
  module: mod,
  require: mocked,
  process: { env: environment },
  Request,
  Response,
  URL,
  Number,
  Error,
});
const guard = mod.exports;
const request = (ip) =>
  new Request('http://localhost/api/reports', {
    headers: { 'x-test-ingress': ip, 'x-forwarded-for': '192.0.2.99' },
  });
const result = (data) => ({ data, error: null });
(async () => {
  assert.equal(
    guard.requestIpKey(request('203.0.113.1')),
    guard.requestIpKey(request('::ffff:203.0.113.1')),
  );
  assert.equal(
    guard.requestIpKey(request('2001:0db8:0:0:0:0:0:1')),
    guard.requestIpKey(request('2001:db8::1')),
  );
  assert.notEqual(
    guard.requestIpKey(request('203.0.113.1')),
    guard.requestIpKey(request('203.0.113.2')),
  );
  assert.throws(() => guard.requestIpKey(request('1.2.3.4, 5.6.7.8')));
  console.log(
    'PASS T1/MM5: pseudonymous normalized identity, ignores XFF, rejects multi-IP header',
  );
  queue.push(result({ allowed: true, count: 1 }));
  assert.equal(await guard.publicReadGuard(request('203.0.113.1')), null);
  queue.push(result({ abuse: 'RATE_LIMITED', retryAfter: 42 }));
  const denied = await guard.publicReadGuard(request('203.0.113.1'));
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get('Retry-After'), '42');
  console.log('PASS T2/T3: real guard maps allowance and 429 with Retry-After');
  queue.push(result({ token: 'test-reservation' }), result({ allowed: true }));
  assert.equal(
    await guard.guardedSignIn(request('203.0.113.1'), 'test', async () => null),
    null,
  );
  assert.equal(calls.at(-1)[1].outcome, 'failed');
  queue.push(result({ abuse: 'RATE_LIMITED' }));
  let authCalled = false;
  const blocked = await guard.guardedSignIn(
    request('203.0.113.1'),
    'test',
    async () => {
      authCalled = true;
      return {};
    },
  );
  assert.equal(blocked.status, 429);
  assert.equal(authCalled, false);
  console.log(
    'PASS RF2: failed login finalized, blocked login never calls authentication',
  );
  queue.push({ data: null, error: { code: 'offline' } });
  assert.equal(
    (await guard.publicReadGuard(request('203.0.113.1'))).status,
    503,
  );
  assert.equal(guard.abuseResponse('DUPLICATE').status, 409);
  assert.equal(guard.abuseResponse('WRITE_SUSPENDED').status, 429);
  assert.equal(queue.length, 0);
  console.log('PASS T4/T7: status mapping and fail-closed on database error');
  console.log(
    '4/4 supplemental smoke scenarios passed; no database or Vitest execution.',
  );
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
