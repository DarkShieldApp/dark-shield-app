-- HU-23 / Experimento B. PostgreSQL is the authority; all times use its clock.
create table private.abuse_rules (
  objective text primary key, scope text not null, max_requests integer not null check(max_requests > 0),
  window_seconds integer not null check(window_seconds > 0), block_duration integer not null check(block_duration >= 0)
);
insert into private.abuse_rules values
 ('reports','user',5,3600,0), ('evidences','user',20,3600,0),
 ('assessments','user',30,3600,0), ('public_reports','ip',60,60,0),
 ('login','account_ip_and_ip',5,900,900), ('duplicate','content',1,86400,0),
 ('sanction','user',3,86400,86400);
-- 0 block_duration means the remainder of the current sliding window, not a new threshold.
create table private.abuse_actions (
 id bigint generated always as identity primary key, objective text not null,
 subject text not null, occurred_at timestamptz not null default clock_timestamp()
);
create index abuse_actions_lookup on private.abuse_actions(objective,subject,occurred_at);
create table private.abuse_alerts (
 id bigint generated always as identity primary key, occurred_at timestamptz not null default clock_timestamp(),
 kind text not null, objective text not null, subject text not null, actor uuid, target uuid
);
create index abuse_alerts_actor on private.abuse_alerts(actor,occurred_at);
create table private.abuse_reviews (
 alert_id bigint primary key references private.abuse_alerts(id), reviewed_by uuid not null,
 reviewed_at timestamptz not null default clock_timestamp(), decision text not null check(decision in ('confirmed','dismissed'))
);
create table private.abuse_sanctions (
 id uuid primary key default gen_random_uuid(), subject text not null, actor uuid,
 scope text not null check(scope in ('write','login','rate')), automatic boolean not null,
 created_at timestamptz not null default clock_timestamp(), expires_at timestamptz,
 imposed_by uuid, lifted_at timestamptz, lifted_by uuid,
 check(not automatic or expires_at is not null), check(expires_at is null or expires_at > created_at)
);
create index abuse_sanctions_active on private.abuse_sanctions(scope,subject,expires_at) where lifted_at is null;
create table private.abuse_login_attempts (
 id uuid primary key default gen_random_uuid(), account_key text not null, ip_key text not null,
 occurred_at timestamptz not null default clock_timestamp(), state text not null default 'pending'
 check(state in ('pending','failed','success','cancelled'))
);
create index abuse_login_ip on private.abuse_login_attempts(ip_key,occurred_at);
create index abuse_login_account on private.abuse_login_attempts(account_key,occurred_at);
create table private.abuse_vote_flags (
 assessment_id uuid not null references public.report_assessments(id),
 alert_id bigint not null references private.abuse_alerts(id), primary key(assessment_id,alert_id)
);
-- No direct reads or writes even by the service role; only narrow RPCs.
do $$ declare t text; begin
 foreach t in array array['abuse_rules','abuse_actions','abuse_alerts','abuse_reviews','abuse_sanctions','abuse_login_attempts','abuse_vote_flags'] loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public, anon, authenticated, service_role',t);
 end loop;
end $$;
revoke all on sequence private.abuse_actions_id_seq,private.abuse_alerts_id_seq from public,anon,authenticated,service_role;
create function private.abuse_immutable() returns trigger language plpgsql set search_path='' as $$
begin raise insufficient_privilege using message='Append-only audit'; end $$;
create trigger abuse_alerts_immutable before update or delete or truncate on private.abuse_alerts
 for each statement execute function private.abuse_immutable();
create trigger abuse_reviews_immutable before update or delete or truncate on private.abuse_reviews
 for each statement execute function private.abuse_immutable();
create function private.abuse_lock(k text) returns void language sql set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hu23:'||k,0));
$$;
create function private.abuse_active(s text, sc text) returns timestamptz language sql volatile set search_path='' as $$
 select max(coalesce(expires_at,'infinity'::timestamptz)) from private.abuse_sanctions
 where subject=s and scope=sc and lifted_at is null and (expires_at is null or expires_at > clock_timestamp());
