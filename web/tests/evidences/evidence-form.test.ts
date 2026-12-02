// @vitest-environment jsdom
import { File as LocalFile } from 'node:buffer';
import { act, createElement as h } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import EvidenceForm from '../../src/app/reports/EvidenceForm';
import { createTestPage } from '../support/dom';
const { reload } = vi.hoisted(() => ({ reload: vi.fn() }));
vi.mock('../../src/components/AuthProvider', () => ({
  useAuth: () => ({
    session: { access_token: 'local' },
    account: { authorization: { permissions: ['evidences.add'] } },
    reloadAccount: reload,
  }),
}));
const page = createTestPage();
const id = '11111111-2222-4333-8444-555555555555';
const fetcher = vi.fn();
const revoke = vi.fn();
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubGlobal('File', LocalFile);
  vi.stubGlobal('fetch', fetcher);
  Object.defineProperties(URL, {
    createObjectURL: { value: () => 'blob:local', configurable: true },
    revokeObjectURL: { value: revoke, configurable: true },
  });
  await page.render(h(EvidenceForm, { reportId: id, returnTo: '/reports' }));
});
async function choose(...files: File[]) {
  const field = page.find<HTMLInputElement>('input[type=file]');
  Object.defineProperty(field, 'files', { value: files, configurable: true });
  await act(async () => {
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function png(name: string, size = 10) {
  const bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  return new File([bytes], name, { type: 'image/png', lastModified: 1 });
}
function ticket() {
  return Response.json(
    { uploads: [{ uploadId: id, signedUrl: 'http://storage.test/local' }] },
    { status: 201 },
  );
}
it('detecta duplicados y rechazos sin enviar los archivos', async () => {
  const file = png('imagen.png');
  await choose(file, new File(['texto'], 'nota.txt'));
  expect(page.content()).toContain('Tipo de archivo no permitido');
  await choose(file);
  expect(page.content()).toContain('no se han repetido');
  await act(async () =>
    page.find('button[aria-label="Quitar imagen.png"]').click(),
  );
  expect(revoke).toHaveBeenCalledWith('blob:local');
  expect(fetcher).not.toHaveBeenCalled();
});
it('mantiene la selección tras una interrupción y confirma al reintentar', async () => {
  await choose(png('captura.png', 1600));
  fetcher.mockRejectedValueOnce(new TypeError());
  await page.click('Subir evidencias');
  expect(page.content()).toContain('No hay conexión');
  fetcher
    .mockResolvedValueOnce(ticket())
    .mockResolvedValueOnce(new Response())
    .mockResolvedValueOnce(
      Response.json(
        {
          evidence: {
            id,
            reportId: id,
            originalName: 'foto.png',
            mimeType: 'image/png',
            sizeBytes: 12,
            moderationStatus: 'visible',
            createdAt: '2026-11-22T13:00:00Z',
          },
        },
        { status: 201 },
      ),
    );
  await page.click('Reintentar');
  expect(page.content()).toContain('Guardada en el reporte');
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe(
    '/api/reports/' + id + '/evidences',
  );
  expect(
    page.find<HTMLButtonElement>('button[class*="primaryButton"]').disabled,
  ).toBe(true);
});
it('actualiza los permisos si se revocan durante la preparación', async () => {
  await choose(png('captura.png', 1024 * 1024));
  fetcher.mockResolvedValue(
    Response.json(
      { error: { code: 'FORBIDDEN_MISSING_PERMISSION' } },
      { status: 403 },
    ),
  );
  await page.click('Subir evidencias');
  expect(reload).toHaveBeenCalledOnce();
  expect(page.content()).toContain('no tiene permiso');
});
it('libera las miniaturas al abandonar el formulario y descarta la respuesta tardía', async () => {
  await choose(png('captura.png'));
  let resolve!: (r: Response) => void;
  fetcher.mockImplementationOnce(
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  await page.click('Subir evidencias');
  const signal = fetcher.mock.calls[0]![1].signal as AbortSignal;
  await page.render(null);
  expect(signal.aborted).toBe(true);
  expect(revoke).toHaveBeenCalled();
  await act(async () =>
    resolve(
      Response.json(
        { error: { code: 'FORBIDDEN_MISSING_PERMISSION' } },
        { status: 403 },
      ),
    ),
  );
  expect(reload).not.toHaveBeenCalled();
});

it('el envío general solo prepara el archivo nuevo después de un rechazo definitivo', async () => {
  await choose(png('primera.png'));
  fetcher.mockResolvedValueOnce(
    Response.json(
      { error: { code: 'FORBIDDEN_MISSING_PERMISSION' } },
      { status: 403 },
    ),
  );
  await page.click('Subir evidencias');
  expect(
    page.find<HTMLButtonElement>('button[class*="primaryButton"]').disabled,
  ).toBe(true);
  await choose(png('segunda.png'));
  fetcher.mockRejectedValueOnce(new TypeError());
  await page.click('Subir evidencias');
  const batch = JSON.parse(fetcher.mock.calls[1]![1].body);
  expect(batch.files.map((file: { name: string }) => file.name)).toEqual([
    'segunda.png',
  ]);
});
it('mantiene la confirmación incierta fuera de ambos reintentos', async () => {
  await choose(png('captura.png'));
  fetcher
    .mockResolvedValueOnce(ticket())
    .mockResolvedValueOnce(new Response())
    .mockRejectedValueOnce(new TypeError());
  await page.click('Subir evidencias');
  expect(
    page.find<HTMLButtonElement>('button[class*="primaryButton"]').disabled,
  ).toBe(true);
  expect(page.content()).not.toContain('Reintentar');
  expect(fetcher).toHaveBeenCalledTimes(3);
});
