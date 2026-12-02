import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const mail = new URL(process.env.MAILPIT_URL!);

type Message = { ID: string; To: { Address: string }[] };

function observePage(
  page: Page,
  errors: string[],
  expectedFailure?: { path: string; status: number },
) {
  page.on('pageerror', (error) => errors.push(error.name));
  page.on('response', (response) => {
    const status = response.status();
    const path = new URL(response.url()).pathname;
    if (
      status >= 400 &&
      !(path === expectedFailure?.path && status === expectedFailure.status) &&
      !(
        expectedFailure?.path === '/auth/v1/token' &&
        path === '/auth/v1/verify' &&
        (status === 403 || status === 401)
      )
    ) {
      errors.push(status + ' ' + path);
    }
  });
  page.on('console', (message) => {
    // Los errores HTTP se clasifican arriba y no se vuelven a contar como errores de React.
    if (
      message.type() === 'error' &&
      !message.text().startsWith('Failed to load resource:')
    ) {
      errors.push('Consola: ' + message.type());
    }
  });
}

async function refocus(page: Page) {
  const revalidated = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/me/permissions' &&
      response.status() === 200,
  );
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await revalidated;
}
async function checkView(page: Page, name: string) {
  await expect(page.getByRole('main')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: test.info().outputPath(name + '.png') });
}

