import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadProfileData } from '../../src/app/profile/profile-data';

// HU-10/T3: Comprueba la carga del perfil y los permisos.

const accessToken = 'example-test-token';

const exampleProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'Usuario de prueba',
  trustLevel: 65,
  isActive: true,
  roleCode: 'collaborator',
  createdAt: '2026-11-19T10:00:00Z',
  updatedAt: '2026-11-19T10:00:00Z',
};

const examplePermissions = {
  roleCode: 'collaborator',
  permissions: ['reports.create', 'evidences.add'],
};

function mockFetch(profileResponse: Response, permissionsResponse: Response) {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(profileResponse)
    .mockResolvedValueOnce(permissionsResponse);

  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

describe('loadProfileData', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the profile and effective permissions', async () => {
    mockFetch(Response.json(exampleProfile), Response.json(examplePermissions));

    const result = await loadProfileData(accessToken);

    expect(result).toEqual({
      profile: exampleProfile,
      authorization: examplePermissions,
    });
  });

  it('sends the authenticated token to both endpoints', async () => {
    const fetchMock = mockFetch(
      Response.json(exampleProfile),
      Response.json(examplePermissions),
    );

    await loadProfileData(accessToken);

    expect(fetchMock).toHaveBeenCalledWith('/api/me/profile', {
      headers: {
        Authorization: 'Bearer example-test-token',
      },
      cache: 'no-store',
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/me/permissions', {
      headers: {
        Authorization: 'Bearer example-test-token',
      },
      cache: 'no-store',
    });
  });

  it('rejects requests without an access token', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(loadProfileData('')).rejects.toThrow(
      'Se requiere una sesión válida.',
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...exampleProfile, trustLevel: 101 }, examplePermissions],
    [exampleProfile, { roleCode: 'invalid', permissions: [] }],
    [exampleProfile, { roleCode: 'collaborator', permissions: ['unknown'] }],
    [exampleProfile, { ...examplePermissions, roleCode: 'admin' }],
  ])(
    'rechaza un contrato de perfil o permisos incoherente',
    async (profile, authorizations) => {
      mockFetch(Response.json(profile), Response.json(authorizations));
      await expect(loadProfileData(accessToken)).rejects.toThrow(
        'No se pudo cargar',
      );
    },
  );
  it('handles profile API errors', async () => {
    mockFetch(
      Response.json({ error: 'Unauthorized' }, { status: 401 }),
      Response.json(examplePermissions),
    );

    await expect(loadProfileData(accessToken)).rejects.toThrow(
      'No se pudo cargar la información del perfil.',
    );
  });

  it('handles permissions API errors', async () => {
    mockFetch(
      Response.json(exampleProfile),
      Response.json({ error: 'Forbidden' }, { status: 403 }),
    );

    await expect(loadProfileData(accessToken)).rejects.toThrow(
      'No se pudo cargar la información del perfil.',
    );
  });
});
