import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { POST } from '../../src/app/api/reports/[reportId]/assessments/route';
import {
  PUT as grant,
  DELETE as revoke,
} from '../../src/app/api/admin/roles/[roleCode]/permissions/[permissionCode]/route';
import { GET as getPermissions } from '../../src/app/api/me/permissions/route';
import { POST as postReport } from '../../src/app/api/reports/route';
import { GET as getProfile } from '../../src/app/api/me/profile/route';
import { authenticateUsername } from '../../src/server/username-auth';
import {
  requestEvidenceUploads,
  confirmEvidence,
  listReportEvidences,
  EVIDENCE_BUCKET,
} from '../../src/server/evidences';
import sharp from 'sharp';
import { getReportsCredibility } from '../../src/server/credibility';

vi.mock('server-only', () => ({}));

let reportId = '';
let assessorId = '';
let weakAssessorId = '';
const suffix = randomUUID();
const password = `T8-${randomUUID()}-Aa9!`;
const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (
  !baseUrl ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseUrl).hostname) ||
  !process.env.SUPABASE_TEST_WORKDIR ||
  !publishableKey ||
  !serviceRoleKey
) {
  throw new Error('Ejecuta esta suite con `npm run test:assessments:e2e`.');
}

const admin = createClient(baseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const publicAuth = createClient(baseUrl, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const tokens = new Map<string, string>();
const createdUsers: string[] = [];
const cleanupObjects: string[] = [];

function queryDatabase(sql: string) {
  const sqlFile = path.join(tmpdir(), `darkshield-hu08-t8-${randomUUID()}.sql`);
  writeFileSync(sqlFile, sql, { encoding: 'utf8', flag: 'wx' });
  try {
    const result = spawnSync(
      process.execPath,
      [
        path.resolve('../node_modules/supabase/dist/supabase.js'),
        'db',
        'query',
        '--local',
        '--workdir',
        process.env.SUPABASE_TEST_WORKDIR!,
        '--file',
        sqlFile,
      ],
      {
        cwd: path.resolve(process.cwd(), '..'),
        encoding: 'utf8',
        windowsHide: true,
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`No se pudo preparar la fixture SQL: ${result.stderr}`);
    }
  } finally {
    rmSync(sqlFile, { force: true });
  }
}

async function createUser(label: string) {
  const email = `hu08-t8-${label}-${suffix}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: label + '_' + suffix.slice(0, 8) },
  });
  if (error || !data.user)
    throw error ?? new Error('Supabase no creó el usuario fixture.');
  createdUsers.push(data.user.id);
  const { data: session, error: signInError } =
    await publicAuth.auth.signInWithPassword({
      email,
      password,
    });
  if (signInError || !session.session) {
    throw (
      signInError ??
      new Error('Supabase no emitió token para el usuario fixture.')
    );
  }
  tokens.set(label, session.session.access_token);
  return data.user.id;
}

function request(report: string, token?: string, action: unknown = 'validate') {
  return POST(
    new Request(`http://localhost/api/reports/${report}/assessments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action }),
    }),
    { params: Promise.resolve({ reportId: report }) },
  );
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  await expect(response.json()).resolves.toMatchObject({ error: { code } });
}

