-- Cada envío añade una valoración al historial.
create table public.report_assessments (
  id uuid constraint report_assessments_pkey primary key
    default gen_random_uuid(),
  report_id uuid not null,
  assessor_id uuid not null,
  action text not null,
  created_at timestamptz not null default now(),

  constraint report_assessments_report_fkey foreign key (report_id)
    references public.reports (id) on update restrict on delete restrict,
  constraint report_assessments_assessor_fkey foreign key (assessor_id)
    references public.profiles (id) on update restrict on delete restrict,
  constraint report_assessments_action_check
    check (action in ('validate', 'invalidate'))
);

create index report_assessments_report_id_idx
  on public.report_assessments (report_id);
create index report_assessments_assessor_id_idx
  on public.report_assessments (assessor_id);

-- El historial individual queda cerrado a la Data API.
alter table public.report_assessments enable row level security;
revoke all on table public.report_assessments
  from public, anon, authenticated, service_role;
-- Este índice sirve para ordenar la última valoración por fecha e identificador.
create index report_assessments_latest_idx
  on public.report_assessments (report_id, assessor_id, created_at desc, id desc);

create schema assessment_internal;
revoke all on schema assessment_internal from public, anon, authenticated, service_role;
grant usage on schema assessment_internal to authenticated;

create function assessment_internal.policy() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  return (select jsonb_build_object('minimumTrustLevel', minimum_trust_level, 'revision', revision)
    from private.assessment_policy where singleton);
end;
$$;

create function assessment_internal.submit(
  target_report_id uuid, requested_action text, expected_policy_revision uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  policy private.assessment_policy%rowtype;
  actor public.profiles%rowtype;
  report_author uuid;
  recorded_at timestamptz;
  saved public.report_assessments%rowtype;
begin
  if actor_id is null then raise insufficient_privilege; end if;
  if target_report_id is null or requested_action is null
     or requested_action not in ('validate', 'invalidate') or expected_policy_revision is null then
    raise invalid_parameter_value;
  end if;
  -- Cada consulta posterior a una espera debe ver las transacciones ya confirmadas.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode = '40001', message = 'Read committed required';
  end if;

  -- Orden de bloqueo compartido: política, perfil, asignación y reporte.
  select * into policy from private.assessment_policy where singleton for share;
  if not found or policy.minimum_trust_level is null then
    raise exception using errcode = 'PT503', message = 'Assessment policy unavailable';
  end if;
  -- La revisión detecta cambios de política entre la comprobación y la escritura.
  if policy.revision <> expected_policy_revision then
    raise exception using errcode = 'PT409', message = 'Assessment policy changed';
  end if;

  -- El bloqueo del perfil serializa sus envíos y estabiliza su confianza y su rol.
  select * into actor from public.profiles where id = actor_id for update;
  if not found or not actor.is_active then raise insufficient_privilege; end if;
  if actor.trust_level < policy.minimum_trust_level then raise insufficient_privilege; end if;
  -- La asignación permanece vigente hasta confirmar la transacción.
  perform 1 from public.role_permissions
    where role_code = actor.role_code and permission_code = 'assessments.submit' for share;
  if not found then raise insufficient_privilege; end if;

  select author_id into report_author from public.reports where id = target_report_id for share;
  if not found then
    raise exception using errcode = 'PT404', message = 'Report not found';
  end if;
  if report_author = actor_id then
    raise exception using errcode = 'PT403', message = 'Own report assessment forbidden';
  end if;
  -- D6: un futuro estado de visibilidad requerirá una condición explícita aquí.
  -- La fecha de inicio de la transacción no ordena envíos que esperan por el mismo perfil.
  select greatest(clock_timestamp(), max(created_at) + interval '1 microsecond')
    into recorded_at from public.report_assessments
    where report_id = target_report_id and assessor_id = actor_id;
  if not isfinite(recorded_at) then
    raise exception using errcode = 'PT503', message = 'Assessment history requires maintenance';
  end if;
  insert into public.report_assessments (report_id, assessor_id, action, created_at)
    values (target_report_id, actor_id, requested_action, recorded_at) returning * into saved;
  return jsonb_build_object('id', saved.id, 'reportId', saved.report_id,
    'action', saved.action, 'createdAt', saved.created_at);
end;
$$;

revoke all on all functions in schema assessment_internal from public, anon, authenticated, service_role;
grant execute on function assessment_internal.policy(), assessment_internal.submit(uuid, text, uuid)
  to authenticated;

create function public.assessment_policy() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select assessment_internal.policy()
$$;
create function public.submit_report_assessment(
  target_report_id uuid, requested_action text, expected_policy_revision uuid
) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select assessment_internal.submit(target_report_id, requested_action, expected_policy_revision)
$$;
revoke all on function public.assessment_policy(), public.submit_report_assessment(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.assessment_policy(), public.submit_report_assessment(uuid, text, uuid)
  to authenticated;
-- El historial admite envíos mediante la RPC.
