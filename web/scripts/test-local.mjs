import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  realpathSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = fileURLToPath(new URL('../../', import.meta.url));
const project = mkdtempSync(
  path.join(realpathSync(tmpdir()), 'darkshield-quality-'),
);
const projectId = 'quality-' + randomUUID().slice(0, 12);
const cli = path.join(root, 'node_modules/supabase/dist/supabase.js');
function run(args, quiet = false) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    windowsHide: true,
    stdio: quiet ? 'ignore' : 'inherit',
    env: {
      ...process.env,
      SUPABASE_TEST_WORKDIR: project,
      DARKSHIELD_TEST_PORT: '3870',
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      'No se pudo completar ' +
        path.basename(args[0]) +
        ' ' +
        args.slice(1, 3).join(' '),
    );
}
const db = (args, quiet = false) =>
  run([cli, ...args, '--workdir', project], quiet);
let started = false;
try {
  const dir = path.join(project, 'supabase');
  for (const name of ['tests', 'migrations', 'templates'])
    cpSync(path.join(root, 'supabase', name), path.join(dir, name), {
      recursive: true,
    });
  // El proyecto de pruebas tiene identidad y puertos propios; el CLI comprueba su disponibilidad.
  const config = readFileSync(path.join(root, 'supabase/config.toml'), 'utf8')
    .replace(/^project_id = ".*"$/m, 'project_id = "' + projectId + '"')
    .replace(/\b5432(\d)\b/g, '1873$1')
    .replaceAll('localhost:3000', 'localhost:3870');
  if (
    !config.includes('project_id = "' + projectId + '"') ||
    !config.includes('port = 18731')
  ) {
    throw new Error(
      'No se pudo identificar la configuración del proyecto temporal.',
    );
  }
  writeFileSync(path.join(dir, 'config.toml'), config);
  started = true;
  db(['start', '--exclude', 'studio,postgres-meta'], true);
  const integrationOnly = process.argv.includes('--integration-only');
  if (!integrationOnly) db(['test', 'db']);
  const runner = path.join(root, 'web/scripts/run-local-suite.mjs');
  run([runner]);
  if (!integrationOnly) run([runner, '--browser']);
} finally {
  try {
    if (started) db(['stop', '--no-backup']);
  } finally {
    if (
      path.dirname(realpathSync(project)) !== realpathSync(tmpdir()) ||
      !path.basename(project).startsWith('darkshield-quality-')
    )
      throw new Error('Directorio temporal inesperado.');
    rmSync(project, { recursive: true, force: true });
  }
}