describe('HU-08/T8: proceso real de valoración con Supabase local', () => {
  beforeAll(async () => {
    await createUser('author');
    assessorId = await createUser('assessor');
    weakAssessorId = await createUser('weak');

    queryDatabase(`do $setup$
      begin
      update public.profiles set trust_level = 80 where id = '${assessorId}';
      update public.profiles set trust_level = 14 where id = '${weakAssessorId}';
      end;
    $setup$;`);
    const payload = {
      targetUrl: 'https://example.test/visita?sesion=privada#paso',
      category: 'other',
      title: 'Reporte de integración',
      description: 'Descripción de la prueba de integración.',
      stepsToReproduce: 'Visitar la página.\n\tComparar el precio 😀.',
    };
    const submit = (token?: string, input = payload) =>
      postReport(
        new Request('http://localhost/api/reports', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: 'Bearer ' + token } : {}),
          },
          body: JSON.stringify(input),
        }),
      );
    await expectError(await submit(), 401, 'UNAUTHENTICATED');
    for (const [field, invalid] of [
      ['description', 'texto con \u0000 intermedio'],
      ['stepsToReproduce', 'Paso con \uD800 inválido'],
      ['title', 'Título\u0085partido'],
    ]) {
      await expectError(
        await submit(tokens.get('author'), { ...payload, [field!]: invalid }),
        400,
        'VALIDATION_ERROR',
      );
    }
    const response = await submit(tokens.get('author'));
    expect(response.status).toBe(201);
    const { report } = await response.json();
    reportId = report.id;
    expect(reportId).toBeTruthy();
  }, 60_000);

  afterAll(async () => {
    // La limpieza se limita a las identidades creadas para este caso.
    if (cleanupObjects.length)
      await admin.storage.from(EVIDENCE_BUCKET).remove(cleanupObjects);
    if (createdUsers.length > 0)
      queryDatabase(`do $cleanup$
      begin
        delete from public.report_evidences where report_id = nullif('${reportId}', '')::uuid;
        delete from public.report_assessments where report_id = nullif('${reportId}', '')::uuid;
        delete from public.reports where id = nullif('${reportId}', '')::uuid;
        delete from public.profiles where id in (${createdUsers.map((id) => `'${id}'`).join(',')});
        delete from auth.users where id in (${createdUsers.map((id) => `'${id}'`).join(',')});
      end;
    $cleanup$;`);
  }, 60_000);

  it('accede por el nombre canónico y devuelve el perfil real con confianza inicial 20', async () => {
    const username = 'author_' + suffix.slice(0, 8);
    const session = await authenticateUsername(username, password);
    expect(session).toBeTruthy();
    const response = await getProfile(
      new Request('http://localhost/api/me/profile', {
        headers: { authorization: 'Bearer ' + session?.accessToken },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      username,
      trustLevel: 20,
      roleCode: 'collaborator',
    });
  });
  it('mantiene la proyección pública y persiste descripción y pasos por separado', async () => {
    const visitor = createClient(baseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await visitor
      .from('reports')
      .select('id,description,page_key')
      .eq('id', reportId)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      id: reportId,
      description: 'Descripción de la prueba de integración.',
      page_key: 'https://example.test/visita',
    });
    const { error: restricted } = await visitor
      .from('reports')
      .select('steps_to_reproduce')
      .eq('id', reportId);
    expect(restricted?.code).toBe('42501');
    queryDatabase(
      "do $check$ begin if not exists (select from public.reports where id='" +
        reportId +
        "' and steps_to_reproduce='Visitar la página.\n\tComparar el precio 😀.') then raise exception 'Pasos no persistidos'; end if; end $check$;",
    );
  });
  it('guarda el recibo, refleja la última valoración en credibilidad y protege el flujo', async () => {
    await expectError(await request(reportId), 401, 'UNAUTHENTICATED');
    await expectError(
      await request(reportId, tokens.get('assessor'), 'approve'),
      400,
      'INVALID_INPUT',
    );

    const first = await request(reportId, tokens.get('assessor'), 'validate');
    expect(first.status).toBe(201);
    const firstReceipt = await first.json();
    expect(firstReceipt).toMatchObject({ reportId, action: 'validate' });
    expect(Object.keys(firstReceipt).sort()).toEqual(
      ['action', 'createdAt', 'id', 'reportId'].sort(),
    );

    const client: SupabaseClient = createClient(baseUrl, publishableKey, {
      global: {
        headers: { Authorization: `Bearer ${tokens.get('assessor')}` },
      },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const visitor = createClient(baseUrl, publishableKey, {
      auth: { persistSession: false },
    });
    for (const publicClient of [visitor, client]) {
      const denied = await publicClient.rpc('report_credibility_inputs', {
        report_ids: [reportId],
      });
      expect(denied.error?.code).toBe('42501');
      expect(denied.data).toBeNull();
    }
    const firstCredibility = await getReportsCredibility([reportId]);
    expect(firstCredibility.get(reportId)?.factors).toMatchObject({
      validations: 1,
      invalidations: 0,
      supportWeight: 0.85,
    });

    const second = await request(
      reportId,
      tokens.get('assessor'),
      'invalidate',
    );
    expect(second.status).toBe(201);
    const secondReceipt = await second.json();
    expect(secondReceipt.id).not.toBe(firstReceipt.id);
    const latestCredibility = await getReportsCredibility([reportId]);
    expect(latestCredibility.get(reportId)?.factors).toMatchObject({
      validations: 0,
      invalidations: 1,
      againstWeight: 0.85,
    });

    await expectError(
      await request(reportId, tokens.get('author')),
      403,
      'OWN_REPORT',
    );
    await expectError(
      await request(reportId, tokens.get('weak')),
      403,
      'FORBIDDEN',
    );
    await expectError(
      await request(
        '00000000-0000-4000-8000-000000000001',
        tokens.get('assessor'),
      ),
      404,
      'REPORT_NOT_FOUND',
    );
  });
  it('aplica el límite 14/15 y una revocación administrativa sin renovar la sesión del desarrollador', async () => {
    const developer = await createUser('developer');
    const manager = await createUser('manager');
    queryDatabase(
      "update public.profiles set role_code='admin' where id='" +
        manager +
        "';",
    );
    queryDatabase(
      "update public.profiles set role_code='developer',trust_level=14 where id='" +
        developer +
        "';",
    );
    const assignments = {
      params: Promise.resolve({
        roleCode: 'developer',
        permissionCode: 'assessments.submit',
      }),
    };
    const requestAs = (label: string, method = 'GET') =>
      new Request('http://localhost/api', {
        method,
        headers: { authorization: 'Bearer ' + tokens.get(label) },
      });
    const canAssess = async () => {
      const res = await getPermissions(requestAs('developer'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.roleCode).toBe('developer');
      return data.permissions.includes('assessments.submit');
    };
    expect(await canAssess()).toBe(false);
    await expectError(
      await request(reportId, tokens.get('developer')),
      403,
      'FORBIDDEN',
    );
    queryDatabase(
      "update public.profiles set trust_level=15 where id='" + developer + "';",
    );
    expect(await canAssess()).toBe(true);
    expect((await request(reportId, tokens.get('developer'))).status).toBe(201);
    expect(
      (await revoke(requestAs('developer', 'DELETE'), assignments)).status,
    ).toBe(403);
    try {
      expect(
        (await revoke(requestAs('manager', 'DELETE'), assignments)).status,
      ).toBe(204);
      expect(await canAssess()).toBe(false);
      await expectError(
        await request(reportId, tokens.get('developer'), 'invalidate'),
        403,
        'FORBIDDEN',
      );
    } finally {
      expect(
        (await grant(requestAs('manager', 'PUT'), assignments)).status,
      ).toBe(204);
    }
    expect(await canAssess()).toBe(true);
  });
  it('firma, carga, sanea y confirma una imagen y permite leer la copia autorizada', async () => {
    const accessToken = tokens.get('author')!;
    const bytes = await sharp({
      create: { width: 2, height: 2, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
    const {
      uploads: [upload],
    } = await requestEvidenceUploads({
      reportId: reportId.toUpperCase(),
      accessToken,
      readBody: async () => ({
        files: [
          {
            name: '😀'.repeat(250) + 'e\u0301.png',
            type: 'image/png',
            size: bytes.length,
          },
        ],
      }),
    });
    if (!upload) throw new Error('Falta la subida firmada.');
    expect(upload.path.split('/')[1]).toBe(reportId);
    cleanupObjects.push(upload.path);
    const { error } = await publicAuth.storage
      .from(EVIDENCE_BUCKET)
      .uploadToSignedUrl(upload.path, upload.token, bytes, {
        contentType: 'image/png',
      });
    expect(error).toBeNull();
    const { evidence } = await confirmEvidence({
      reportId: reportId.toUpperCase(),
      accessToken,
      readBody: async () => ({
        uploadId: upload.uploadId.toUpperCase(),
        originalName: '😀'.repeat(250) + 'e\u0301.png',
      }),
    });
    expect(evidence.reportId).toBe(reportId);
    expect(evidence.originalName).toBe('😀'.repeat(250) + 'é.png');
    cleanupObjects.push(`verified/${reportId}/${evidence.id}.png`);
    const list = await listReportEvidences({
      reportId: reportId.toUpperCase(),
      accessToken,
      searchParams: new URLSearchParams(),
    });
    expect(list.items.map((item) => item.id)).toEqual([evidence.id]);
    const [item] = list.items;
    if (!item) throw new Error('Falta la evidencia confirmada.');
    expect((await fetch(item.url)).status).toBe(200);
  });
});
