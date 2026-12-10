import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));
vi.mock('../../src/server/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/server/supabase')>()),
  createServerSupabaseClient: vi.fn(),
}));

import { createClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '../../src/server/supabase';
import { authenticateUsername } from '../../src/server/username-auth';

const adminClient = {
  rpc: vi.fn(),
  auth: {
    admin: {
      getUserById: vi.fn(),
    },
  },
};

const publicClient = {
  auth: {
    signInWithPassword: vi.fn(),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://project.example.com');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_server_only_test');

  adminClient.rpc.mockResolvedValue({ data: 'user-id', error: null });
  adminClient.auth.admin.getUserById.mockResolvedValue({
    data: { user: { email: 'person@example.com' } },
    error: null,
  });
  publicClient.auth.signInWithPassword.mockResolvedValue({
    data: {
      session: { access_token: 'access-token', refresh_token: 'refresh-token' },
    },
    error: null,
  });

  vi.mocked(createClient).mockReturnValue(
    adminClient as unknown as ReturnType<typeof createClient>,
  );
  vi.mocked(createServerSupabaseClient).mockReturnValue(
    publicClient as unknown as ReturnType<typeof createServerSupabaseClient>,
  );
});

describe('autenticación por nombre de usuario', () => {
  it('resuelve el correo solo en el servidor y devuelve los tokens de Auth', async () => {
    const result = await authenticateUsername('ejemplo', 'password');

    expect(adminClient.rpc).toHaveBeenCalledWith('lookup_active_username', {
      handle: 'ejemplo',
    });
    expect(adminClient.auth.admin.getUserById).toHaveBeenCalledWith('user-id');
    expect(publicClient.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'password',
    });
    expect(result).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });
  });

  it('usa verificación ficticia sin devolver sesión para perfil inexistente', async () => {
    adminClient.rpc.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    await expect(
      authenticateUsername('desconocido', 'password'),
    ).resolves.toBeNull();
    expect(adminClient.auth.admin.getUserById).not.toHaveBeenCalled();
    expect(publicClient.auth.signInWithPassword).toHaveBeenCalledWith({
      email: expect.stringMatching(/^missing-.*@invalid\.invalid$/),
      password: 'password',
    });
  });

  it('usa verificación ficticia sin devolver sesión para perfil inactivo', async () => {
    adminClient.rpc.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    await expect(
      authenticateUsername('ejemplo', 'password'),
    ).resolves.toBeNull();
    expect(adminClient.auth.admin.getUserById).not.toHaveBeenCalled();
    expect(publicClient.auth.signInWithPassword).toHaveBeenCalledWith({
      email: expect.stringMatching(/^missing-.*@invalid\.invalid$/),
      password: 'password',
    });
  });

  it('no devuelve sesión si la contraseña falla o falta confirmar el correo', async () => {
    publicClient.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { status: 400 },
    });

    await expect(
      authenticateUsername('ejemplo', 'password'),
    ).resolves.toBeNull();
  });

  it('rechaza claves secretas con formato no permitido', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', 'service_role');

    await expect(authenticateUsername('ejemplo', 'password')).rejects.toThrow(
      'debe ser una clave secreta sb_secret_',
    );
    expect(createClient).not.toHaveBeenCalled();
  });

  it('propaga fallos al consultar el perfil', async () => {
    adminClient.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'database unavailable' },
    });

    await expect(authenticateUsername('ejemplo', 'password')).rejects.toThrow(
      'No se pudo consultar la cuenta.',
    );
    expect(adminClient.auth.admin.getUserById).not.toHaveBeenCalled();
  });

  it('trata usuario inexistente en Auth como credenciales inválidas', async () => {
    adminClient.auth.admin.getUserById.mockResolvedValueOnce({
      data: { user: null },
      error: { status: 404 },
    });

    await expect(
      authenticateUsername('ejemplo', 'password'),
    ).resolves.toBeNull();
    expect(publicClient.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('propaga errores no esperados al consultar el usuario de Auth', async () => {
    adminClient.auth.admin.getUserById.mockResolvedValueOnce({
      data: { user: null },
      error: { status: 500 },
    });

    await expect(authenticateUsername('ejemplo', 'password')).rejects.toThrow(
      'No se pudo consultar la cuenta.',
    );
  });

  it('no inicia sesión si la cuenta de Auth no tiene correo', async () => {
    adminClient.auth.admin.getUserById.mockResolvedValueOnce({
      data: { user: { email: null } },
      error: null,
    });

    await expect(
      authenticateUsername('ejemplo', 'password'),
    ).resolves.toBeNull();
    expect(publicClient.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each([{ status: 0 }, { status: 500 }, { status: 503 }])(
    'informa fallos transitorios del servicio de Auth: %j',
    async (error) => {
      publicClient.auth.signInWithPassword.mockResolvedValueOnce({
        data: { session: null },
        error,
      });

      await expect(authenticateUsername('ejemplo', 'password')).rejects.toThrow(
        'El servicio de autenticación no está disponible.',
      );
    },
  );

  it('no devuelve una sesión ausente aunque no haya error de contraseña', async () => {
    publicClient.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });

    await expect(
      authenticateUsername('ejemplo', 'password'),
    ).resolves.toBeNull();
  });

  it('requiere una clave secreta de servidor', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', undefined);

    await expect(authenticateUsername('ejemplo', 'password')).rejects.toThrow(
      'Falta SUPABASE_SECRET_KEY',
    );
  });
});
