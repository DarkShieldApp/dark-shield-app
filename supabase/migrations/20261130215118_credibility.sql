-- Agregados de HU-09 según las decisiones D1–D6 del PO (19/11/2026).
-- La fórmula de web/src/server/credibility.ts se calcula bajo demanda.

-- Este esquema queda fuera de los expuestos por PostgREST.
create schema credibility_internal;
revoke all on schema credibility_internal from public, anon, authenticated, service_role;
grant usage on schema credibility_internal to service_role;

-- La vista aplica las políticas de lectura de anon incluso durante el cálculo
-- del servidor. Su propietario solo puede leer la proyección pública del reporte.
create view credibility_internal.readable_reports with (security_barrier = true) as
  select id from public.reports;
grant create on schema credibility_internal to anon;
alter view credibility_internal.readable_reports owner to anon;
revoke create on schema credibility_internal from anon;
revoke all on credibility_internal.readable_reports from public, authenticated, service_role;

-- La función privilegiada proyecta agregados y mantiene las identidades y los votos dentro de PostgreSQL.
create function credibility_internal.report_inputs(report_ids uuid[])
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
      a.report_id, a.assessor_id, a.action, a.created_at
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

-- La RLS del reporte limita los identificadores que llegan al cálculo.
create function public.report_credibility_inputs(report_ids uuid[])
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
security invoker
set search_path = ''
as $$
begin
  return query select i.* from credibility_internal.report_inputs(report_ids) i;
end;
$$;

-- Las sumas de confianza solo se entregan al cálculo del servidor.
revoke all on function credibility_internal.report_inputs(uuid[])
  from public, anon, authenticated, service_role;
revoke all on function public.report_credibility_inputs(uuid[])
  from public, anon, authenticated, service_role;
grant execute on function
  credibility_internal.report_inputs(uuid[]),
  public.report_credibility_inputs(uuid[])
  to service_role;
