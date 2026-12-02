// @vitest-environment jsdom
import { File as LocalFile } from 'node:buffer';
import { act, createElement as h } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../src/components/AuthProvider';
import Guard from '../../src/components/PermissionGuard';
import { ReportForm } from '../../src/components/ReportForm';
import EvidenceForm from '../../src/app/reports/EvidenceForm';
import { createTestPage } from '../support/dom';

let notify: (event: string, session: unknown) => void;
vi.mock('client-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('../../src/lib/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      onAuthStateChange: (callback: typeof notify) => {
        notify = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  }),
}));
const page = createTestPage();
const author = 'aaaaaaaa-1111-4111-8111-111111111111';
const reader = 'bbbbbbbb-1111-4111-8111-111111111111';
const report = 'cccccccc-1111-4111-8111-111111111111';
const fetcher = vi.fn();
let user = author;
let status = 200;
let permissions: string[];
let wait: Promise<void> | undefined;
let release: () => void;
function delay() {
  wait = new Promise<void>((resolve) => {
    release = resolve;
  });
}
const session = (id: string, sid: string, rotation = 1) => ({
  user: { id },
  access_token:
    'header.' +
    btoa(JSON.stringify({ session_id: sid, iat: rotation })) +
    '.signature',
});
async function emit(
  event: string,
  id = author,
  sid = 'session-A',
  rotation = 1,
) {
  user = id;
  await act(async () =>
    notify(event, event === 'SIGNED_OUT' ? null : session(id, sid, rotation)),
  );
}
beforeEach(() => {
  user = author;
  status = 200;
  wait = undefined;
  permissions = ['reports.create', 'evidences.add'];
  fetcher.mockReset().mockImplementation(async (path: string) => {
    const id = user;
    if (path === '/api/me/profile') {
      await wait;
      return Response.json(
        {
          id,
          username: 'autor',
          trustLevel: 20,
          roleCode: 'collaborator',
          isActive: true,
          createdAt: '2026',
          updatedAt: '2026',
        },
        { status },
      );
    }
    if (path === '/api/me/permissions')
      return Response.json({ roleCode: 'collaborator', permissions });
    throw new Error('Solicitud inesperada');
  });
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('File', LocalFile);
  Object.defineProperties(URL, {
    createObjectURL: { value: () => 'blob:imagen', configurable: true },
    revokeObjectURL: { value: vi.fn(), configurable: true },
  });
});
async function open(evidence = false) {
  const editor = evidence
    ? h(EvidenceForm, { reportId: report, returnTo: '/reports' })
    : h(ReportForm, {});
  await page.render(
    h(
      AuthProvider,
      null,
      h(Guard, {
        permission: evidence ? 'evidences.add' : 'reports.create',
        returnTo: '/reports',
        children: editor,
      }),
    ),
  );
  await emit('SIGNED_IN');
}
const focus = () =>
  act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
