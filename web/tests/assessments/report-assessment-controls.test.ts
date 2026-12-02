// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../../src/components/AuthProvider';
import { ReportSummaryCard } from '../../src/components/ReportSummaryCard';
import ReportSearch from '../../src/app/reports/ReportSearch';
import { loadProfileData } from '../../src/app/profile/profile-data';
vi.mock('../../src/app/profile/profile-data', async (original) => ({
  ...(await original<typeof import('../../src/app/profile/profile-data')>()),
  loadProfileData: vi.fn(),
}));
import { createBrowserSupabaseClient } from '../../src/lib/supabase/client';
import {
  ASSESSMENT_UNCONFIRMED,
  sendReportAssessment,
} from '../../src/lib/reports/assessments';

vi.mock('client-only', () => ({}));
// Se ejecutan el proveedor, la lectura de sesión, el componente y el consumidor HTTP.
vi.mock('../../src/lib/supabase/client', () => ({
  createBrowserSupabaseClient: vi.fn(),
}));

const reportId = '08a55555-1111-4111-8111-111111111111';
const otherReport = '08a55555-2222-4222-8222-222222222222';
const actor = '08a55555-3333-4333-8333-333333333333';
const session = {
  access_token: 'current-token',
  user: { id: actor },
} as Session;
const receipt = (action = 'validate', report = reportId) => ({
  id: '08a55555-4444-4444-8444-444444444444',
  reportId: report,
  action,
  createdAt: '2026-11-21T12:00:00.000001+00:00',
});
const getSession = vi.fn();
const unsubscribe = vi.fn();
const fetcher = vi.fn();
let onSession: (event: string, value: Session | null) => void;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/reports');
  vi.mocked(loadProfileData).mockResolvedValue({
    profile: {
      id: actor,
      username: 'autor',
      roleCode: 'collaborator',
      trustLevel: 20,
      isActive: true,
      createdAt: '2026-11-20T12:00:00Z',
      updatedAt: '2026-11-20T12:00:00Z',
    },
    authorization: {
      roleCode: 'collaborator',
      permissions: ['assessments.submit', 'reports.create'],
    },
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetcher);
  getSession.mockResolvedValue({
    data: { session: { access_token: 'current-token' } },
    error: null,
  });
  vi.mocked(createBrowserSupabaseClient).mockReturnValue({
    rpc: async () => ({ data: [], error: null }),
    auth: {
      getSession,
      onAuthStateChange: (callback: typeof onSession) => {
        onSession = callback;
        return { data: { subscription: { unsubscribe } } };
      },
    },
  } as unknown as ReturnType<typeof createBrowserSupabaseClient>);
  fetcher.mockImplementation(async (_url, options) =>
    Response.json(receipt(JSON.parse(options.body).action), { status: 201 }),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
async function mount(ids = [reportId], own: boolean | null = false) {
  await act(async () =>
    root.render(
      createElement(
        AuthProvider,
        null,
        ids.map((id) =>
          createElement(ReportSummaryCard, {
            key: id,
            own,
            report: {
              id,
              title: 'Reporte ' + id,
              description: 'Descripción del reporte',
              category: 'other',
              targetUrl: 'https://example.test/',

              createdAt: '2026-11-20T12:00:00Z',
              credibility: null,
            },
          }),
        ),
      ),
    ),
  );
}
async function authenticate(value: Session | null = session) {
  await act(async () => onSession('SIGNED_IN', value));
}
function buttons(id = reportId) {
  return [
    ...container.querySelectorAll<HTMLButtonElement>(`#report-${id} button`),
  ];
}
async function click(index = 0, id = reportId) {
  await act(async () => buttons(id)[index]!.click());
}
it('renders both controls in each public card, then offers a safe login link to guests', async () => {
  await mount([reportId, otherReport]);
  expect(container.querySelectorAll('article')).toHaveLength(2);
  expect(container.textContent).toContain('Credibilidad no disponible');
  expect(container.textContent).toContain('Comprobando sesión…');
  expect(buttons().map((button) => button.textContent)).toEqual([
    'Validar reporte',
    'Invalidar reporte',
  ]);
  expect(buttons().every((button) => button.disabled)).toBe(true);
  await authenticate(null);
  await click();
  expect(container.textContent).toContain(
    'Inicia sesión para validar o invalidar reportes.',
  );
  const link = container.querySelector('a')!;
  expect(link.getAttribute('href')).toBe('/login?next=%2Freports');
  expect(getSession).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
it.each(['validate', 'invalidate'])(
  'sends %s for the actual card with the current HU-11 token',
  async (action) => {
    await mount();
    await authenticate();
    await click(action === 'validate' ? 0 : 1);
    expect(getSession).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      `/api/reports/${reportId}/assessments`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer current-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action }),
        cache: 'no-store',
        redirect: 'error',
      },
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      action === 'validate'
        ? 'Validación registrada.'
        : 'Invalidación registrada.',
    );
    expect(container.textContent).not.toContain(
      'La valoración se guardó. Vuelve a consultar',
    );
    expect(container.textContent).toContain('Credibilidad no disponible');
    expect(buttons().every((button) => !button.disabled)).toBe(true);
  },
);
it('locks both actions synchronously, awaits confirmation and keeps cards independent', async () => {
  let resolve!: (value: Response) => void;
  fetcher.mockReturnValue(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  await mount([reportId, otherReport]);
  await authenticate();
  await act(async () => {
    buttons()[0]!.click();
    buttons()[1]!.click();
    buttons()[0]!.click();
  });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(buttons().every((button) => button.disabled)).toBe(true);
  expect(buttons(otherReport).every((button) => !button.disabled)).toBe(true);
  expect(container.querySelector('section[aria-busy="true"]')).not.toBeNull();
  expect(container.textContent).toContain('Guardando valoración…');
  expect(container.textContent).not.toContain('registrada.');
  fetcher.mockResolvedValue(
    Response.json(receipt('invalidate', otherReport), { status: 201 }),
  );
  await click(1, otherReport);
  expect(fetcher.mock.calls[1]?.[0]).toContain(otherReport);
  expect(
    container.querySelector(`#report-${otherReport}`)?.textContent,
  ).toContain('Invalidación registrada.');
  await act(async () => resolve(Response.json(receipt(), { status: 201 })));
  expect(container.querySelector(`#report-${reportId}`)?.textContent).toContain(
    'Validación registrada.',
  );
});
it.each([
  [400, 'INVALID_INPUT', 'Revisa el reporte'],
  [401, 'UNAUTHENTICATED', 'ha caducado'],
  [403, 'FORBIDDEN', 'no tiene autorización'],
  [403, 'OWN_REPORT', 'propio reporte'],
  [404, 'REPORT_NOT_FOUND', 'ya no está disponible'],
  [409, 'ASSESSMENT_CONFLICT', 'condiciones cambiaron'],
  [503, 'POLICY_UNAVAILABLE', 'política de participación'],
  [503, 'SERVICE_UNAVAILABLE', 'podría haberse guardado'],
] as const)(
  'presents safe feedback for %i %s without retrying',
  async (status, code, message) => {
    fetcher.mockResolvedValue(
      Response.json(
        { error: { code, message: 'secret internal detail' } },
        { status },
      ),
    );
    await mount();
    await authenticate();
    await click();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      message,
    );
    expect(container.textContent).not.toContain('secret internal detail');
    expect(container.textContent).not.toContain('registrada.');
    expect(fetcher).toHaveBeenCalledOnce();
    if (status === 401)
      expect(container.querySelector('a')?.getAttribute('href')).toBe(
        '/login?next=%2Freports',
      );
  },
);
it.each([
  [200, receipt()],
  [201, null],
  [201, []],
  [201, {}],
  [201, { ...receipt(), id: 'bad' }],
  [201, { ...receipt(), reportId: otherReport }],
  [201, { ...receipt(), action: 'invalidate' }],
  [201, { ...receipt(), createdAt: null }],
  [201, { ...receipt(), createdAt: 'bad' }],
  [201, { ...receipt(), extra: 'secret' }],
  [500, { error: { code: 'UNAUTHENTICATED' } }],
  [503, { error: { code: '__proto__' } }],
] as const)(
  'does not claim success for unexpected response %#',
  async (status, body) => {
    fetcher.mockResolvedValue(Response.json(body, { status }));
    await mount();
    await authenticate();
    await click();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      ASSESSMENT_UNCONFIRMED,
    );
    expect(fetcher).toHaveBeenCalledOnce();
  },
);
it.each(['network', 'json'])(
  'does not retry after a %s failure',
  async (kind) => {
    if (kind === 'network')
      fetcher.mockRejectedValue(new Error('secret network error'));
    else fetcher.mockResolvedValue(new Response('not json', { status: 201 }));
    await mount();
    await authenticate();
    await click();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      ASSESSMENT_UNCONFIRMED,
    );
    expect(fetcher).toHaveBeenCalledOnce();
  },
);
it.each([null, 'session-error'])(
  'does not write when getAccessToken has no valid session (%s)',
  async (kind) => {
    getSession.mockResolvedValue({ data: { session: null }, error: kind });
    await mount();
    await authenticate();
    await click();
    expect(fetcher).not.toHaveBeenCalled();
    expect(container.textContent).toContain('ha caducado');
    expect(container.querySelector('a')).not.toBeNull();
  },
);
it('handles a failed session read without leaking details', async () => {
  getSession.mockRejectedValue(new Error('secret session error'));
  await mount();
  await authenticate();
  await click();
  expect(container.textContent).toContain(
    'No se ha enviado ninguna valoración',
  );
  expect(container.textContent).not.toContain('secret');
  expect(fetcher).not.toHaveBeenCalled();
});
it('does not submit if the user signs out while reading the token', async () => {
  let resolve!: (value: unknown) => void;
  getSession.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  await mount();
  await authenticate();
  await click();
  await authenticate(null);
  await act(async () =>
    resolve({ data: { session: { access_token: 'old' } }, error: null }),
  );
  expect(fetcher).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Inicia sesión');
});
it('ignores a late result after logout and never shows it to the next account', async () => {
  let resolve!: (value: Response) => void;
  fetcher.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  await mount();
  await authenticate();
  await click();
  await authenticate({
    ...session,
    user: { ...session.user, id: 'different-user' },
  });
  await act(async () => resolve(Response.json(receipt(), { status: 201 })));
  expect(container.textContent).not.toContain('registrada.');
  expect(buttons().every((button) => button.disabled)).toBe(true);
});
it('shows sanitized provider failures and disables all actions', async () => {
  vi.mocked(createBrowserSupabaseClient).mockImplementation(() => {
    throw new Error('secret config');
  });
  await mount();
  await click();
  expect(container.textContent).toContain('No se pudo comprobar la sesión');
  expect(container.textContent).not.toContain('secret config');
  expect(fetcher).not.toHaveBeenCalled();
});
it('uses keyboard-focusable native buttons, an accessible group and live feedback', async () => {
  await mount();
  await authenticate();
  buttons()[0]!.focus();
  expect(document.activeElement).toBe(buttons()[0]);
  expect(buttons()[0]?.type).toBe('button');
  expect(container.querySelector('section')?.getAttribute('aria-label')).toBe(
    'Valorar este reporte',
  );
  expect(
    container.querySelector('[role="status"]')?.getAttribute('aria-live'),
  ).toBe('polite');
});
it('rejects missing tokens and invalid IDs before HTTP even outside the component', async () => {
  expect(await sendReportAssessment(reportId, 'validate', null)).toMatchObject({
    kind: 'error',
    requiresLogin: true,
  });
  expect(
    await sendReportAssessment('../other', 'validate', 'token'),
  ).toMatchObject({ kind: 'error', requiresLogin: false });
  expect(fetcher).not.toHaveBeenCalled();
});

