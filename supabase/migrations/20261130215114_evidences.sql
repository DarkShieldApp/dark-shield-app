-- Los límites de archivo corresponden a web/src/lib/evidences/rules.ts.
create table public.report_evidences (
  -- El servidor genera el UUID antes de guardar la copia definitiva.
  id uuid constraint report_evidences_pkey primary key,

  report_id uuid not null,
  uploaded_by uuid not null,

  storage_path text not null,
  original_name text not null,
  mime_type text not null,
  size_bytes integer not null,
  sha256 text not null,
  moderation_status text not null default 'visible',

  created_at timestamptz not null default now(),

  -- El borrado en cascada dejaría objetos sin registro en Storage.
  constraint report_evidences_report_fkey foreign key (report_id)
    references public.reports (id) on update restrict on delete restrict,

  constraint report_evidences_uploader_fkey foreign key (uploaded_by)
    references public.profiles (id) on update restrict on delete restrict,

  constraint report_evidences_storage_path_key unique (storage_path),

  -- Una imagen contribuye una sola vez a la credibilidad de cada reporte.
  constraint report_evidences_report_sha256_key unique (report_id, sha256),

  constraint report_evidences_mime_type_check check (
    mime_type in ('image/png', 'image/jpeg', 'image/webp')
  ),

  constraint report_evidences_size_bytes_check check (
    size_bytes between 1 and 10485760
  ),

  constraint report_evidences_sha256_check check (sha256 ~ '^[0-9a-f]{64}$'),

  constraint report_evidences_moderation_status_check check (
    moderation_status in ('visible', 'hidden')
  ),

  -- El nombre original se muestra al usuario. Las rutas se construyen con UUID.
  constraint report_evidences_original_name_check check (
    char_length(original_name) between 1 and 255
    and original_name ~ '[^[:space:]]'
    and original_name !~ '[\u0001-\u001f\u007f-\u009f‪-‮⁦-⁩/\\]'
    and original_name !~ '^\.'
    and original_name !~ '[. ]$'
    and original_name is nfc normalized
  ),

  -- La ruta definitiva identifica al reporte y a la evidencia saneada.
  constraint report_evidences_storage_path_check check (
    storage_path = 'verified/' || report_id::text || '/'
      || id::text || '.'
      || case mime_type
           when 'image/png' then 'png'
           when 'image/jpeg' then 'jpg'
           when 'image/webp' then 'webp'
         end
  )
);

create index report_evidences_uploaded_by_report_idx
  on public.report_evidences (uploaded_by, report_id);

-- El bloqueo por usuario y reporte serializa el recuento, que incluye evidencias ocultas.
create function private.enforce_report_evidences_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.uploaded_by::text || '/' || new.report_id::text, 0)
  );

  if (select count(*) from public.report_evidences e
      where e.uploaded_by = new.uploaded_by
        and e.report_id = new.report_id) >= 5 then
    raise exception 'EVIDENCE_TOO_MANY'
      using errcode = 'check_violation',
            detail = 'A collaborator can add at most 5 evidences to a report.';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_report_evidences_limit()
  from public, anon, authenticated, service_role;

create trigger report_evidences_enforce_limit
  before insert on public.report_evidences
  for each row execute function private.enforce_report_evidences_limit();

alter table public.report_evidences enable row level security;

-- El autor puede ver sus aportaciones ocultas y el administrador activo puede revisar todas.
create policy report_evidences_select_visible
  on public.report_evidences for select to authenticated
  using (
    (
      moderation_status = 'visible'
      and exists (
        select 1 from public.reports r where r.id = report_id
      )
    )
    or uploaded_by = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_active and p.role_code = 'admin'
    )
  );

create policy report_evidences_update_moderation_admin
  on public.report_evidences for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_active and p.role_code = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_active and p.role_code = 'admin'
    )
  );

-- La moderación solo puede modificar la columna moderation_status.
revoke all on table public.report_evidences
  from public, anon, authenticated, service_role;
grant select (id, report_id, storage_path, original_name, mime_type, size_bytes, moderation_status, created_at)
  on table public.report_evidences to authenticated;
grant update (moderation_status) on table public.report_evidences to authenticated;

create function public.confirm_verified_evidence(evidence_id uuid, report uuid, actor uuid, object_name text,
  original text, mime text, bytes integer, digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare saved public.report_evidences;
begin
  perform private.lock_permission(actor, 'evidences.add');
  perform from storage.objects where bucket_id = 'report-evidences' and name = object_name for share;
  if not found then raise invalid_parameter_value; end if;
  insert into public.report_evidences(id, report_id, uploaded_by, storage_path, original_name, mime_type, size_bytes, sha256)
    values (evidence_id, report, actor, object_name, original, mime, bytes, digest) returning * into saved;
  return jsonb_build_object('id',saved.id,'report_id',saved.report_id,'original_name',saved.original_name,
    'mime_type',saved.mime_type,'size_bytes',saved.size_bytes,'moderation_status',saved.moderation_status,'created_at',saved.created_at);
end;
$$;
revoke all on function public.confirm_verified_evidence(uuid,uuid,uuid,text,text,text,integer,text)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_verified_evidence(uuid, uuid, uuid, text, text, text, integer, text) to service_role;
-- El bucket privado separa las subidas originales de las copias verificadas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-evidences',
  'report-evidences',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp']
);

-- La firma de subida exige carpeta propia, reporte legible y permiso vigente.
create policy report_evidences_objects_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'report-evidences'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and storage.filename(name)
      ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
    and (public.my_permissions()->'permissions') ? 'evidences.add'
    and exists (
      select 1 from public.reports r
      where r.id::text = (storage.foldername(name))[2]
    )
  );

-- Solo se firman lecturas de originales propios o de evidencias que el usuario puede consultar.
create policy report_evidences_objects_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-evidences'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.report_evidences e where e.storage_path = name
      )
    )
  );

-- El usuario puede retirar sus originales. Las copias verificadas están protegidas.
create policy report_evidences_objects_delete_own_unregistered
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'report-evidences'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1 from public.report_evidences e where e.storage_path = name
    )
  );

-- El recuento incluye las aportaciones ocultas del propio usuario sin exponer autores.
create function public.my_evidence_count(report uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.report_evidences
  where report_id = report and uploaded_by = (select auth.uid())
$$;
revoke all on function public.my_evidence_count(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_evidence_count(uuid) to authenticated;
