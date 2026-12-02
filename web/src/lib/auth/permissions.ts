import type { RoleCode } from '../../server/profiles';

export const permissions = [
  'reports.create',
  'evidences.add',
  'assessments.submit',
  'users.read',
  'users.change_role',
  'roles.manage_permissions',
] as const;
export type PermissionCode = (typeof permissions)[number];
export type EffectivePermissions = {
  roleCode: RoleCode;
  permissions: PermissionCode[];
};
export function validRole(role: unknown): role is RoleCode {
  return role === 'collaborator' || role === 'developer' || role === 'admin';
}

export function hasPermission(value: unknown, permission: string): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'permissions' in value &&
    Array.isArray(value.permissions) &&
    value.permissions.includes(permission)
  );
}
