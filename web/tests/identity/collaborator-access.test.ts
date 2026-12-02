import { expect, it } from 'vitest';
import { hasPermission } from '../../src/lib/auth/permissions';

it.each(['collaborator', 'developer', 'admin'])(
  'comprueba el permiso efectivo de %s',
  (roleCode) => {
    expect(
      hasPermission(
        { roleCode, permissions: ['reports.create'] },
        'reports.create',
      ),
    ).toBe(true);
    expect(hasPermission({ roleCode, permissions: [] }, 'reports.create')).toBe(
      false,
    );
  },
);
it.each([null, {}, false, { permissions: null }])(
  'rechaza respuestas incompletas',
  (value) => {
    expect(hasPermission(value, 'reports.create')).toBe(false);
  },
);
