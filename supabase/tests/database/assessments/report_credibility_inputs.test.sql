-- HU-09/T2. El servidor obtiene sumas y recuentos por reporte.
-- La función interna accede al historial de valoraciones según D5.
-- La vista filtra los identificadores según los permisos de lectura de anon.
-- Los datos preparados se revierten al finalizar.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- Esquema privado, contexto de ejecución y columnas del resultado.
select has_schema('credibility_internal', 'Internal credibility schema exists');
select has_function('credibility_internal', 'report_inputs', array['uuid[]'],
  'Internal aggregate function exists');
select has_function('public', 'report_credibility_inputs', array['uuid[]'],
  'Public wrapper exists');

select is(
  pg_get_function_result(f::regprocedure),
  'TABLE(report_id uuid, report_created_at timestamp with time zone, '
    || 'visible_evidences integer, latest_evidence_at timestamp with time zone, '
    || 'validations integer, validation_trust_sum integer, invalidations integer, '
    || 'invalidation_trust_sum integer, latest_assessment_at timestamp with time zone)',
  f || ' returns exactly the aggregate columns of the design'
)
from unnest(array[
  'credibility_internal.report_inputs(uuid[])',
  'public.report_credibility_inputs(uuid[])'
]) f;

select ok(
  not exists (
    select 1
    from pg_proc p, unnest(p.proargnames) n
    where p.oid in ('credibility_internal.report_inputs(uuid[])'::regprocedure,
                    'public.report_credibility_inputs(uuid[])'::regprocedure)
      and n in ('assessor_id', 'uploaded_by', 'storage_path', 'trust_level', 'author_id', 'action')
  ),
  'No identity, path or individual trust column is returned'
);

select ok(
  p.prosecdef = (p.oid = 'credibility_internal.report_inputs(uuid[])'::regprocedure)
    and p.provolatile = 's'
    and p.proconfig @> array['search_path=""'],
  p.oid::regprocedure::text || ' execution context (definer only inside, stable, empty search_path)'
)
from pg_proc p
where p.oid in ('credibility_internal.report_inputs(uuid[])'::regprocedure,
                'public.report_credibility_inputs(uuid[])'::regprocedure);

-- La vista aplica las políticas de anon incluso cuando la RPC la invoca con privilegios.
select is((select pg_get_userbyid(relowner)::text from pg_class
  where oid = 'credibility_internal.readable_reports'::regclass), 'hu23_report_reader',
  'HU23 la lectura de identificadores depende del lector restringido');
select ok(not has_schema_privilege('anon', 'credibility_internal', 'create'),
  'El rol visitante no puede crear objetos en el esquema de credibilidad');

-- Privilegios de ejecución.
select ok(not has_schema_privilege(r, 'credibility_internal', 'usage'),
  r || ' carece de acceso al esquema interno')
from unnest(array['anon', 'authenticated']) r;
select ok(has_schema_privilege('service_role', 'credibility_internal', 'usage'),
  'El servidor puede resolver el esquema interno');
select ok(not has_schema_privilege(r, 'credibility_internal', 'create'),
  r || ' cannot replace internal functions')
from unnest(array['anon', 'authenticated', 'service_role']) r;
select is((select count(*) from pg_namespace n,
  lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
  where n.nspname = 'credibility_internal' and a.grantee = 0), 0::bigint,
  'PUBLIC has no privileges on the internal schema');

select ok(not has_function_privilege(r, f, 'execute'), r || ' carece de ejecución sobre ' || f)
from unnest(array['anon', 'authenticated']) r
cross join unnest(array[
  'credibility_internal.report_inputs(uuid[])',
  'public.report_credibility_inputs(uuid[])'
]) f;
select ok(has_function_privilege('service_role', f, 'execute'),
  'El servidor puede ejecutar ' || f)
