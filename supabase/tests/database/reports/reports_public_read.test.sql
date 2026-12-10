-- HU-05/T4 y HU-06, decisión 2 de la PR 13. Lectura pública de reportes.
-- El visitante consulta las columnas públicas, incluida la clave de página.
-- La dirección original puede contener parámetros privados.
-- Las pruebas comprueban los grants efectivos de cada rol.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

select policies_are('public', 'reports', array['reports_select_public'],
  'Only the public read policy exists');
select policy_cmd_is('public', 'reports', 'reports_select_public', 'select',
  'The policy covers SELECT');
select policy_roles_are('public', 'reports', 'reports_select_public',
  array['hu23_report_reader'], 'The policy applies only to restricted server reader');

select ok(not has_table_privilege('authenticated', 'public.reports', 'SELECT'),
  'authenticated can read every column');
select ok(not has_table_privilege('anon', 'public.reports', 'SELECT'),
  'anon has no table-wide SELECT');
select ok(not has_column_privilege('anon', 'public.reports', c, 'SELECT'),
  'HU23 anon cannot read directly ' || c)
from unnest(array[
  'id', 'title', 'description', 'pattern_type',
  'page_key', 'target_host', 'registrable_domain', 'created_at'
]) c;
select ok(not has_column_privilege('anon', 'public.reports', 'author_id', 'SELECT'),
  'anon cannot read author_id');
select ok(not has_any_column_privilege('service_role', 'public.reports', 'SELECT'),
  'service_role keeps no access');

insert into auth.users (id) values ('a7777777-7777-4777-8777-777777777777');
insert into public.reports (
  id, author_id, title, description, steps_to_reproduce, pattern_type,
  page_key, target_host, registrable_domain
) values (
  'c7777777-7777-4777-8777-777777777777', 'a7777777-7777-4777-8777-777777777777',
  'Public report', 'Descripción de ejemplo.', 'Reproducir el caso de prueba.', 'other',
  'https://example.com/pricing', 'example.com', 'example.com'
);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$select title,page_key from public.reports$$,'42501',null,'HU23 anon cannot bypass public API');
select throws_ok($$select * from public.abuse_readable_reports$$,'42501',null,'HU23 anon cannot query server view');
reset role;
set local role service_role;
select results_eq($$select title,page_key from public.abuse_readable_reports where registrable_domain='example.com'$$,$$values ('Public report'::text,'https://example.com/pricing'::text)$$,'HU23 server reads public projection');
reset role;
set local role anon;
select throws_ok($$select author_id from public.reports$$,
  '42501', null, 'anon cannot read the author');
select throws_ok($$select target_url from public.reports$$,
  '42703', null, 'anon cannot read the stored URL with its query string');
select throws_ok($$insert into public.reports default values$$,
  '42501', null, 'anon cannot create reports');
select throws_ok($$update public.reports set title = 'x'$$,
  '42501', null, 'anon cannot update reports');
select throws_ok($$delete from public.reports$$,
  '42501', null, 'anon cannot delete reports');

reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a7777777-7777-4777-8777-777777777777","role":"authenticated"}', true);

select results_eq($$select * from public.my_report_ids(array['c7777777-7777-4777-8777-777777777777'::uuid])$$,
  $$values ('c7777777-7777-4777-8777-777777777777'::uuid)$$, 'El autor reconoce su propio reporte');
select ok(not has_function_privilege('anon','public.my_report_ids(uuid[])','EXECUTE'), 'El visitante carece de acceso a la autoría');
select set_config('request.jwt.claims','{"sub":"a8888888-8888-4888-8888-888888888888","role":"authenticated"}',true);
select is_empty($$select * from public.my_report_ids(array['c7777777-7777-4777-8777-777777777777'::uuid])$$,'Otro sujeto no reconoce el reporte como propio');
select throws_ok($$select author_id from public.reports$$, '42501', null, 'La cuenta autenticada solo lee la proyección pública');
select throws_ok($$insert into public.reports default values$$,
  '42501', null, 'authenticated cannot create reports yet (HU-05)');
select throws_ok($$update public.reports set title = 'x'$$,
  '42501', null, 'authenticated cannot update reports');
select throws_ok($$delete from public.reports$$,
  '42501', null, 'authenticated cannot delete reports');

reset role;

select * from finish();
rollback;