async function followEmail(page: Page, email: string, previous?: string) {
  let id = '';
  await expect
    .poll(async () => {
      const result = await fetch(new URL('/api/v1/messages', mail));
      const box: { messages: Message[] } = await result.json();
      id =
        box.messages.find(
          (m) => m.ID !== previous && m.To.some((to) => to.Address === email),
        )?.ID ?? '';
      return Boolean(id);
    })
    .toBe(true);
  const response = await fetch(new URL('/api/v1/message/' + id, mail));
  const { HTML } = (await response.json()) as { HTML: string };
  const link = [...HTML.matchAll(/href="([^"]+)"/g)]
    .map((m) => new URL(m[1]!.replaceAll('&amp;', '&')))
    .find(
      (u) =>
        u.origin === new URL(page.url()).origin &&
        u.pathname === '/login' &&
        u.hash.includes('token_hash='),
    );
  if (!link)
    throw new Error(
      'El correo local carece de un enlace de confirmación válido.',
    );
  try {
    await page.goto(link.href);
  } catch {
    throw new Error('No se pudo abrir la confirmación local.');
  }
  return id;
}
async function register(page: Page, username: string, password: string) {
  const email = username + '@example.test';
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await checkView(page, 'registro-' + username.split('_')[0]);
  await page.getByLabel('Nombre de usuario').fill(username);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.locator('form button').click();
  await expect(page.getByRole('status')).toContainText('confirmar');
  const id = await followEmail(page, email);
  await expect(page.getByRole('link', { name: '@' + username })).toBeVisible();
  return id;
}
test('consulta pública, acceso por teclado y recuperación tras un fallo de lectura', async ({
  page,
}) => {
  const errors: string[] = [];
  observePage(page, errors, { path: '/api/reports', status: 503 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/reports$/);
  for (const width of [320, 390, 820, 1366]) {
    await page.setViewportSize({ width, height: 820 });
    await page.screenshot({
      path: test.info().outputPath('consulta-' + width + '.png'),
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.keyboard.press('Tab');
  await expect(page.getByText('Saltar al contenido')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.getByRole('button', { name: 'Dominio', exact: true }).click();
  await page.locator('#query').fill('vacio.example');
  await page.route('**/api/reports?**', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'SERVICE_UNAVAILABLE' } },
    }),
  );
  await page.getByRole('button', { name: 'Consultar' }).click();
  await expect(
    page.getByText('No se pudo completar la consulta'),
  ).toBeVisible();
  await page.unroute('**/api/reports?**');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Sin reportes para esta búsqueda')).toBeVisible();
  expect(errors).toEqual([]);
});
test('alta, reporte con evidencia, valoración desde otra cuenta y recuperación del perfil', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(75_000);
  const suffix = randomUUID().slice(0, 8),
    author = 'autor_' + suffix,
    reviewer = 'lector_' + suffix;
  const password = 'Prueba-' + randomUUID() + 'x!',
    title = 'Recargo de gestión ' + suffix;
  const errors: string[] = [];
  observePage(page, errors, { path: '/auth/v1/token', status: 400 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/reports?' +
      new URLSearchParams({ scope: 'domain', target: suffix + '.example' }),
  );
  await page.getByRole('link', { name: 'Crear reporte', exact: true }).click();
  await expect(page).toHaveURL(/\/reports\/new\?next=/);
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Iniciar sesión' })
    .click();
  await register(page, author, password);
  await expect(page).toHaveURL(/\/reports\/new\?next=/);
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(page.locator('#report-target-url')).toBeFocused();
  await checkView(page, 'nuevo-reporte');
  await page
    .locator('#report-target-url')
    .fill('https://' + suffix + '.example/carrito?sesion=privada');
  await page.locator('#report-category').selectOption('hidden_costs');
  await page.locator('#report-title').fill(title);
  await page
    .locator('#report-description')
    .fill('Se aplica un recargo al confirmar.');
  await page
    .locator('#report-steps')
    .fill('Abrir el resumen y revisar el precio.');
  await refocus(page);
  await expect(page.locator('#report-title')).toHaveValue(title);
  await page.getByRole('button', { name: 'Enviar reporte' }).click();
  await expect(
    page.getByRole('heading', { name: 'Reporte registrado' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Añadir evidencias' }).click();
  const buffer = await sharp({
    create: { width: 3, height: 3, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'captura.png', mimeType: 'image/png', buffer });
  const preview = page.locator('img[src^="blob:"]');
  await expect(preview).toBeVisible();
  const previewUrl = await preview.getAttribute('src');
  await refocus(page);
  await expect(preview).toHaveAttribute('src', previewUrl!);
  await page.getByRole('button', { name: 'Subir evidencias' }).click();
  await expect(
    page.getByText('Guardada en el reporte', { exact: false }),
  ).toBeVisible();
  await checkView(page, 'evidencia-confirmada');
  await page.getByRole('link', { name: 'Volver a la consulta' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Validar reporte', exact: true }),
  ).toBeDisabled();
  expect(page.url()).not.toContain('privada');
  const search = page.url();
  expect(new URL(search).searchParams.get('scope')).toBe('domain');
  const context = await browser.newContext({ baseURL });
  let first = '';
  try {
    const reader = await context.newPage();
    observePage(reader, errors);
    await reader.goto('/login');
    first = await register(reader, reviewer, password);
    await expect(reader).toHaveURL(/\/profile$/);
    await reader.goto(search);
    await reader
      .getByRole('button', { name: 'Validar reporte', exact: true })
      .click();
    await expect(
      reader.getByText('Validación registrada.', { exact: true }),
    ).toBeVisible();
    await reader.locator('summary').click();
    await expect(
      reader
        .locator('dt')
        .filter({ hasText: /^Validaciones$/ })
        .locator('+ dd'),
    ).toHaveText('1');
  } finally {
    await context.close();
  }
  await page.getByRole('link', { name: '@' + author }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.reload();
  await expect(page.getByText('20 / 100')).toBeVisible();
  await checkView(page, 'perfil');
  await page.goto('/login?resetPassword=1');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'caducado',
  );
  await expect(page.locator('input[name=repeat]')).toHaveCount(0);
  await page.goto('/login?emailConfirmed=1');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'caducado',
  );
  const guest = await browser.newContext({ baseURL });
  try {
    const requester = await guest.newPage();
    await requester.goto('/login');
    await requester
      .getByRole('button', { name: '¿Olvidaste tu contraseña?' })
      .click();
    await requester
      .getByLabel('Correo electrónico')
      .fill(reviewer + '@example.test');
    await requester.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(requester.getByRole('status')).toContainText(
      'Si existe una cuenta',
    );
  } finally {
    await guest.close();
  }
  await followEmail(page, reviewer + '@example.test', first);
  await expect(page.getByRole('link', { name: '@' + reviewer })).toBeVisible();
  await page
    .getByLabel('Nueva contraseña', { exact: true })
    .fill(password + 'Z');
  await page.getByLabel('Confirmar nueva contraseña').fill(password + 'Z');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(
    page.getByText('Contraseña actualizada.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ir a mi perfil' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await followEmail(page, reviewer + '@example.test', first);
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'caducado',
  );
  await expect(page.locator('input[name=repeat]')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'caducado',
  );
  await expect(page.locator('input[name=repeat]')).toHaveCount(0);
  await page.goto('/reports');
  await page.getByRole('link', { name: 'Iniciar sesión' }).click();
  await page
    .getByLabel('Nombre de usuario o correo')
    .fill(reviewer + '@example.test');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'incorrectos',
  );
  await page.getByLabel('Nombre de usuario o correo').fill(reviewer);
  await page.getByLabel('Contraseña', { exact: true }).fill(password + 'Z');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('link', { name: '@' + reviewer }).click();
  await expect(page.getByText('20 / 100')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await page.getByRole('link', { name: 'Iniciar sesión' }).click();
  await page.getByLabel('Nombre de usuario o correo').fill(author);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: '@' + author })).toBeVisible();
  expect(errors).toEqual([]);
});