from unnest(array[
  'credibility_internal.report_inputs(uuid[])',
  'public.report_credibility_inputs(uuid[])'
]) f;
select is((select count(*) from pg_proc p,
  lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = f::regprocedure and a.grantee = 0), 0::bigint,
  'PUBLIC cannot execute ' || f)
from unnest(array[
  'credibility_internal.report_inputs(uuid[])',
  'public.report_credibility_inputs(uuid[])'
]) f;

-- La tabla de valoraciones está cerrada a los roles de la API.
select ok(not has_table_privilege(r, 'public.report_assessments', 'SELECT'),
  r || ' still lacks SELECT on report_assessments')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- El propietario prepara los casos. Auth crea los perfiles activos con confianza inicial 20.
-- Los casos asignan después sus propios valores de confianza.
insert into auth.users (id) values
  ('09b00000-0000-4000-8000-000000000000'),  -- author of every report
  ('09b00000-0000-4000-8000-000000000001'),  -- x, t=100
  ('09b00000-0000-4000-8000-000000000002'),  -- y, t=100
  ('09b00000-0000-4000-8000-000000000003'),  -- z, t=100
  ('09b00000-0000-4000-8000-000000000004'),  -- inactive, t=100
  ('09b00000-0000-4000-8000-000000000005'),  -- t=34
  ('09b00000-0000-4000-8000-000000000006'),  -- t=34
  ('09b00000-0000-4000-8000-000000000007'),  -- t=67
  ('09b00000-0000-4000-8000-000000000008'),  -- t=1
  ('09b00000-0000-4000-8000-000000000009');  -- t=1

update public.profiles set trust_level = 1 where id in ('09b00000-0000-4000-8000-000000000008','09b00000-0000-4000-8000-000000000009');
update public.profiles set trust_level = 100
where id in ('09b00000-0000-4000-8000-000000000000', '09b00000-0000-4000-8000-000000000001',
             '09b00000-0000-4000-8000-000000000002', '09b00000-0000-4000-8000-000000000003',
             '09b00000-0000-4000-8000-000000000004');
update public.profiles set trust_level = 34
where id in ('09b00000-0000-4000-8000-000000000005', '09b00000-0000-4000-8000-000000000006');
update public.profiles set trust_level = 67
where id = '09b00000-0000-4000-8000-000000000007';
update public.profiles set is_active = false
where id = '09b00000-0000-4000-8000-000000000004';

insert into public.reports (
  id, author_id, title, description, steps_to_reproduce, pattern_type,
  page_key, target_host, registrable_domain, created_at
)
select ('09c00000-0000-4000-8000-00000000000' || n)::uuid,
  '09b00000-0000-4000-8000-000000000000',
  case when n = 9 then 'Restricted report' else 'Credibility report ' || n end,
  'Report used only in this transaction.',
  'Reproducir el caso de prueba.', 'other', 'https://example.com/' || n,
  'example.com', 'example.com',
  ('2026-11-0' || n || ' 08:00:00+00')::timestamptz
from generate_series(1, 9) n;

-- El reporte 2 tiene cuatro evidencias del autor, dos de ellas ocultas.
-- El reporte 9 tiene una evidencia visible para la prueba de RLS.
insert into public.report_evidences (
  id, report_id, uploaded_by, storage_path, original_name,
  mime_type, size_bytes, sha256, moderation_status, created_at
)
select v.id::uuid, v.report_id::uuid, '09b00000-0000-4000-8000-000000000000',
  'verified/' || v.report_id || '/' || v.id || '.png',
  'evidence.png', 'image/png', 1, lpad(v.n::text, 64, '0'), v.status, v.created_at::timestamptz