const input = () => page.find<HTMLInputElement>('#report-title');
async function typeTitle() {
  await act(async () => {
    const el = input();
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(el, 'Borrador privado');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function choose() {
  const file = new File(
    [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])],
    'foto.png',
    { type: 'image/png' },
  );
  const field = page.find<HTMLInputElement>('input[type=file]');
  Object.defineProperty(field, 'files', { value: [file], configurable: true });
  await act(async () => {
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
it('conserva el borrador mientras comprueba, falla y vuelve a comprobar el permiso', async () => {
  await open();
  await typeTitle();
  delay();
  await focus();
  expect(input().value).toBe('Borrador privado');
  expect(page.find('button[type=submit]').matches(':disabled')).toBe(true);
  await page.submit();
  status = 503;
  await act(async () => release());
  expect(input().value).toBe('Borrador privado');
  expect(page.find('button[type=submit]').matches(':disabled')).toBe(true);
  status = 200;
  await page.click('Volver a comprobar');
  expect(input().value).toBe('Borrador privado');
  expect(page.find('button[type=submit]').matches(':disabled')).toBe(false);
  permissions = [];
  await focus();
  expect(page.content()).toContain('Acceso restringido');
  expect(document.querySelector('#report-title')).toBeNull();
  expect(fetcher.mock.calls.every(([p]) => p.startsWith('/api/me/'))).toBe(
    true,
  );
});
it('mantiene la selección, la miniatura y el recibo durante el foco y la renovación', async () => {
  await open(true);
  await choose();
  const preview = page.find('img');
  delay();
  await focus();
  expect(page.find('img')).toBe(preview);
  await page.click('Subir evidencias');
  expect(fetcher.mock.calls.every(([p]) => p.startsWith('/api/me/'))).toBe(
    true,
  );
  await act(async () => release());
  await emit('TOKEN_REFRESHED', author, 'session-A', 2);
  expect(page.find('img')).toBe(preview);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  let confirm!: (r: Response) => void;
  fetcher
    .mockResolvedValueOnce(
      Response.json(
        {
          uploads: [
            { uploadId: report, signedUrl: 'http://storage.test/local' },
          ],
        },
        { status: 201 },
      ),
    )
    .mockResolvedValueOnce(new Response())
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          confirm = resolve;
        }),
    );
  await page.click('Subir evidencias');
  await emit('TOKEN_REFRESHED', author, 'session-A', 3);
  await act(async () =>
    confirm(
      Response.json(
        {
          evidence: {
            id: report,
            reportId: report,
            originalName: 'foto.png',
            mimeType: 'image/png',
            sizeBytes: 12,
            moderationStatus: 'visible',
            createdAt: '2026-01-01T10:00:00Z',
          },
        },
        { status: 201 },
      ),
    ),
  );
  expect(page.content()).toContain('Guardada en el reporte');
  await focus();
  expect(page.content()).toContain('Guardada en el reporte');
  expect(
    fetcher.mock.calls.filter(([, o]) => o?.method === 'POST'),
  ).toHaveLength(2);
});
it.each(['otra cuenta', 'nueva sesión de A', 'salida y entrada agrupadas'])(
  'descarta el borrador al cambiar a %s y descarta la consulta tardía',
  async (scenario) => {
    await open();
    await typeTitle();
    delay();
    await focus();
    wait = undefined;
    const nextUser = scenario === 'otra cuenta' ? reader : author;
    await act(async () => {
      if (scenario === 'salida y entrada agrupadas') notify('SIGNED_OUT', null);
      user = nextUser;
      notify(
        'SIGNED_IN',
        session(
          nextUser,
          scenario === 'salida y entrada agrupadas' ? 'session-A' : 'session-B',
          2,
        ),
      );
    });
    expect(input().value).toBe('');
    await act(async () => release());
    expect(input().value).toBe('');
  },
);

it('conserva la confirmación incierta sin repetirla al volver el foco', async () => {
  await open(true);
  await choose();
  fetcher
    .mockResolvedValueOnce(
      Response.json(
        {
          uploads: [
            { uploadId: report, signedUrl: 'http://storage.test/local' },
          ],
        },
        { status: 201 },
      ),
    )
    .mockResolvedValueOnce(new Response())
    .mockRejectedValueOnce(new TypeError());
  await page.click('Subir evidencias');
  await focus();
  expect(page.content()).toContain('Confirmación incierta');
  await page.click('Subir evidencias');
  expect(
    fetcher.mock.calls.filter(([, o]) => o?.method === 'POST'),
  ).toHaveLength(2);
  status = 403;
  await focus();
  expect(page.content()).toContain('Acceso restringido');
  expect(document.querySelector('img')).toBeNull();
});
it('un recibo pendiente de A no aparece en B', async () => {
  await open(true);
  await choose();
  let confirm!: (r: Response) => void;
  fetcher
    .mockResolvedValueOnce(
      Response.json(
        {
          uploads: [
            { uploadId: report, signedUrl: 'http://storage.test/local' },
          ],
        },
        { status: 201 },
      ),
    )
    .mockResolvedValueOnce(new Response())
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          confirm = resolve;
        }),
    );
  await page.click('Subir evidencias');
  await emit('SIGNED_IN', reader, 'otra');
  await act(async () => confirm(Response.json({}, { status: 201 })));
  expect(document.querySelector('img')).toBeNull();
  expect(page.content()).not.toContain('Confirmación incierta');
  expect(
    fetcher.mock.calls.filter(([, o]) => o?.method === 'POST'),
  ).toHaveLength(2);
});

it('conserva los errores de campo y el recibo de un POST anterior a la renovación', async () => {
  await open();
  await page.submit();
  const hint = page.find('#error-title').textContent;
  await focus();
  expect(page.find('#error-title').textContent).toBe(hint);
  await act(async () => {
    for (const [selector, value] of [
      ['#report-target-url', 'https://tienda.example/pago'],
      ['#report-category', 'hidden_costs'],
      ['#report-title', 'Coste añadido'],
      ['#report-description', 'Se añade un cargo al final de la compra.'],
      ['#report-steps', 'Abrir el resumen y revisar el precio.'],
    ] as const) {
      const el = page.find<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >(selector);
      Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        'value',
      )!.set!.call(el, value);
      el.dispatchEvent(
        new Event(el.tagName === 'SELECT' ? 'change' : 'input', {
          bubbles: true,
        }),
      );
    }
  });
  let finish!: (r: Response) => void;
  fetcher.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  await page.submit();
  await emit('TOKEN_REFRESHED', author, 'session-A', 2);
  await page.submit();
  await act(async () =>
    finish(
      Response.json(
        { report: { id: report, createdAt: '2026-01-01T10:00:00Z' } },
        { status: 201 },
      ),
    ),
  );
  await focus();
  expect(page.content()).toContain('Reporte registrado');
  expect(
    fetcher.mock.calls.filter(([path]) => path === '/api/reports'),
  ).toHaveLength(1);
});
