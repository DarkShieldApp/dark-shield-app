-- Los roles del dominio requieren asignaciones explícitas.
create table public.roles (
  code text constraint roles_pkey primary key,
  name text not null,
  description text,
  constraint roles_code_check check (code in ('collaborator', 'developer', 'admin')),
  constraint roles_name_check check (
    char_length(name) between 1 and 80
    and name ~ '[^[:space:]]'
    and name !~ '[[:cntrl:]]'
  )
);

alter table public.roles enable row level security;
revoke all on table public.roles from public, anon, authenticated, service_role;
grant select on table public.roles to authenticated;
create policy roles_select_authenticated
  on public.roles for select to authenticated using (true);

insert into public.roles (code, name, description) values
  ('collaborator', 'Colaborador', 'Cuenta registrada que participa en la plataforma.'),
  ('developer', 'Desarrollador', 'Cuenta de desarrollador web con futuras funciones propias.'),
  ('admin', 'Administrador', 'Cuenta con futuras funciones administrativas.');

-- Auth conserva las credenciales y PostgreSQL el perfil de colaboración.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table public.profiles (
  id uuid constraint profiles_pkey primary key,
  username text constraint profiles_username_check check (username ~ '^[a-z0-9_]{3,30}$'),
  role_code text not null default 'collaborator'
    constraint profiles_role_code_fkey references public.roles (code)
    on delete restrict on update restrict,
  trust_level smallint not null default 20,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_auth_user_fkey foreign key (id) references auth.users(id) on delete restrict,
  constraint profiles_trust_level_check check (trust_level between 1 and 100)
);

alter table public.profiles enable row level security;
-- La lectura del perfil propio exige identidad y actividad.
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to authenticated;

create policy profiles_select_own_active
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id and is_active);

create unique index profiles_username_unique_idx
  on public.profiles (username)
  where username is not null;

create function private.set_profile_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.created_at := old.created_at;
  if row(
    new.id, new.username, new.trust_level,
    new.is_active, new.role_code
  ) is distinct from row(
    old.id, old.username, old.trust_level,
    old.is_active, old.role_code
  ) then
    new.updated_at := clock_timestamp();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

revoke all on function private.set_profile_updated_at()
  from public, anon, authenticated, service_role;

create function private.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
begin
  requested_username := nullif(
    lower(regexp_replace(btrim(new.raw_user_meta_data ->> 'username'), '^@', '')),
    ''
  );
  insert into public.profiles (id, username)
  values (new.id, requested_username);
  return new;
end;
$$;

revoke all on function private.create_profile_for_auth_user()
  from public, anon, authenticated, service_role;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_profile_updated_at();
create trigger auth_users_create_profile after insert on auth.users
  for each row execute function private.create_profile_for_auth_user();

-- El acceso alternativo resuelve únicamente cuentas activas. Ninguna clave de cliente puede enumerarlas.
create function public.lookup_active_username(handle text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.profiles where username = handle and is_active
$$;
revoke all on function public.lookup_active_username(text) from public, anon, authenticated, service_role;
grant execute on function public.lookup_active_username(text) to service_role;