from (values
  (1, '09e00000-0000-4000-8000-000000000001', '09c00000-0000-4000-8000-000000000002', 'visible', '2026-11-02 10:00:00+00'),
  (2, '09e00000-0000-4000-8000-000000000002', '09c00000-0000-4000-8000-000000000002', 'visible', '2026-11-02 11:00:00+00'),
  (3, '09e00000-0000-4000-8000-000000000003', '09c00000-0000-4000-8000-000000000002', 'hidden', '2026-11-02 12:00:00+00'),
  (4, '09e00000-0000-4000-8000-000000000004', '09c00000-0000-4000-8000-000000000002', 'hidden', '2026-11-02 13:00:00+00'),
  (5, '09e00000-0000-4000-8000-000000000005', '09c00000-0000-4000-8000-000000000009', 'visible', '2026-11-09 10:00:00+00')
) v(n, id, report_id, status, created_at);

insert into public.report_assessments (id, report_id, assessor_id, action, created_at) values
  -- Caso 21 (reporte 3). X cambia de validación a invalidación e Y invalida.
  ('09a00000-0000-4000-8000-000000000031', '09c00000-0000-4000-8000-000000000003',
   '09b00000-0000-4000-8000-000000000001', 'validate', '2026-11-03 10:00:00+00'),
  ('09a00000-0000-4000-8000-000000000032', '09c00000-0000-4000-8000-000000000003',
   '09b00000-0000-4000-8000-000000000001', 'invalidate', '2026-11-03 11:00:00+00'),
  ('09a00000-0000-4000-8000-000000000033', '09c00000-0000-4000-8000-000000000003',
   '09b00000-0000-4000-8000-000000000002', 'invalidate', '2026-11-03 09:00:00+00'),
  -- En el reporte 4 hay dos valoraciones de Z con la misma fecha.
  -- Prevalece el ID mayor, el de la invalidación, insertada en primer lugar.
  ('09a00000-0000-4000-8000-000000000042', '09c00000-0000-4000-8000-000000000004',
   '09b00000-0000-4000-8000-000000000003', 'invalidate', '2026-11-04 10:00:00+00'),
  ('09a00000-0000-4000-8000-000000000041', '09c00000-0000-4000-8000-000000000004',
   '09b00000-0000-4000-8000-000000000003', 'validate', '2026-11-04 10:00:00+00'),
  -- Caso 20 (reporte 5). Validan X y el autor, que ha opinado en último lugar.
  ('09a00000-0000-4000-8000-000000000051', '09c00000-0000-4000-8000-000000000005',
   '09b00000-0000-4000-8000-000000000000', 'validate', '2026-11-05 12:00:00+00'),
  ('09a00000-0000-4000-8000-000000000052', '09c00000-0000-4000-8000-000000000005',
   '09b00000-0000-4000-8000-000000000001', 'validate', '2026-11-05 10:00:00+00'),
  -- Caso 22 (reporte 6). X valida y un perfil inactivo valida después.
  ('09a00000-0000-4000-8000-000000000061', '09c00000-0000-4000-8000-000000000006',
   '09b00000-0000-4000-8000-000000000001', 'validate', '2026-11-06 10:00:00+00'),
  ('09a00000-0000-4000-8000-000000000062', '09c00000-0000-4000-8000-000000000006',
   '09b00000-0000-4000-8000-000000000004', 'validate', '2026-11-06 11:00:00+00'),
  -- Caso 18 (reporte 7). Dos validaciones con confianza 34 y una invalidación con confianza 67.
  ('09a00000-0000-4000-8000-000000000071', '09c00000-0000-4000-8000-000000000007',
   '09b00000-0000-4000-8000-000000000005', 'validate', '2026-11-07 10:00:00+00'),
  ('09a00000-0000-4000-8000-000000000072', '09c00000-0000-4000-8000-000000000007',
   '09b00000-0000-4000-8000-000000000006', 'validate', '2026-11-07 11:00:00+00'),
  ('09a00000-0000-4000-8000-000000000073', '09c00000-0000-4000-8000-000000000007',
   '09b00000-0000-4000-8000-000000000007', 'invalidate', '2026-11-07 12:00:00+00'),
  -- Casos 11 y 23 (reporte 8). Dos validaciones con confianza 1.
  ('09a00000-0000-4000-8000-000000000081', '09c00000-0000-4000-8000-000000000008',
   '09b00000-0000-4000-8000-000000000008', 'validate', '2026-11-08 10:00:00+00'),
  ('09a00000-0000-4000-8000-000000000082', '09c00000-0000-4000-8000-000000000008',
   '09b00000-0000-4000-8000-000000000009', 'validate', '2026-11-08 11:00:00+00'),
  -- El reporte 9 está restringido por la política de lectura temporal.
  ('09a00000-0000-4000-8000-000000000091', '09c00000-0000-4000-8000-000000000009',
   '09b00000-0000-4000-8000-000000000001', 'validate', '2026-11-09 11:00:00+00');

