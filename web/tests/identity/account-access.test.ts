// @vitest-environment jsdom
import { createElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import AccountAccess from '../../src/app/login/AccountAccess';
import { createTestPage } from '../support/dom';
import { verifyEmailLink } from '../../src/lib/supabase/email-link';
import * as auth from '../../src/lib/supabase/password-auth';

const { state, router } = vi.hoisted(() => ({
  state: {
    session: null as { access_token: string; user: { id: string } } | null,
    error: null,
    isLoading: false,
  },
  router: { replace: vi.fn() },
}));
vi.mock('../../src/components/AuthProvider', () => ({ useAuth: () => state }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../src/lib/supabase/password-auth', () => ({
  signInWithPassword: vi.fn(),
  registerWithPassword: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
}));
vi.mock('../../src/lib/supabase/email-link', () => ({
  INVALID_EMAIL_LINK: 'El enlace ha caducado o no es válido.',
  verifyEmailLink: vi.fn(),
}));
const session = { access_token: 'local', user: { id: 'local-id' } };
const changePassword = vi.fn();
const page = createTestPage();
beforeEach(() => {
  vi.resetAllMocks();
  state.session = null;
  history.replaceState(null, '', '/login');
});
async function open(query = '') {
  history.replaceState(null, '', '/login' + query);
  await page.render(createElement(AccountAccess));
}
function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values))
    page.find<HTMLInputElement>('input[name=' + name + ']').value = value;
}
it('inicia sesión y retorna a la creación solicitada', async () => {
  await open('?next=%2Freports%2Fnew');
  fill({ identifier: 'autor', password: 'prueba' });
  await page.submit();
  expect(auth.signInWithPassword).toHaveBeenCalledWith('autor', 'prueba');
  expect(router.replace).toHaveBeenCalledWith('/reports/new');
});
it('mantiene el formulario tras un fallo de conexión y permite reintentar', async () => {
  vi.mocked(auth.signInWithPassword).mockRejectedValueOnce(new TypeError());
  await open();
  await page.submit();
  expect(page.find('[role=alert]').textContent).toContain('conectar');
  await page.submit();
  expect(router.replace).toHaveBeenCalledWith('/reports');
});
it('solicita un alta y permite volver al acceso', async () => {
  await open();
  await page.click('Crear cuenta');
  fill({ username: 'autor', email: 'autor@example.test', password: 'prueba' });
  await page.submit();
  expect(auth.registerWithPassword).toHaveBeenCalledWith(
    'autor',
    'autor@example.test',
    'prueba',
  );
  expect(page.find('[role=status]').textContent).toContain('confirmar');
  await page.click('Volver al acceso');
  expect(page.find('input[name=identifier]')).toBeTruthy();
});
it('solicita recuperación sin identificar cuentas existentes', async () => {
  await open();
  await page.click('¿Olvidaste tu contraseña?');
  fill({ email: 'autor@example.test' });
  await page.submit();
  expect(auth.requestPasswordReset).toHaveBeenCalledWith('autor@example.test');
  expect(page.find('[role=status]').textContent).toContain(
    'Si existe una cuenta',
  );
});
it('reconoce un enlace de recuperación caducado', async () => {
  await open('?resetPassword=1');
  expect(page.find('[role=alert]').textContent).toContain('caducado');
  expect(page.find('input[name=email]')).toBeTruthy();
});
it('comprueba ambas contraseñas y conserva el nombre canónico', async () => {
  state.session = session;
  vi.mocked(verifyEmailLink).mockResolvedValue({
    token: 'local',
    userId: 'local-id',
    type: 'recovery',
    changePassword,
  });
  await open('?resetPassword=1#type=recovery&token_hash=ejemplo');
  fill({ password: 'nueva', repeat: 'otra' });
  await page.submit();
  expect(page.find('[role=alert]').textContent).toContain('no coinciden');
  expect(changePassword).not.toHaveBeenCalled();
  fill({ repeat: 'nueva' });
  await page.submit();
  expect(changePassword).toHaveBeenCalledExactlyOnceWith('nueva');
  expect(location.search).toBe('');
  expect(page.find('[role=status]').textContent).toContain(
    'Conservas tu nombre',
  );
});
it.each([
  '?resetPassword=1',
  '?emailConfirmed=1',
  '?resetPassword=1#type=recovery&token_hash=usado',
])('una sesión previa no acredita %s', async (query) => {
  state.session = session;
  vi.mocked(verifyEmailLink).mockRejectedValue(new Error('usado'));
  await open(query);
  expect(page.find('[role=alert]').textContent).toContain('caducado');
  expect(document.querySelector('input[name=password]')).toBeNull();
  expect(changePassword).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});
it('retorna al perfil tras verificar el alta', async () => {
  vi.mocked(verifyEmailLink).mockResolvedValue({
    token: 'local',
    userId: 'local-id',
    type: 'signup',
    changePassword,
  });
  await open('?emailConfirmed=1#type=signup&token_hash=ejemplo');
  expect(router.replace).toHaveBeenCalledWith('/profile');
});