$$;
create function private.abuse_infringe(a uuid, obj text, reason text, target_id uuid default null) returns void
 language plpgsql set search_path='' as $$
declare cfg private.abuse_rules; n integer;
begin
 insert into private.abuse_alerts(kind,objective,subject,actor,target) values(reason,obj,a::text,a,target_id);
 select * into strict cfg from private.abuse_rules where objective='sanction';
 select count(*) into n from private.abuse_alerts where actor=a and kind in ('rate_limit','duplicate')
 and occurred_at > clock_timestamp()-make_interval(secs=>cfg.window_seconds);
 if n>=cfg.max_requests and private.abuse_active(a::text,'write') is null then
  insert into private.abuse_sanctions(subject,actor,scope,automatic,expires_at)
   values(a::text,a,'write',true,clock_timestamp()+make_interval(secs=>cfg.block_duration));
  insert into private.abuse_alerts(kind,objective,subject,actor) values('automatic_sanction','sanction',a::text,a);
 end if;
end $$;
create function private.abuse_rate(obj text, s text, a uuid default null) returns jsonb
 language plpgsql set search_path='' as $$
declare cfg private.abuse_rules; n integer; oldest timestamptz; t timestamptz; until_at timestamptz; cutoff timestamptz; blocked timestamptz; rate_subject text:=obj||':'||s;
begin
 if current_setting('transaction_isolation') <> 'read committed' then raise exception using errcode='40001',message='Read committed required'; end if;
 -- Serialize across objectives for a user, across instances for an IP.
 perform private.abuse_lock(case when a is null then obj||':'||s else 'user:'||a::text end);
 select * into strict cfg from private.abuse_rules where objective=obj;
 t:=clock_timestamp();
 if a is not null and private.abuse_active(s,'write') is not null then
  return jsonb_build_object('abuse','WRITE_SUSPENDED');
 end if;
 select max(lifted_at) into cutoff from private.abuse_sanctions where scope='rate' and subject=rate_subject;
 blocked:=private.abuse_active(rate_subject,'rate');
 select count(*),min(occurred_at) into n,oldest from private.abuse_actions
 where objective=obj and subject=s and occurred_at > greatest(t-make_interval(secs=>cfg.window_seconds),cutoff);
 if n>=cfg.max_requests or blocked is not null then
  if a is null then insert into private.abuse_alerts(kind,objective,subject) values('rate_limit',obj,s);
  else perform private.abuse_infringe(a,obj,'rate_limit'); end if;
  until_at:=coalesce(blocked,case when cfg.block_duration>0 then t+make_interval(secs=>cfg.block_duration) else oldest+make_interval(secs=>cfg.window_seconds) end);
  if blocked is null and until_at>clock_timestamp() then
   insert into private.abuse_sanctions(subject,actor,scope,automatic,created_at,expires_at) values(rate_subject,a,'rate',true,t,until_at);
  end if;
  return jsonb_build_object('abuse','RATE_LIMITED','retryAfter',greatest(1,ceil(extract(epoch from until_at-t))::int));
 end if;
 insert into private.abuse_actions(objective,subject,occurred_at) values(obj,s,t);
 return jsonb_build_object('allowed',true,'count',n+1);