create function pg_temp.inputs(report uuid)
returns text language sql stable
as $$
  select row(i.*)::text from public.report_credibility_inputs(array[report]) i
$$;
grant execute on function pg_temp.inputs(uuid) to anon, authenticated;

-- El rol del servidor lee los agregados mediante la función expuesta en PostgREST.
set local role service_role;
select set_config('request.jwt.claims', '{}', true);
select is(current_user::text, 'service_role', 'El lector de agregados utiliza el rol del servidor');

select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000001'),
  row('09c00000-0000-4000-8000-000000000001'::uuid, '2026-11-01 08:00:00+00'::timestamptz,
      0, null::timestamptz, 0, 0, 0, 0, null::timestamptz)::text,
  'Case 1: a report without inputs returns zeros, null dates and its creation date');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000002'),
  row('09c00000-0000-4000-8000-000000000002'::uuid, '2026-11-02 08:00:00+00'::timestamptz,
      2, '2026-11-02 11:00:00+00'::timestamptz, 0, 0, 0, 0, null::timestamptz)::text,
  'Case 5: hidden evidences neither count nor move the latest evidence date');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000003'),
  row('09c00000-0000-4000-8000-000000000003'::uuid, '2026-11-03 08:00:00+00'::timestamptz,
      0, null::timestamptz, 0, 0, 2, 200, '2026-11-03 11:00:00+00'::timestamptz)::text,
  'Case 21: only the latest assessment of each assessor counts (D1)');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000004'),
  row('09c00000-0000-4000-8000-000000000004'::uuid, '2026-11-04 08:00:00+00'::timestamptz,
      0, null::timestamptz, 0, 0, 1, 100, '2026-11-04 10:00:00+00'::timestamptz)::text,
  'D1 tie-break: with equal created_at the greater id is the latest');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000005'),
  row('09c00000-0000-4000-8000-000000000005'::uuid, '2026-11-05 08:00:00+00'::timestamptz,
      0, null::timestamptz, 1, 100, 0, 0, '2026-11-05 10:00:00+00'::timestamptz)::text,
  'Case 20: the author''s assessment is ignored and does not move the date (D3)');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000006'),
  row('09c00000-0000-4000-8000-000000000006'::uuid, '2026-11-06 08:00:00+00'::timestamptz,
      0, null::timestamptz, 1, 100, 0, 0, '2026-11-06 10:00:00+00'::timestamptz)::text,
  'Case 22: assessments of inactive profiles are excluded (D4)');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000007'),
  row('09c00000-0000-4000-8000-000000000007'::uuid, '2026-11-07 08:00:00+00'::timestamptz,
      0, null::timestamptz, 2, 68, 1, 67, '2026-11-07 12:00:00+00'::timestamptz)::text,
  'Case 18: counts and trust sums per action');
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000008'),
  row('09c00000-0000-4000-8000-000000000008'::uuid, '2026-11-08 08:00:00+00'::timestamptz,
      0, null::timestamptz, 2, 2, 0, 0, '2026-11-08 11:00:00+00'::timestamptz)::text,
  'Case 11: two validations of minimum trust');

