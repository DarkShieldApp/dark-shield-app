import { defineConfig } from '@playwright/test';

const port = Number(process.env.DARKSHIELD_TEST_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Puerto local no válido.');
const api = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'about:blank');
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(api.hostname) ||
  !process.env.SUPABASE_TEST_WORKDIR
)
  throw new Error('Ejecuta npm run test:local desde la raíz.');
export default defineConfig({
  testDir: './tests/browser',
  outputDir: '../tmp/playwright-results',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:' + port,
    locale: 'es-ES',
    trace: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
      },
    },
    {
      name: 'firefox',
      grep: /consulta pública/,
      use: { browserName: 'firefox' },
    },
  ],
  webServer: {
    command:
      'node ../node_modules/next/dist/bin/next build && node ../node_modules/next/dist/bin/next start -H 127.0.0.1 -p ' +
      port,
    url: 'http://localhost:' + port + '/reports',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