it('keeps the real search, pagination and credibility states intact when assessing a card', async () => {
  const row = (id: string) => ({
    id,
    title: 'Reporte ' + id,
    description: 'Descripción del reporte',
    category: 'other',
    targetUrl: 'https://example.test/',

    createdAt: '2026-11-20T12:00:00Z',
    credibility: null,
  });
  const pageOne = { items: [row(reportId)], nextCursor: 'next-page' };
  const pageTwo = {
    items: [
      {
        ...row(otherReport),
        credibility: {
          factors: {
            visibleEvidences: 0,
            validations: 0,
            invalidations: 0,
            assessors: 0,
          },
          level: 'medium',
          sufficientData: false,
          updatedAt: '2026-11-20T12:00:00Z',
        },
      },
    ],
    nextCursor: null,
  };
  fetcher.mockImplementation(async (url, options) => {
    if (options.method === 'POST')
      return Response.json(receipt(), { status: 201 });
    return Response.json(String(url).includes('cursor=') ? pageTwo : pageOne);
  });
  await act(async () =>
    root.render(createElement(AuthProvider, null, createElement(ReportSearch))),
  );
  await authenticate(null);
  const input = container.querySelector<HTMLInputElement>('#query')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, 'https://example.test/');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    input
      .closest('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(container.querySelectorAll('article')).toHaveLength(1);
  expect(buttons().every((button) => button.disabled)).toBe(true);
  await authenticate();
  const more = [...container.querySelectorAll('button')].find(
    (button) => button.textContent === 'Cargar más',
  )!;
  fetcher.mockResolvedValueOnce(
    Response.json({ error: { code: 'SERVICE_UNAVAILABLE' } }, { status: 503 }),
  );
  await act(async () => more.click());
  expect(container.textContent).toContain('no está disponible en este momento');
  const retry = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Reintentar'),
  );
  expect(retry).toBeDefined();
  await act(async () => retry!.click());

  expect(container.querySelectorAll('article')).toHaveLength(2);
  expect(container.textContent).toContain('Datos insuficientes');
  expect(container.textContent).toContain('Credibilidad no disponible');
  expect(fetcher.mock.calls[1]?.[0]).toContain('cursor=next-page');
  await click();
  expect(fetcher).toHaveBeenCalledTimes(5);
  expect(container.textContent).toContain(
    'La valoración se guardó. Vuelve a consultar',
  );
  expect(container.querySelectorAll('article')).toHaveLength(2);
  expect(input.value).toBe('https://example.test/');
  expect(container.querySelector(`#report-${reportId}`)?.textContent).toContain(
    'Validación registrada.',
  );
  expect(
    container.querySelector(`#report-${otherReport}`)?.textContent,
  ).not.toContain('registrada.');
  expect(container.textContent).toContain('Datos insuficientes');
});

