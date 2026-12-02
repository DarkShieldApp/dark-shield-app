-- El reporte conserva las claves de búsqueda normalizadas.
create table public.reports (
  id uuid constraint reports_pkey primary key
    default gen_random_uuid(),

  author_id uuid not null,
  title text not null,
  description text not null,
  steps_to_reproduce text not null check (
    steps_to_reproduce = btrim(steps_to_reproduce)
    and char_length(steps_to_reproduce) between 10 and 2000
    and steps_to_reproduce ~ '[^[:space:]]'
  ),
  pattern_type text not null check (pattern_type in (
    'roach_motel', 'hidden_costs', 'false_urgency', 'sneaking',
    'confirmshaming', 'trick_questions', 'other'
  )),

  page_key text not null,
  target_host text not null,
  registrable_domain text not null,

  created_at timestamptz not null default now(),

  constraint reports_author_fkey foreign key (author_id)
    references public.profiles (id) on delete restrict,

  constraint reports_title_check check (
    title = btrim(title) and char_length(title) between 5 and 120
    and title ~ '[^[:space:]]'
    and title !~ U&'[\0001-\001F\007F-\009F]'
  ),

  constraint reports_description_check check (
    description = btrim(description) and char_length(description) between 15 and 2000
    and description ~ '[^[:space:]]'
  ),

  constraint reports_page_key_check check (
    char_length(page_key) between 1 and 2048
    and page_key ~ '^https?://[^/@?#]+/[^?#]*$'
  )
);

create index reports_author_id_idx
  on public.reports (author_id);

create index reports_page_key_idx
  on public.reports (page_key);

create index reports_registrable_domain_idx
  on public.reports (registrable_domain);

alter table public.reports enable row level security;

-- La consulta pública solo necesita las columnas del resumen.
revoke all on table public.reports
  from public, anon, authenticated, service_role;

create policy reports_select_public on public.reports for select to anon, authenticated using (true);
grant select (id,title,description,pattern_type,page_key,target_host,registrable_domain,created_at)
  on public.reports to anon, authenticated;

-- Next.js verifica el Bearer y calcula las claves WHATWG/PSL antes de invocar esta operación.
create function public.create_verified_report(
  actor uuid, report_title text, report_description text, steps text,
  category text, page text, host text, domain_name text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare saved public.reports;
begin
  perform private.lock_permission(actor, 'reports.create');
  insert into public.reports (
    author_id, title, description, steps_to_reproduce,
    pattern_type, page_key, target_host, registrable_domain
  )
    values (actor, report_title, report_description, steps, category, page, host, domain_name)
    returning * into saved;
  return jsonb_build_object('id', saved.id, 'createdAt', saved.created_at);
end;
$$;
revoke all on function public.create_verified_report(uuid,text,text,text,text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_verified_report(uuid, text, text, text, text, text, text, text) to service_role;

-- Las tarjetas consultan solo la autoría propia de una página, sin revelar el autor de otros reportes.
create function public.my_report_ids(candidates uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.reports r
  where cardinality(candidates) <= 100 and r.id = any(candidates)
    and r.author_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active)
$$;
revoke all on function public.my_report_ids(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.my_report_ids(uuid[]) to authenticated;
