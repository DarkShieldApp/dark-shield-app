import { beforeEach, expect, it, vi } from 'vitest';
import {
  verifyEmailLink,
  INVALID_EMAIL_LINK,
} from '../../src/lib/supabase/email-link';
const { verifyOtp, updateUser, setSession, getSession } = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  setSession: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock('client-only', () => ({}));
vi.mock('../../src/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({ auth: { setSession, getSession } }),
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { verifyOtp, updateUser } }),
}));
const session = {
  user: { id: 'B' },
  access_token: 'recuperada',
  refresh_token: 'renovacion',
  expires_at: Math.ceil(Date.now() / 1000) + 3600,
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth.example.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  for (const method of [verifyOtp, setSession, getSession])
    method.mockResolvedValue({ data: { session }, error: null });
  updateUser.mockResolvedValue({ error: null });
});
it('canjea la prueba, instala B y cambia su contraseña con el cliente que la verificó', async () => {
  const link = await verifyEmailLink('ejemplo', 'recovery');
  expect(verifyOtp).toHaveBeenCalledWith({
    type: 'recovery',
    token_hash: 'ejemplo',
  });
  expect(setSession).toHaveBeenCalledWith({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  expect(link.userId).toBe('B');
  await link.changePassword('nueva');
  expect(updateUser).toHaveBeenCalledExactlyOnceWith({ password: 'nueva' });
});
it.each([verifyOtp, setSession])(
  'rechaza el fallo de canje o de instalación',
  async (method) => {
    method.mockResolvedValue({ data: { session: null }, error: {} });
    await expect(verifyEmailLink('usado', 'recovery')).rejects.toThrow(
      INVALID_EMAIL_LINK,
    );
    expect(updateUser).not.toHaveBeenCalled();
  },
);
it.each([
  'signup',
  'logout',
  'cuenta',
  'token',
  'caducado',
  'consulta',
] as const)('impide el cambio tras %s', async (scenario) => {
  const checked =
    scenario === 'caducado' ? { ...session, expires_at: 1 } : session;
  verifyOtp.mockResolvedValue({ data: { session: checked } });
  const link = await verifyEmailLink(
    'ejemplo',
    scenario === 'signup' ? 'signup' : 'recovery',
  );
  const current =
    scenario === 'logout'
      ? null
      : scenario === 'cuenta'
        ? { ...session, user: { id: 'A' } }
        : scenario === 'token'
          ? { ...session, access_token: 'A' }
          : session;
  getSession.mockResolvedValue({
    data: { session: current },
    error: scenario === 'consulta' ? {} : null,
  });
  await expect(link.changePassword('nueva')).rejects.toThrow(
    INVALID_EMAIL_LINK,
  );
  expect(updateUser).not.toHaveBeenCalled();
});