it('bloquea el envío cuando el perfil pierde el permiso de valorar', async () => {
  vi.mocked(loadProfileData).mockResolvedValue({
    profile: {
      id: actor,
      username: 'autor',
      roleCode: 'developer',
      trustLevel: 14,
      isActive: true,
      createdAt: '2026-11-20T12:00:00Z',
      updatedAt: '2026-11-20T12:00:00Z',
    },
    authorization: { roleCode: 'developer', permissions: [] },
  });
  await mount();
  await authenticate();
  expect(buttons().every((button) => button.disabled)).toBe(true);
  await click();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([true, null])(
  'mantiene la valoración deshabilitada para autoría propia o pendiente (%s)',
  async (own) => {
    await mount([reportId], own);
    await authenticate();
    expect(buttons().every((button) => button.disabled)).toBe(true);
    await click();
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it('alterna el ámbito, valida la dirección y recupera una consulta al navegar por el historial', async () => {
  const press = async (label: string) => {
    const button = [...container.querySelectorAll('button')].find((el) =>
      el.textContent?.startsWith(label),
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };
  fetcher
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: 'SERVICE_UNAVAILABLE' } },
        { status: 503 },
      ),
    )
    .mockResolvedValue(Response.json({ items: [], nextCursor: null }));
  await act(async () =>
    root.render(createElement(AuthProvider, null, createElement(ReportSearch))),
  );
  await authenticate(null);
  await press('Consultar');
  expect(container.textContent).toContain('Revisa la dirección');
  await press('Corregir la dirección');
  expect(document.activeElement?.id).toBe('query');
  await press('Dominio');
  expect(container.textContent).toContain('Dominio o URL');
  await press('Página');
  expect(container.textContent).toContain('URL de página');
  await act(async () => {
    history.replaceState(
      null,
      '',
      '/reports?scope=domain&target=www.example.org',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(container.textContent).toContain('no está disponible en este momento');
  await press('Reintentar');
  expect(container.textContent).toContain('Sin reportes');
  await press('Probar otra dirección');
  expect(document.activeElement?.id).toBe('query');
  await act(async () => {
    history.replaceState(null, '', '/reports');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(container.textContent).toContain('Empieza con una búsqueda');
});

it('propaga errores de cierre y descarta el perfil pendiente al cambiar de cuenta', async () => {
  const client = createBrowserSupabaseClient();
  vi.mocked(createBrowserSupabaseClient).mockReturnValue(client);
  const fail = vi.fn().mockResolvedValue({ error: 'sin conexión' });
  Object.assign(client.auth, { signOut: fail });
  let observed: ReturnType<typeof useAuth>;
  function Probe() {
    observed = useAuth();
    return observed.account?.profile.username ?? 'sin perfil';
  }
  await act(async () =>
    root.render(createElement(AuthProvider, null, createElement(Probe))),
  );
  await authenticate();
  expect(container.textContent).toBe('autor');
  await act(async () => {
    await expect(observed!.signOut()).rejects.toThrow('Error de autenticación');
  });
  expect(fail).toHaveBeenCalledOnce();
  vi.mocked(loadProfileData).mockRejectedValueOnce(new Error('sin conexión'));
  await authenticate({
    ...session,
    user: { ...session.user, id: 'otra-cuenta' },
  });
  expect(container.textContent).toBe('sin perfil');
});

it('al volver a entrar con la misma identidad espera al perfil vigente', async () => {
  let observed: ReturnType<typeof useAuth>;
  function Probe() {
    observed = useAuth();
    return observed.account?.profile.username ?? 'sin perfil';
  }
  await act(async () =>
    root.render(createElement(AuthProvider, null, createElement(Probe))),
  );
  await authenticate();
  expect(container.textContent).toBe('autor');
  await authenticate(null);
  let rejectProfile!: (error: Error) => void;
  vi.mocked(loadProfileData).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectProfile = reject;
      }),
  );
  await authenticate();
  expect(observed!.accountLoading).toBe(true);
  expect(container.textContent).toBe('sin perfil');
  await act(async () => rejectProfile(new Error('Perfil inactivo')));
  expect(observed!.accountLoading).toBe(false);
});
it('mantiene la sesión si el proveedor rechaza el cierre y devuelve al invitado tras finalizarlo', async () => {
  const client = createBrowserSupabaseClient();
  vi.mocked(createBrowserSupabaseClient).mockReturnValue(client);
  const signOut = vi
    .fn()
    .mockResolvedValueOnce({ error: new Error('incidencia') })
    .mockResolvedValueOnce({ error: null });
  Object.assign(client.auth, { signOut });
  let observed: ReturnType<typeof useAuth>;
  function Probe() {
    observed = useAuth();
    return observed.session ? 'activa' : 'invitado';
  }
  await act(async () =>
    root.render(createElement(AuthProvider, null, createElement(Probe))),
  );
  await authenticate();
  await act(async () => {
    await expect(observed!.signOut()).rejects.toThrow('incidencia');
  });
  expect(container.textContent).toBe('activa');
  await act(async () => observed!.signOut());
  await authenticate(null);
  expect(container.textContent).toBe('invitado');
});

it('descarta el token de otra cuenta obtenido después de pulsar', async () => {
  await mount();
  await authenticate();
  getSession.mockResolvedValue({
    data: { session: { ...session, access_token: 'de-otra-cuenta' } },
  });
  await click();
  expect(fetcher).not.toHaveBeenCalled();
});
