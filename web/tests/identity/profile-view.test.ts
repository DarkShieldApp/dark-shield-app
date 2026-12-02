import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProfileData } from '../../src/app/profile/profile-data';
import ProfileView from '../../src/app/profile/profile-view';

// HU-10/T3: Comprueba la presentación del perfil y los permisos efectivos.

const exampleData: ProfileData = {
  profile: {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'Usuario de prueba',
    trustLevel: 65,
    isActive: true,
    roleCode: 'collaborator',
    createdAt: '2026-11-19T10:00:00Z',
    updatedAt: '2026-11-19T10:00:00Z',
  },
  authorization: {
    roleCode: 'collaborator',
    permissions: ['reports.create', 'evidences.add'],
  },
};

function renderProfile(data: ProfileData) {
  return renderToStaticMarkup(createElement(ProfileView, { data }));
}

describe('ProfileView', () => {
  it('displays the user name', () => {
    const html = renderProfile(exampleData);

    expect(html).toContain('Usuario de prueba');
  });

  it('displays the trust level', () => {
    const html = renderProfile(exampleData);

    expect(html).toContain('65 / 100');
    expect(html).toContain('aria-valuenow="65"');
  });

  it('displays the user role', () => {
    const html = renderProfile(exampleData);

    expect(html).toContain('Colaborador');
  });

  it('displays only the granted actions', () => {
    const html = renderProfile(exampleData);

    expect(html).toContain('Crear reportes');
    expect(html).toContain('Aportar evidencias');
    expect(html).not.toContain('Gestionar permisos');
  });

  it('handles users without a display name', () => {
    const data: ProfileData = {
      ...exampleData,
      profile: {
        ...exampleData.profile,
        username: null,
      },
    };

    expect(renderProfile(data)).toContain('Sin nombre de usuario');
  });

  it('displays a message when no actions are granted', () => {
    const data: ProfileData = {
      ...exampleData,
      authorization: {
        roleCode: 'collaborator',
        permissions: [],
      },
    };

    expect(renderProfile(data)).toContain(
      'No tienes acciones disponibles actualmente.',
    );
  });
});