end $$;
create function public.abuse_public_read(ip_key text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if ip_key is null or ip_key !~ '^[0-9a-f]{64}$' then raise invalid_parameter_value; end if;
 return private.abuse_rate('public_reports',ip_key);
end $$;
-- Login reservations close the check/authenticate/update race. Pair + IP avoids global victim lockout.
create function public.abuse_login_begin(account_key text, ip_key text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare cfg private.abuse_rules; n integer; token uuid; t timestamptz; pair text;
begin
 if account_key is null or ip_key is null or account_key !~ '^[0-9a-f]{64}$' or ip_key !~ '^[0-9a-f]{64}$' then raise invalid_parameter_value; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception using errcode='40001',message='Read committed required'; end if;
 pair:=account_key||':'||ip_key;
 perform private.abuse_lock('login-ip:'||ip_key);
 select * into strict cfg from private.abuse_rules where objective='login'; t:=clock_timestamp();
 if private.abuse_active(ip_key,'login') is not null or private.abuse_active(pair,'login') is not null then
  return jsonb_build_object('abuse','RATE_LIMITED'); end if;
 select count(*) into n from private.abuse_login_attempts x where x.ip_key=abuse_login_begin.ip_key
 and x.state in ('pending','failed') and x.occurred_at>t-make_interval(secs=>cfg.window_seconds);
 if n>=cfg.max_requests then return jsonb_build_object('abuse','RATE_LIMITED'); end if;
 insert into private.abuse_login_attempts(account_key,ip_key,occurred_at) values(account_key,ip_key,t) returning id into token;
 return jsonb_build_object('token',token);
end $$;
create function public.abuse_login_finish(attempt uuid, outcome text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare rec private.abuse_login_attempts; cfg private.abuse_rules; n integer; pair_count integer; t timestamptz; pair text;
begin
 if current_setting('transaction_isolation') <> 'read committed' then raise exception using errcode='40001',message='Read committed required'; end if;
 if outcome is null or outcome not in ('failed','success','cancelled') then raise invalid_parameter_value; end if;
 select * into strict rec from private.abuse_login_attempts where id=attempt;
 perform private.abuse_lock('login-ip:'||rec.ip_key);
 update private.abuse_login_attempts set state=outcome where id=attempt and state='pending';
 if not found then raise invalid_parameter_value; end if;
 if outcome='success' and (private.abuse_active(rec.ip_key,'login') is not null or private.abuse_active(rec.account_key||':'||rec.ip_key,'login') is not null) then
  return jsonb_build_object('abuse','RATE_LIMITED');
 end if;
 if outcome<>'failed' then return jsonb_build_object('allowed',true); end if;
 select * into strict cfg from private.abuse_rules where objective='login'; t:=clock_timestamp(); pair:=rec.account_key||':'||rec.ip_key;
 insert into private.abuse_alerts(kind,objective,subject) values('login_failed','login',pair);
 select count(*),count(*) filter(where account_key=rec.account_key) into n,pair_count
 from private.abuse_login_attempts where ip_key=rec.ip_key and state='failed' and occurred_at>t-make_interval(secs=>cfg.window_seconds);
 if n>=cfg.max_requests then
  if private.abuse_active(rec.ip_key,'login') is null then
   insert into private.abuse_sanctions(subject,scope,automatic,expires_at) values(rec.ip_key,'login',true,t+make_interval(secs=>cfg.block_duration));
   insert into private.abuse_alerts(kind,objective,subject) values('login_block','login',rec.ip_key);
  end if;
  if pair_count>=cfg.max_requests and private.abuse_active(pair,'login') is null then
   insert into private.abuse_sanctions(subject,scope,automatic,expires_at) values(pair,'login',true,t+make_interval(secs=>cfg.block_duration));
  end if;
  return jsonb_build_object('abuse','RATE_LIMITED');
 end if;
 return jsonb_build_object('allowed',true);
end $$;
-- A rejection is returned as data, not raised: otherwise PostgreSQL rolls back the audit and counters.
alter function public.create_verified_report(uuid,text,text,text,text,text,text,text) rename to abuse_original_report;
revoke all on function public.abuse_original_report(uuid,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
create function private.abuse_content_hash(t text,d text) returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_array(lower(regexp_replace(btrim(t),'[[:space:]]+',' ','g')),lower(regexp_replace(btrim(d),'[[:space:]]+',' ','g')))::text,'UTF8')),'hex');
$$;
create index abuse_report_hash on public.reports(private.abuse_content_hash(title,description));
create index abuse_report_page on public.reports(author_id,page_key,created_at);
create function public.create_verified_report(actor uuid, report_title text, report_description text, steps text,
 category text, page text, host text, domain_name text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare decision jsonb; h text; cfg private.abuse_rules;
begin
 perform private.abuse_lock('user:'||actor::text);
 perform private.lock_permission(actor,'reports.create');
 decision:=private.abuse_rate('reports',actor::text,actor);
 if decision ? 'abuse' then return decision; end if;
 h:=private.abuse_content_hash(report_title,report_description);
 perform private.abuse_lock('report-hash:'||h);
 select * into strict cfg from private.abuse_rules where objective='duplicate';
 if exists(select from public.reports r where (r.author_id=actor and r.page_key=page and r.created_at>clock_timestamp()-make_interval(secs=>cfg.window_seconds)) or private.abuse_content_hash(r.title,r.description)=h) then
  perform private.abuse_infringe(actor,'reports','duplicate'); return jsonb_build_object('abuse','DUPLICATE'); end if;
 return public.abuse_original_report(actor,report_title,report_description,steps,category,page,host,domain_name);
end $$;
alter function public.confirm_verified_evidence(uuid,uuid,uuid,text,text,text,integer,text) rename to abuse_original_evidence;
revoke all on function public.abuse_original_evidence(uuid,uuid,uuid,text,text,text,integer,text) from public,anon,authenticated,service_role;
create function public.confirm_verified_evidence(evidence_id uuid, report uuid, actor uuid, object_name text, original text,mime text,bytes integer,digest text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare decision jsonb;
begin
 perform private.abuse_lock('user:'||actor::text);
 perform private.lock_permission(actor,'evidences.add');
 decision:=private.abuse_rate('evidences',actor::text,actor);
 if decision ? 'abuse' then return decision; end if;
 return public.abuse_original_evidence(evidence_id,report,actor,object_name,original,mime,bytes,digest);
end $$;
-- The old direct internal assessment function is no longer callable by clients.
alter function assessment_internal.submit(uuid,text,uuid) rename to abuse_original_submit;
revoke all on function assessment_internal.abuse_original_submit(uuid,text,uuid) from public,anon,authenticated,service_role;
create function assessment_internal.submit(target_report_id uuid, requested_action text, expected_policy_revision uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); decision jsonb; saved jsonb; cfg private.abuse_rules; policy private.assessment_policy;
 last_action text; vote_ids uuid[]; alert bigint;
begin
 if actor is null then raise insufficient_privilege; end if;
 if target_report_id is null or requested_action is null or requested_action not in ('validate','invalidate') or expected_policy_revision is null then raise invalid_parameter_value; end if;
 perform private.abuse_lock('user:'||actor::text);
 perform private.abuse_lock('vote-target:'||target_report_id::text);
 -- Revalidate existing authorization even when rejecting before original INSERT.
 select * into strict policy from private.assessment_policy where singleton for share;
 if policy.minimum_trust_level is null then raise exception using errcode='PT503'; end if;
 if policy.revision<>expected_policy_revision then raise exception using errcode='PT409'; end if;
 perform private.lock_permission(actor,'assessments.submit');
 if not exists(select from public.profiles where id=actor and trust_level>=policy.minimum_trust_level) then raise insufficient_privilege; end if;
 if not exists(select from public.reports where id=target_report_id) then raise exception using errcode='PT404'; end if;
 if exists(select from public.reports where id=target_report_id and author_id=actor) then raise exception using errcode='PT403'; end if;
 decision:=private.abuse_rate('assessments',actor::text,actor);
 if decision ? 'abuse' then return decision; end if;
 select action into last_action from public.report_assessments where report_id=target_report_id and assessor_id=actor order by created_at desc,id desc limit 1;
 if last_action=requested_action then
  perform private.abuse_infringe(actor,'assessments','duplicate',target_report_id); return jsonb_build_object('abuse','DUPLICATE'); end if;
 saved:=assessment_internal.abuse_original_submit(target_report_id,requested_action,expected_policy_revision);
 -- Reuse the configured assessment window and infringement cardinality (no new numeric defaults).
 select * into strict cfg from private.abuse_rules where objective='assessments';
 select array_agg(v.id) into vote_ids from (
  select distinct on (assessor_id) id,action,created_at from public.report_assessments where report_id=target_report_id
  order by assessor_id,created_at desc,id desc
 ) v where v.action=requested_action and v.created_at>clock_timestamp()-make_interval(secs=>cfg.window_seconds);
 if cardinality(vote_ids)>=(select max_requests from private.abuse_rules where objective='sanction') then
  insert into private.abuse_alerts(kind,objective,subject,target) values('coordinated_votes','assessments',target_report_id::text,target_report_id) returning id into alert;
  insert into private.abuse_vote_flags select unnest(vote_ids),alert;
 end if;
 return saved;
end $$;
-- Recreate SQL wrapper explicitly, since the former function OID was renamed.
create or replace function public.submit_report_assessment(target_report_id uuid,requested_action text,expected_policy_revision uuid) returns jsonb
 language sql volatile security invoker set search_path='' as $$
 select assessment_internal.submit(target_report_id,requested_action,expected_policy_revision)
$$;
revoke all on function assessment_internal.submit(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function assessment_internal.submit(uuid,text,uuid) to authenticated;
-- Close direct report reads, including identifiers. Existing evidence policies use a narrow existence check.
revoke select (id,title,description,pattern_type,page_key,target_host,registrable_domain,created_at) on public.reports from anon,authenticated;
-- Non-login role preserves RLS-based visibility without exposing direct reads to API users.
do $$ begin
 if not exists(select from pg_roles where rolname='hu23_report_reader') then
  create role hu23_report_reader nologin noinherit;
 elsif exists(select from pg_roles where rolname='hu23_report_reader' and (rolcanlogin or rolinherit or rolbypassrls or rolsuper)) then
  raise exception 'Unexpected hu23_report_reader role attributes';
 end if;
end $$;
grant hu23_report_reader to postgres;
grant usage on schema public,credibility_internal to hu23_report_reader;
grant select(id,title,description,pattern_type,page_key,target_host,registrable_domain,created_at) on public.reports to hu23_report_reader;
alter policy reports_select_public on public.reports to hu23_report_reader;
grant create on schema public,credibility_internal to hu23_report_reader;
create view public.abuse_readable_reports with (security_barrier=true) as
 select id,title,description,pattern_type,page_key,target_host,registrable_domain,created_at from public.reports;
alter view public.abuse_readable_reports owner to hu23_report_reader;
alter view credibility_internal.readable_reports owner to hu23_report_reader;
revoke create on schema public,credibility_internal from hu23_report_reader;
revoke all on public.abuse_readable_reports from public,anon,authenticated,service_role;
grant select on public.abuse_readable_reports to service_role;
create function public.abuse_report_exists(report_key text) returns boolean language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and report_key ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then exists(select from public.abuse_readable_reports where id=report_key::uuid) else false end
$$;
revoke all on function public.abuse_report_exists(text) from public,anon,authenticated,service_role;
grant execute on function public.abuse_report_exists(text) to authenticated;
alter policy report_evidences_select_visible on public.report_evidences using (
 (moderation_status='visible' and public.abuse_report_exists(report_id::text)) or uploaded_by=auth.uid()
 or exists(select from public.profiles p where p.id=auth.uid() and p.is_active and p.role_code='admin')
);
alter policy report_evidences_objects_insert_own on storage.objects with check (
 bucket_id='report-evidences' and array_length(storage.foldername(name),1)=2
 and (storage.foldername(name))[1]=auth.uid()::text
 and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
 and (public.my_permissions()->'permissions') ? 'evidences.add'
 and public.abuse_report_exists((storage.foldername(name))[2])
);

-- Admin checks use current DB role and active status, never client-supplied role.
create function private.abuse_admin() returns void language plpgsql set search_path='' as $$
begin
 perform from public.profiles where id=auth.uid() and is_active and role_code='admin' for share;
 if not found then raise insufficient_privilege; end if;
end $$;
create function public.abuse_admin_list(before_alert bigint default null, before_sanction uuid default null) returns jsonb
 language plpgsql security definer set search_path='' as $$
begin
 perform private.abuse_admin();
 return jsonb_build_object('alerts',coalesce((select jsonb_agg(to_jsonb(x) order by x.id::bigint desc) from (
  select a.id::text as id,a.occurred_at,a.kind,a.objective,a.subject,a.actor,a.target,r.decision,r.reviewed_at from private.abuse_alerts a left join private.abuse_reviews r on r.alert_id=a.id
  where before_alert is null or a.id<before_alert order by a.id desc limit 100) x),'[]'::jsonb),
 'sanctions',coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
  select s.*, (s.lifted_at is null and (s.expires_at is null or s.expires_at>clock_timestamp())) as active
  from private.abuse_sanctions s where before_sanction is null or s.id<before_sanction order by s.id desc limit 100) x),'[]'::jsonb));
end $$;
create function public.abuse_admin_mutate(operation text, target_user uuid default null, sanction_id uuid default null, until_at timestamptz default null, alert_id bigint default null, review_decision text default null) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare s private.abuse_sanctions; k uuid;
begin
 perform private.abuse_lock('admin-mutation');
 perform private.abuse_admin();
 if operation='impose' then
  if target_user is null or target_user=auth.uid() or (until_at is not null and (not isfinite(until_at) or until_at<=clock_timestamp())) then raise invalid_parameter_value; end if;
  perform private.abuse_lock('user:'||target_user::text);
  if not exists(select from public.profiles where id=target_user) then raise invalid_parameter_value; end if;
  insert into private.abuse_sanctions(subject,actor,scope,automatic,expires_at,imposed_by) values(target_user::text,target_user,'write',false,until_at,auth.uid()) returning id into k;
  insert into private.abuse_alerts(kind,objective,subject,actor) values('manual_sanction','sanction',k::text,auth.uid());
 elsif operation='lift' then
  select * into s from private.abuse_sanctions where id=sanction_id;
  if not found then raise invalid_parameter_value; end if;
  if s.scope='write' or (s.scope='rate' and s.actor is not null) then perform private.abuse_lock('user:'||s.actor::text);
  elsif s.scope='rate' then perform private.abuse_lock(s.subject);
  else perform private.abuse_lock('login-ip:'||split_part(s.subject,':',case when position(':' in s.subject)>0 then 2 else 1 end)); end if;
  update private.abuse_sanctions set lifted_at=clock_timestamp(),lifted_by=auth.uid() where id=sanction_id and lifted_at is null;
  if not found then raise invalid_parameter_value; end if;
  if s.scope='login' then update private.abuse_login_attempts set state='cancelled' where ip_key=split_part(s.subject,':',case when position(':' in s.subject)>0 then 2 else 1 end) and state='failed'; end if;
  insert into private.abuse_alerts(kind,objective,subject,actor) values('sanction_lifted','sanction',s.id::text,auth.uid());
 elsif operation='review' then
  insert into private.abuse_reviews(alert_id,reviewed_by,decision) values($5,auth.uid(),$6);
 else raise invalid_parameter_value; end if;
 return jsonb_build_object('ok',true);
end $$;

create or replace function credibility_internal.report_inputs(report_ids uuid[])
returns table (
  report_id uuid,
  report_created_at timestamptz,
  visible_evidences integer,
  latest_evidence_at timestamptz,
  validations integer,
  validation_trust_sum integer,
  invalidations integer,
  invalidation_trust_sum integer,
  latest_assessment_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- La consulta de reportes admite como máximo 100 resultados por página.
  if report_ids is null or pg_catalog.cardinality(report_ids) > 100 then
    raise invalid_parameter_value;
  end if;

  return query
  with target as (
    select r.id, r.author_id, r.created_at
    from public.reports r
    join credibility_internal.readable_reports visible on visible.id = r.id
    where r.id = any (report_ids)
  ),
  evidence as (
    -- Una evidencia oculta deja de sumar.
    select e.report_id,
      pg_catalog.count(*)::integer as visible,
      pg_catalog.max(e.created_at) as latest
    from public.report_evidences e
    join target t on t.id = e.report_id
    where e.moderation_status = 'visible'
    group by e.report_id
  ),
  latest_assessment as (
    -- Se conserva la última opinión de cada valorador. En este incremento no hay retirada.
    select distinct on (a.report_id, a.assessor_id)
      a.id, a.report_id, a.assessor_id, a.action, a.created_at
    from public.report_assessments a
    join target t on t.id = a.report_id
    order by a.report_id, a.assessor_id, a.created_at desc, a.id desc
  ),
  counted as (
    -- Se excluye al autor y a perfiles inactivos. La confianza es la vigente y las revocaciones conservan el historial.
    select l.report_id, l.action, l.created_at, p.trust_level
    from latest_assessment l
    join target t on t.id = l.report_id
    join public.profiles p on p.id = l.assessor_id
    where l.assessor_id <> t.author_id
      and p.is_active
      and not exists (select from private.abuse_vote_flags f left join private.abuse_reviews rev on rev.alert_id=f.alert_id where f.assessment_id=l.id and rev.decision is distinct from 'dismissed')
  ),
  assessment as (
    select c.report_id,
      (pg_catalog.count(*) filter (where c.action = 'validate'))::integer as validations,
      coalesce(pg_catalog.sum(c.trust_level) filter (where c.action = 'validate'), 0)::integer
        as validation_trust,
      (pg_catalog.count(*) filter (where c.action = 'invalidate'))::integer as invalidations,
      coalesce(pg_catalog.sum(c.trust_level) filter (where c.action = 'invalidate'), 0)::integer
        as invalidation_trust,
      pg_catalog.max(c.created_at) as latest
    from counted c
    group by c.report_id
  )
  select t.id,
    t.created_at,
    coalesce(e.visible, 0),
    e.latest,
    coalesce(s.validations, 0),
    coalesce(s.validation_trust, 0),
    coalesce(s.invalidations, 0),
    coalesce(s.invalidation_trust, 0),
    s.latest
  from target t
  left join evidence e on e.report_id = t.id
  left join assessment s on s.report_id = t.id
  order by t.id;
end;
$$;


-- Restrict every new helper and RPC, including default PUBLIC EXECUTE.
revoke all on function private.abuse_immutable(),private.abuse_lock(text),private.abuse_active(text,text),private.abuse_infringe(uuid,text,text,uuid),private.abuse_rate(text,text,uuid),private.abuse_content_hash(text,text),private.abuse_admin() from public,anon,authenticated,service_role;
revoke all on function public.abuse_public_read(text),public.abuse_login_begin(text,text),public.abuse_login_finish(uuid,text),public.create_verified_report(uuid,text,text,text,text,text,text,text),public.confirm_verified_evidence(uuid,uuid,uuid,text,text,text,integer,text),public.abuse_admin_list(bigint,uuid),public.abuse_admin_mutate(text,uuid,uuid,timestamptz,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.abuse_public_read(text),public.abuse_login_begin(text,text),public.abuse_login_finish(uuid,text),public.create_verified_report(uuid,text,text,text,text,text,text,text),public.confirm_verified_evidence(uuid,uuid,uuid,text,text,text,integer,text) to service_role;
grant execute on function public.abuse_admin_list(bigint,uuid),public.abuse_admin_mutate(text,uuid,uuid,timestamptz,bigint,text) to authenticated;
