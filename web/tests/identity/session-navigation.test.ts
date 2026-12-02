// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import Guard from '../../src/components/PermissionGuard';
import Header from '../../src/components/SiteHeader';
import AccountProfile from '../../src/app/profile/AccountProfile';
import { createTestPage } from '../support/dom';
import type { ProfileData } from '../../src/app/profile/profile-data';

const { state, router, nav } = vi.hoisted(() => ({
  state: {
    session: null as { user: { id: string } } | null,
    account: null as ProfileData | null,
    isLoading: false,
    accountLoading: false,
    error: null as Error | null,
    reloadAccount: vi.fn(),
    signOut: vi.fn(),
  },
  router: { push: vi.fn(), replace: vi.fn() },
  nav: { path: '/reports' },
}));
vi.mock('../../src/components/AuthProvider', () => ({ useAuth: () => state }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(location.search),
  useRouter: () => router,
}));
const page = createTestPage();
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(state, {
    session: null,
    account: null,
    isLoading: false,
    accountLoading: false,
    error: null,
  });
  nav.path = '/reports';
});
const data: ProfileData = {
  profile: {
    id: 'actor',
    username: 'autor',
    trustLevel: 20,
    isActive: true,
    roleCode: 'developer',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  authorization: { roleCode: 'developer', permissions: ['reports.create'] },
};
const guard = () =>
  h(Guard, {
    returnTo: '/reports/new',
    permission: 'reports.create',
    children: 'Formulario',
  });
it('distingue carga, invitado y perfil no disponible', async () => {
  state.isLoading = true;
  await page.render(guard());
  expect(page.find('[role=status]').textContent).toContain('Comprobando');
  state.isLoading = false;
  await page.render(guard());
  expect(page.find('a').getAttribute('href')).toBe(
    '/login?next=%2Freports%2Fnew',
  );
  state.session = { user: { id: 'actor' } };
  await page.render(guard());
  await page.click('Volver a comprobar');
  expect(state.reloadAccount).toHaveBeenCalledOnce();
  state.account = data;
  await page.render(guard());
  expect(page.content()).toContain('Formulario');
  state.account = {
    ...data,
    authorization: { ...data.authorization, permissions: [] },
  };
  await page.render(guard());
  expect(page.content()).toContain('Acceso restringido');
});
it('muestra el perfil vigente y permite reintentar un cierre fallido', async () => {
  await page.render(h(AccountProfile));
  expect(page.content()).toBe('');
  state.session = { user: { id: 'actor' } };
  state.account = data;
  await page.render(h(AccountProfile));
  expect(page.content()).toContain('20 / 100');
  state.signOut.mockRejectedValueOnce(new Error());
  await page.click('Cerrar sesión');
  expect(page.find('[role=alert]').textContent).toContain('cerrar');
  await page.click('Cerrar sesión');
  expect(router.replace).toHaveBeenCalledWith('/reports');
});
it('enlaza sesión y perfil desde la cabecera y conserva la consulta', async () => {
  history.replaceState(null, '', '/reports?scope=domain&target=example.test');
  state.isLoading = true;
  await page.render(h(Header));
  expect(page.content()).toContain('Comprobando sesión');
  state.isLoading = false;
  await page.render(h(Header));
  await act(async () => page.find('a[href^="/login"]').click());
  expect(router.push).toHaveBeenCalledWith(
    '/login?next=' + encodeURIComponent(location.pathname + location.search),
  );
  nav.path = '/login';
  await page.render(h(Header));
  expect(page.find('a[href="/login"]').getAttribute('aria-current')).toBe(
    'page',
  );
  state.session = { user: { id: 'actor' } };
  nav.path = '/reports/new';
  await page.render(h(Header));
  expect(page.find('a[href="/profile"]').textContent).toContain('Mi perfil');
  state.account = data;
  nav.path = '/profile';
  await page.render(h(Header));
  expect(page.find('a[href="/profile"]').textContent).toContain('@autor');
});
