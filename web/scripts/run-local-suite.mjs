import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const root = path.resolve(workspace, '..');

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(result.stderr ?? '');
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

// Las claves de la instancia local se pasan en memoria al proceso de prueba.
const cli = path.join(root, 'node_modules/supabase/dist/supabase.js');
const projectDir = process.env.SUPABASE_TEST_WORKDIR;
if (!projectDir) throw new Error('Ejecuta npm run test:local desde la raíz.');
const status = run(process.execPath, [
  cli,
  'status',
  '--workdir',
  projectDir,
  '--output',
  'env',
]);
const values = Object.fromEntries(
  status
    .split(/\r?\n/)
    .map((line) => line.match(/^(?:export\s+)?([A-Z_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, key, value]) => [key, value.replace(/^['"]|['"]$/g, '')]),
);
const apiUrl = values.API_URL ?? values.SUPABASE_URL;
const publishableKey = values.PUBLISHABLE_KEY;
const serviceRoleKey = values.SERVICE_ROLE_KEY ?? values.SECRET_KEY;
if (
  !apiUrl ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(apiUrl).hostname) ||
  !publishableKey ||
  !serviceRoleKey ||
  !values.SECRET_KEY
) {
  throw new Error(
    'Supabase local no proporcionó URL y claves para la prueba E2E.',
  );
}

const browser = process.argv.includes('--browser');
if (
  browser &&
  (!values.MAILPIT_URL ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(
      new URL(values.MAILPIT_URL).hostname,
    ))
) {
  throw new Error('Las pruebas de correo requieren Mailpit local.');
}
run(
  process.execPath,
  browser
    ? [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test']
    : [
        path.join(root, 'node_modules', 'vitest', 'vitest.mjs'),
        'run',
        '--config',
        path.join(workspace, 'vitest.assessments-e2e.config.ts'),
      ],
  {
    cwd: workspace,
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: apiUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
      SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
      SUPABASE_SECRET_KEY: values.SECRET_KEY,
      SUPABASE_TEST_WORKDIR: projectDir,
      MAILPIT_URL: values.MAILPIT_URL ?? '',
      NEXT_TELEMETRY_DISABLED: '1',
    },
    stdio: 'inherit',
  },
);
