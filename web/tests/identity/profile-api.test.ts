import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '../../src/server/profiles';
import { SupabaseConfigurationError } from '../../src/lib/supabase/config';

vi.mock('server-only', () => ({}));

vi.mock('../../src/server/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/server/session')>()),
  extractBearerToken: vi.fn(),
  createAuthenticatedSupabaseClient: vi.fn(),
  verifyBearer: vi.fn(),
}));

vi.mock('../../src/server/profile-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/server/profile-query')>()),
  getMyProfile: vi.fn(),
}));

import { GET } from '../../src/app/api/me/profile/route';
import {
  createAuthenticatedSupabaseClient,
  extractBearerToken,
  verifyBearer,
} from '../../src/server/session';
import { getMyProfile } from '../../src/server/profile-query';

// HU-10/T3: Comprueba la API de perfil autenticado.

const userId = '11111111-1111-4111-8111-111111111111';

const exampleProfile: Profile = {
  id: userId,
  username: 'Usuario de prueba',
  trustLevel: 65,
  isActive: true,
  roleCode: 'collaborator',
  createdAt: '2026-11-19T10:00:00Z',
  updatedAt: '2026-11-19T10:00:00Z',
};

function createRequest(token?: string) {
  return new Request('http://localhost:3000/api/me/profile', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe('GET /api/me/profile', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(extractBearerToken).mockImplementation(
      (header) =>
        /^Bearer +([^\s,]+)$/i.exec(header?.trim() ?? '')?.[1] ?? null,
    );

    vi.mocked(createAuthenticatedSupabaseClient).mockReturnValue(
      {} as ReturnType<typeof createAuthenticatedSupabaseClient>,
    );

    vi.mocked(verifyBearer).mockResolvedValue({
      userId,
      error: null,
    });
  });

  it('rejects requests without a token', async () => {
    const response = await GET(createRequest());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Se requiere un token Bearer válido.',
      },
    });

    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('rejects invalid sessions', async () => {
    vi.mocked(verifyBearer).mockResolvedValue({
      userId: null,
      error: null,
    });

    const response = await GET(createRequest('invalid-token'));

    expect(response.status).toBe(401);
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('returns the authenticated user profile', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(exampleProfile);

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(exampleProfile);
    expect(getMyProfile).toHaveBeenCalledWith(expect.anything(), userId);
  });

  it('rejects unavailable or inactive profiles', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(null);

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('FORBIDDEN');
  });

  it('handles database errors', async () => {
    vi.mocked(getMyProfile).mockRejectedValue(new Error('Database error'));

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe('INTERNAL_ERROR');
  });

  it.each([true, false])(
    'preserves the HU-10 response for typed profile failures (authentication=%s)',
    async (authenticationFailed) => {
      const { ProfileQueryError } = await vi.importActual<
        typeof import('../../src/server/profile-query')
      >('../../src/server/profile-query');
      vi.mocked(getMyProfile).mockRejectedValue(
        new ProfileQueryError(authenticationFailed),
      );
      const response = await GET(createRequest('valid-token'));
      expect(response.status).toBe(authenticationFailed ? 401 : 500);
      expect((await response.json()).error.code).toBe(
        authenticationFailed ? 'UNAUTHENTICATED' : 'INTERNAL_ERROR',
      );
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    },
  );

  it('prevents caching of profile information', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(exampleProfile);

    const response = await GET(createRequest('valid-token'));

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  // HU-10/T3: Comprueba los errores de autenticación y configuración.

  it('rejects malformed authorization headers', async () => {
    const request = new Request('http://localhost:3000/api/me/profile', {
      headers: {
        Authorization: 'Invalid token',
      },
    });

    const response = await GET(request);

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe('UNAUTHENTICATED');
    expect(verifyBearer).not.toHaveBeenCalled();
  });

  it('handles authentication service errors', async () => {
    vi.mocked(verifyBearer).mockResolvedValue({
      userId: null,
      error: {
        status: 503,
      } as unknown as NonNullable<
        Awaited<ReturnType<typeof verifyBearer>>['error']
      >,
    });

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('handles authentication connection errors', async () => {
    vi.mocked(verifyBearer).mockResolvedValue({
      userId: null,
      error: {
        status: 0,
      } as unknown as NonNullable<
        Awaited<ReturnType<typeof verifyBearer>>['error']
      >,
    });

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('handles missing Supabase configuration', async () => {
    vi.mocked(createAuthenticatedSupabaseClient).mockImplementation(() => {
      throw new SupabaseConfigurationError('Supabase configuration missing');
    });

    const response = await GET(createRequest('valid-token'));

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(verifyBearer).not.toHaveBeenCalled();
  });
});