select is(
  (select count(*) from public.report_credibility_inputs(array[
    '09c00000-0000-4000-8000-000000000001', '09c00000-0000-4000-8000-000000000001',
    '09c00000-0000-4000-8000-000000000002', '09c00000-0000-4000-8000-0000000000ff'
  ]::uuid[])),
  2::bigint,
  'One row per existing report: duplicates and unknown ids add no rows'
);
select is(
  (select count(*) from public.report_credibility_inputs(array[]::uuid[])),
  0::bigint,
  'An empty list returns no rows'
);

-- Ambas funciones rechazan lotes nulos o de más de 100 identificadores.
select lives_ok(
  $$select * from public.report_credibility_inputs(
      array_fill('09c00000-0000-4000-8000-000000000001'::uuid, array[100]))$$,
  '100 ids are accepted'
);
select throws_ok(
  $$select * from public.report_credibility_inputs(
      array_fill('09c00000-0000-4000-8000-000000000001'::uuid, array[101]))$$,
  '22023', null, '101 ids are rejected by the wrapper'
);
select throws_ok(
  $$select * from public.report_credibility_inputs(null)$$,
  '22023', null, 'A null list is rejected by the wrapper'
);
select throws_ok(
  $$select * from credibility_internal.report_inputs(
      array_fill('09c00000-0000-4000-8000-000000000001'::uuid, array[101]))$$,
  '22023', null, '101 ids are rejected by the internal function'
);
select throws_ok(
  $$select * from credibility_internal.report_inputs(null)$$,
  '22023', null, 'A null list is rejected by the internal function'
);

reset role;
set local role anon;
select throws_ok($$select * from public.report_assessments$$, '42501', null, 'Las valoraciones individuales son privadas');
select throws_ok($$select * from public.report_credibility_inputs(array[]::uuid[])$$, '42501', null, 'La consulta pública carece de acceso a sumas internas');
reset role;
set local role authenticated;
select throws_ok($$select * from public.report_assessments$$, '42501', null, 'La colaboración conserva el historial privado');
select throws_ok($$select * from public.report_credibility_inputs(array[]::uuid[])$$, '42501', null, 'Una cuenta autenticada carece de acceso a las sumas');
reset role;

-- Caso 23. Se usa la confianza vigente, elevada a 100 tras la valoración.
update public.profiles set trust_level = 100
where id in ('09b00000-0000-4000-8000-000000000008', '09b00000-0000-4000-8000-000000000009');
set local role service_role;
select set_config('request.jwt.claims', '{}', true);
select is(pg_temp.inputs('09c00000-0000-4000-8000-000000000008'),
  row('09c00000-0000-4000-8000-000000000008'::uuid, '2026-11-08 08:00:00+00'::timestamptz,
      0, null::timestamptz, 2, 200, 0, 0, '2026-11-08 11:00:00+00'::timestamptz)::text,
  'Case 23: the current trust_level of each assessor is used (D4)');
reset role;

-- Una política temporal oculta el reporte de prueba a los dos roles de cliente
-- durante esta transacción.
do $$
declare
  policy record;
begin
  for policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'reports' and cmd in ('SELECT', 'ALL')
  loop
    execute format('drop policy %I on public.reports', policy.policyname);
  end loop;
end
$$;
create policy test_reports_visible on public.reports
  for select to hu23_report_reader using (title <> 'Restricted report');

set local role service_role;
select set_config('request.jwt.claims', '{}', true);
select results_eq(
  $$select report_id from public.report_credibility_inputs(array[
      '09c00000-0000-4000-8000-000000000008',
      '09c00000-0000-4000-8000-000000000009'
    ]::uuid[]) order by report_id$$,
  $$values ('09c00000-0000-4000-8000-000000000008'::uuid)$$,
  'El cálculo de servidor excluye reportes ocultos por la política de lectura pública'
);
reset role;

select * from finish();
rollback;
