import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('server-only', () => ({}));
vi.mock('../../src/server/session', async (original) => ({
  ...(await original<typeof import('../../src/server/session')>()),
  createAuthenticatedSupabaseClient: vi.fn(),
}));

import { POST } from '../../src/app/api/reports/assist/route';
import {
  ASSIST_USER_LIMIT,
  ASSIST_USER_WINDOW_MS,
  reserveAssistCall,
  resetAssistUsage,
  suggestReport,
} from '../../src/server/ai/report-assist';
import { createAuthenticatedSupabaseClient } from '../../src/server/session';
import { SupabaseConfigurationError } from '../../src/lib/supabase/config';

const BODY = {
  notes: 'Al pagar aparecen 4 euros de gastos de gestión que no estaban antes.',
  targetUrl: 'https://tienda.example/checkout',
};

const SUGGESTION = {
  category: 'hidden_costs',
  title: 'Gastos de gestión en el pago',
  description: 'Se añade un posible cargo de gestión al final del proceso.',
  stepsToReproduce: '1. Añadir producto.\n2. Ir al pago.',
  confidence: 'medium',
  missingInfo: 'Importe base del producto.',
};

function authClient(permissions: string[] = ['reports.create']) {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: 'u1' } },
        error: null,
      })),
    },
    rpc: vi.fn(async () => ({ data: { permissions }, error: null })),
  } as unknown as SupabaseClient;
}

function deepseekOk() {
  return vi.fn(async () =>
    Response.json({
      choices: [
        {
          message: { role: 'assistant', content: JSON.stringify(SUGGESTION) },
          finish_reason: 'stop',
        },
      ],
    }),
  );
}

function post(body: string, token = 'token') {
  return POST(
    new Request('http://localhost/api/reports/assist', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body,
    }),
  );
}

beforeEach(() => {
  resetAssistUsage();
  vi.stubEnv('AI_DAILY_LIMIT', '');
  vi.stubEnv('DEEPSEEK_API_KEY', 'clave-de-prueba');
  vi.stubEnv('DEEPSEEK_MODEL', '');
});

describe('HU-12 · servicio de ayuda', () => {
  it('devuelve la sugerencia con el modelo por defecto', async () => {
    const result = await suggestReport(BODY, 'token', {
      authClient: authClient(),
      fetchImpl: deepseekOk(),
    });
    expect(result).toEqual({
      suggestion: SUGGESTION,
      model: 'deepseek-chat',
    });
  });

  it.each([
    [null, 'INVALID_PAYLOAD'],
    [[], 'INVALID_PAYLOAD'],
    [{ ...BODY, extra: 1 }, 'INVALID_PAYLOAD'],
    [{ notes: 5 }, 'INVALID_FIELD_TYPE'],
    [{ notes: 'corto' }, 'VALIDATION_ERROR'],
    [{ ...BODY, targetUrl: 'javascript:alert(1)' }, 'VALIDATION_ERROR'],
  ])('entrada no válida %j → 400 %s sin llamar a la IA', async (body, code) => {
    const fetchImpl = deepseekOk();
    await expect(
      suggestReport(body, 'token', { authClient: authClient(), fetchImpl }),
    ).rejects.toMatchObject({ status: 400, code });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('exige sesión y permiso de creación antes de gastar cuota', async () => {
    const fetchImpl = deepseekOk();
    await expect(
      suggestReport(BODY, null, { authClient: authClient(), fetchImpl }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      suggestReport(BODY, 'token', { authClient: authClient([]), fetchImpl }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('responde 503 si falta la clave en el servidor', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', '');
    await expect(
      suggestReport(BODY, 'token', {
        authClient: authClient(),
        fetchImpl: deepseekOk(),
      }),
    ).rejects.toMatchObject({ status: 503, code: 'AI_NOT_CONFIGURED' });
  });

  it('usa el modelo configurado', async () => {
    vi.stubEnv('DEEPSEEK_MODEL', 'otro-modelo');
    const fetchImpl = deepseekOk();
    const result = await suggestReport(BODY, 'token', {
      authClient: authClient(),
      fetchImpl,
    });
    expect(result.model).toBe('otro-modelo');
  });
});

describe('HU-12 · ruta POST /api/reports/assist', () => {
  it('rechaza JSON inválido', async () => {
    const response = await post('{');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: 'INVALID_JSON' },
    });
  });

  it('traduce errores de dominio y de configuración', async () => {
    const response = await post(JSON.stringify({ notes: 'corto' }));
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('private, no-store');

    vi.mocked(createAuthenticatedSupabaseClient).mockImplementation(() => {
      throw new SupabaseConfigurationError('sin configuración');
    });
    expect((await post(JSON.stringify(BODY))).status).toBe(503);

    vi.mocked(createAuthenticatedSupabaseClient).mockImplementation(() => {
      throw new Error('inesperado');
    });
    expect((await post(JSON.stringify(BODY))).status).toBe(500);
  });

  it('devuelve 200 con la sugerencia', async () => {
    vi.mocked(createAuthenticatedSupabaseClient).mockReturnValue(authClient());
    vi.stubGlobal('fetch', deepseekOk());
    const response = await post(JSON.stringify(BODY));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ suggestion: SUGGESTION });
  });
});

describe('HU-12 · protección de los créditos de la clave', () => {
  it('limita las sugerencias por usuario en la ventana de 10 minutos', async () => {
    const fetchImpl = deepseekOk();
    for (let i = 0; i < ASSIST_USER_LIMIT; i++)
      await suggestReport(BODY, 'token', {
        authClient: authClient(),
        fetchImpl,
      });
    await expect(
      suggestReport(BODY, 'token', { authClient: authClient(), fetchImpl }),
    ).rejects.toMatchObject({ status: 429, code: 'AI_RATE_LIMITED' });
    expect(fetchImpl).toHaveBeenCalledTimes(ASSIST_USER_LIMIT);
  });

  it('libera el cupo del usuario al pasar la ventana', () => {
    const start = Date.UTC(2026, 11, 9, 10);
    for (let i = 0; i < ASSIST_USER_LIMIT; i++) reserveAssistCall('u2', start);
    expect(() => reserveAssistCall('u2', start + 1)).toThrow();
    expect(() =>
      reserveAssistCall('u2', start + ASSIST_USER_WINDOW_MS),
    ).not.toThrow();
  });

  it('aplica el límite diario del servidor y lo reinicia al cambiar de día', () => {
    vi.stubEnv('AI_DAILY_LIMIT', '2');
    const day = Date.UTC(2026, 11, 9, 10);
    reserveAssistCall('a', day);
    reserveAssistCall('b', day);
    expect(() => reserveAssistCall('c', day)).toThrow(
      expect.objectContaining({ code: 'AI_DAILY_LIMIT' }),
    );
    expect(() => reserveAssistCall('c', day + 86_400_000)).not.toThrow();
  });

  it('desactiva la ayuda con límite 0 e ignora valores no válidos', () => {
    vi.stubEnv('AI_DAILY_LIMIT', '0');
    expect(() => reserveAssistCall('a')).toThrow();
    vi.stubEnv('AI_DAILY_LIMIT', 'muchos');
    expect(() => reserveAssistCall('a')).not.toThrow();
  });
});
