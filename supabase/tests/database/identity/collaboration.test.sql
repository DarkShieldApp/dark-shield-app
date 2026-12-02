begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id) values ('30000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select trust_level from public.profiles where id=auth.uid()),20::smallint,'La confianza inicial es 20');
select is((select minimum_trust_level from private.assessment_policy),15,'El umbral de desarrollo es 15');

create function pg_temp.create_report() returns jsonb language sql as $$
  select public.create_verified_report(auth.uid(),'Precio final','Se añade una comisión al precio.',
    'Abrir el resumen del pago.','hidden_costs','https://shop.example/pago','shop.example','shop.example')
$$;
select lives_ok('select pg_temp.create_report()', 'Un colaborador crea reportes');
update public.profiles set role_code='developer' where id=auth.uid();
select lives_ok('select pg_temp.create_report()', 'Un desarrollador crea reportes');
update public.profiles set role_code='admin' where id=auth.uid();
select lives_ok('select pg_temp.create_report()', 'Un administrador crea reportes');
select is((select count(*) from public.reports where author_id=auth.uid()),3::bigint,'Los tres recibos corresponden al actor');
delete from public.role_permissions where role_code='admin' and permission_code='reports.create';
select throws_ok('select pg_temp.create_report()', '42501', null, 'Revocar al administrador impide el alta');
update public.profiles set is_active=false where id=auth.uid();
select is(public.my_permissions(),null::jsonb,'Perfil inactivo sin capacidades');
update public.profiles set is_active=true,role_code='collaborator',trust_level=14 where id=auth.uid();
select ok(not ((public.my_permissions()->'permissions') ? 'assessments.submit'),'14 no alcanza el umbral');
update public.profiles set trust_level=15 where id=auth.uid();
select ok((public.my_permissions()->'permissions') ? 'assessments.submit','15 alcanza el umbral inclusivo');
delete from private.assessment_policy;
select ok(not ((public.my_permissions()->'permissions') ? 'assessments.submit'),'La política ausente cierra la valoración');
select ok(not has_function_privilege(r, f, 'execute'), r || ' sin permiso para ' || f)
from unnest(array['anon','authenticated']) r cross join unnest(array[
 'public.create_verified_report(uuid,text,text,text,text,text,text,text)',
 'public.confirm_verified_evidence(uuid,uuid,uuid,text,text,text,integer,text)',
 'public.lookup_active_username(text)']) f;
select * from finish();
rollback;
