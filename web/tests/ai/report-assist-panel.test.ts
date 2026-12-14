// @vitest-environment jsdom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ReportAssistPanel } from '../../src/components/ReportAssistPanel';
import { ReportForm } from '../../src/components/ReportForm';
import { createTestPage } from '../support/dom';

vi.mock('../../src/components/AuthProvider', () => ({
  useAuth: () => ({
    session: { access_token: 'token-local' },
    account: { authorization: { permissions: ['reports.create'] } },
    reloadAccount: vi.fn(),
  }),
}));

const SUGGESTION = {
  category: 'hidden_costs',
  title: 'Gastos de gestión en el pago',
  description: 'Se añade un posible cargo de gestión al final del proceso.',
  stepsToReproduce: '1. Añadir producto.\n2. Ir al pago.',
  confidence: 'high',
  missingInfo: 'Importe base del producto.',
};
const NOTES = 'Al pagar aparecen 4 euros de gastos de gestión que no estaban.';

const page = createTestPage();

async function type(selector: string, value: string) {
  const input = page.find<HTMLTextAreaElement | HTMLInputElement>(selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function renderPanel(accessToken: string | null = 'token-local') {
  const onApply = vi.fn();
  return {
    onApply,
    done: page.render(
      createElement(ReportAssistPanel, { targetUrl: '', accessToken, onApply }),
    ),
  };
}

describe('HU-12 · panel de ayuda de IA', () => {
  it('valida el relato sin llamar al servidor', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    await renderPanel().done;
    await page.click('Sugerir con IA');
    expect(page.content()).toContain('al menos 15 caracteres');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('pide iniciar sesión si no hay token', async () => {
    await renderPanel(null).done;
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    expect(page.content()).toContain('Inicia sesión');
  });

  it('muestra la propuesta y solo la aplica si el usuario la confirma', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ suggestion: SUGGESTION })),
    );
    const { onApply, done } = renderPanel();
    await done;
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    expect(page.content()).toContain('confianza alta');
    expect(page.content()).toContain('Importe base del producto.');
    expect(onApply).not.toHaveBeenCalled();
    await page.click('Descartar');
    expect(page.content()).not.toContain('Propuesta de la IA');
    await page.click('Sugerir con IA');
    await page.click('Usar propuesta');
    expect(onApply).toHaveBeenCalledWith(SUGGESTION);
  });

  it.each([
    [
      'error del servidor',
      async () =>
        Response.json(
          { error: { message: 'Se ha alcanzado el límite de uso de la IA.' } },
          { status: 429 },
        ),
      'límite de uso',
    ],
    [
      'error sin cuerpo',
      async () => new Response('x', { status: 500 }),
      'manualmente',
    ],
    [
      'respuesta inesperada',
      async () => Response.json({ suggestion: { a: 1 } }),
      'inesperada',
    ],
    [
      'fallo de red',
      async () => Promise.reject(new TypeError('offline')),
      'No se pudo contactar',
    ],
  ])('gestiona %s sin bloquear el formulario', async (_name, impl, text) => {
    vi.stubGlobal('fetch', vi.fn(impl));
    await renderPanel().done;
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    expect(page.content()).toContain(text);
    expect(page.find<HTMLButtonElement>('button').disabled).toBe(false);
  });

  it('degrada confianza ausente y sin información faltante', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          suggestion: { ...SUGGESTION, confidence: undefined, missingInfo: 3 },
        }),
      ),
    );
    await renderPanel().done;
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    expect(page.content()).toContain('confianza baja');
    expect(page.content()).not.toContain('Información que falta');
  });

  it('rellena el formulario de alta con la propuesta aceptada', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ suggestion: SUGGESTION })),
    );
    await page.render(createElement(ReportForm));
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    await page.click('Usar propuesta');
    expect(page.find<HTMLInputElement>('#report-title').value).toBe(
      SUGGESTION.title,
    );
    expect(page.find<HTMLSelectElement>('#report-category').value).toBe(
      'hidden_costs',
    );
    expect(page.find<HTMLTextAreaElement>('#report-steps').value).toBe(
      SUGGESTION.stepsToReproduce,
    );
  });

  it('marca como error una propuesta que no cumple las reglas del formulario', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ suggestion: { ...SUGGESTION, title: 'Ab' } }),
      ),
    );
    await page.render(createElement(ReportForm));
    await type('#report-assist-notes', NOTES);
    await page.click('Sugerir con IA');
    await page.click('Usar propuesta');
    expect(page.content()).toContain('al menos 5 caracteres');
  });
});
