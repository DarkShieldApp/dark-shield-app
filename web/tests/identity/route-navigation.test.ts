import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type ReactNode } from 'react';
import Legacy from '../../src/app/consulta/page';
import EvidencePage from '../../src/app/reports/[reportId]/evidences/new/page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw Error('404');
  },
  redirect: (url: string) => {
    throw Error(url);
  },
}));
vi.mock('../../src/components/PermissionGuard', () => ({
  default: ({
    children,
    returnTo,
  }: {
    children: ReactNode;
    returnTo: string;
  }) => createElement('section', { 'data-next': returnTo }, children),
}));
vi.mock('../../src/app/reports/EvidenceForm', () => ({
  default: ({ returnTo }: { returnTo: string }) =>
    createElement('a', { href: returnTo }, 'Volver'),
}));
const id = '11111111-2222-4333-8444-555555555555';
it.each([
  [{}, '/reports'],
  [
    { target: 'https://example.test/a?token=test' },
    '/reports?scope=page&target=https%3A%2F%2Fexample.test%2Fa',
  ],
  [
    { scope: 'domain', target: 'example.test', reporte: id },
    '/reports/' + id + '/evidences/new?next=',
  ],
])(
  'mantiene los enlaces antiguos en la consulta o el reporte correspondiente',
  async (params, path) => {
    await expect(
      Legacy({
        searchParams: Promise.resolve(params as Record<string, string>),
      }),
    ).rejects.toThrow(path as string);
  },
);
it('indica recurso inexistente para un identificador inválido', async () => {
  await expect(
    EvidencePage({
      params: Promise.resolve({ reportId: 'desconocido' }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toThrow('404');
});
it.each([
  [undefined, '/reports'],
  ['https://otro.example', '/reports'],
  ['/reports?scope=page', '/reports'],
  [
    '/reports?scope=domain&target=example.test',
    '/reports?scope=domain&amp;target=example.test',
  ],
  [
    '/reports?target=https%3A%2F%2Fexample.test%2Fa',
    '/reports?scope=page&amp;target=https%3A%2F%2Fexample.test%2Fa',
  ],
])(
  'mantiene la aportación y valida el retorno a la consulta',
  async (next, href) => {
    const html = renderToStaticMarkup(
      await EvidencePage({
        params: Promise.resolve({ reportId: id }),
        searchParams: Promise.resolve({ next }),
      }),
    );
    expect(html).toContain(id);
    expect(html).toContain('href="' + href + '"');
  },
);
