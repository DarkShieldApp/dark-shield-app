// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportForm } from '../../src/components/ReportForm';

vi.mock('../../src/components/AuthProvider', () => ({
  useAuth: () => ({
    session: { access_token: 'token-local' },
    account: {
      authorization: { permissions: ['evidences.add', 'reports.create'] },
    },
    reloadAccount: vi.fn(),
  }),
}));

const id = '11111111-2222-4333-8444-555555555555';
const fetcher = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetcher.mockReset());
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(createElement(ReportForm)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function fillReport() {
  const fields = {
    'report-target-url': 'https://tienda.example/pago?sesion=privada',
    'report-title': 'Coste al finalizar',
    'report-category': 'hidden_costs',
    'report-description':
      'El resumen añade un coste fijo al finalizar la compra.',
    'report-steps': 'Abrir el carrito y comprobar el resumen.',
  };
  await act(async () => {
    for (const [id, value] of Object.entries(fields)) {
      const input = host.querySelector<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >('#' + id)!;
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(input),
        'value',
      )!.set!;
      setter.call(input, value);
      input.dispatchEvent(
        new Event(input instanceof HTMLSelectElement ? 'change' : 'input', {
          bubbles: true,
        }),
      );
    }
  });
}
function submit() {
  host
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

describe('creación de reportes', () => {
  it('enfoca el primer error y conserva el formulario sin emitir una escritura', async () => {
    await act(async () => submit());
    expect(document.activeElement?.id).toBe('report-target-url');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('solo ofrece evidencias tras un recibo válido y conserva el destino saneado', async () => {
    await fillReport();
    fetcher.mockResolvedValue(
      Response.json(
        { report: { id, createdAt: '2026-11-20T12:00:00Z' } },
        { status: 201 },
      ),
    );
    await act(async () => {
      submit();
      submit();
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(host.querySelector('[role=status]')?.textContent).toContain(
      'Reporte registrado',
    );
    const hrefs = [...host.querySelectorAll('a')].map((link) => link.href);
    expect(
      hrefs.some((href) => href.includes('/reports/' + id + '/evidences/new')),
    ).toBe(true);
    expect(hrefs.join('')).not.toContain('privada');
  });
  it('conserva los datos cuando falta el identificador de persistencia', async () => {
    await fillReport();
    fetcher.mockResolvedValue(Response.json({ report: {} }, { status: 201 }));
    await act(async () => submit());
    expect(host.querySelector('[role=alert]')?.textContent).toContain(
      'No se pudo confirmar',
    );
    expect(host.querySelector<HTMLInputElement>('#report-title')?.value).toBe(
      'Coste al finalizar',
    );
    expect(host.querySelector('a')).toBeNull();
  });
});

it.each([400, 403, 503])(
  'conserva la entrada y comunica el error HTTP %s',
  async (status) => {
    await fillReport();
    fetcher.mockResolvedValue(
      Response.json(
        {
          error: {
            message: 'No disponible',
            details: { title: 'Revisa el título' },
          },
        },
        { status },
      ),
    );
    await act(async () => submit());
    expect(host.textContent).toContain('No disponible');
    expect(host.querySelector<HTMLInputElement>('#report-title')?.value).toBe(
      'Coste al finalizar',
    );
  },
);
it('distingue la interrupción de red del recibo de escritura', async () => {
  await fillReport();
  fetcher.mockRejectedValue(new TypeError());
  await act(async () => submit());
  expect(host.querySelector('[role=alert]')?.textContent).toContain(
    'confirmar el envío',
  );
});
it('valida al abandonar un campo y retira el error al corregirlo', async () => {
  const fields = [
    ...host.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(
      // El relato de la ayuda de IA (HU-12) es opcional y no se valida al salir.
      'input,select,textarea:not(#report-assist-notes)',
    ),
  ];
  for (const field of fields)
    await act(async () => {
      field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
  expect(fields.every((f) => f.getAttribute('aria-invalid') === 'true')).toBe(
    true,
  );
  await fillReport();
  expect(fields.every((f) => f.getAttribute('aria-invalid') !== 'true')).toBe(
    true,
  );
});
