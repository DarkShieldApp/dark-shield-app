import {
  validRole,
  permissions,
  type EffectivePermissions,
} from '../../lib/auth/permissions';
import { isUuid } from '../../lib/uuid';
import type { Profile } from '../../server/profiles';

export type ProfileData = {
  profile: Profile;
  authorization: EffectivePermissions;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isProfile(value: unknown): value is Profile {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    (value.username === null || typeof value.username === 'string') &&
    typeof value.trustLevel === 'number' &&
    Number.isInteger(value.trustLevel) &&
    value.trustLevel >= 1 &&
    value.trustLevel <= 100 &&
    value.isActive === true &&
    validRole(value.roleCode) &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string'
  );
}

function isAuthorization(value: unknown): value is EffectivePermissions {
  return (
    isRecord(value) &&
    validRole(value.roleCode) &&
    Array.isArray(value.permissions) &&
    value.permissions.every((entry) =>
      permissions.some((code) => code === entry),
    )
  );
}

export class ProfileAccessDenied extends Error {}

export async function loadProfileData(
  accessToken: string,
): Promise<ProfileData> {
  if (!accessToken.trim()) {
    throw new Error('Se requiere una sesión válida.');
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };

  const [profileResponse, permissionsResponse] = await Promise.all([
    fetch('/api/me/profile', {
      headers,
      cache: 'no-store',
    }),
    fetch('/api/me/permissions', {
      headers,
      cache: 'no-store',
    }),
  ]);

  if (
    [profileResponse, permissionsResponse].some(
      (response) => response.status === 403 || response.status === 401,
    )
  ) {
    throw new ProfileAccessDenied(
      'No se pudo cargar la información del perfil.',
    );
  }
  if (!profileResponse.ok || !permissionsResponse.ok) {
    throw new Error('No se pudo cargar la información del perfil.');
  }

  const profile: unknown = await profileResponse.json();
  const authorization: unknown = await permissionsResponse.json();
  if (
    !isProfile(profile) ||
    !isAuthorization(authorization) ||
    profile.roleCode !== authorization.roleCode
  ) {
    throw new Error('No se pudo cargar la información del perfil.');
  }

  return {
    profile,
    authorization,
  };
}
