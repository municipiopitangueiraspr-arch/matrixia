-- Inclui as tarefas vigentes no resultado de acesso efetivo.
-- Esta alteração melhora a observabilidade; não ativa enforcement granular das operações.

BEGIN;

DROP FUNCTION IF EXISTS public.municipal_governance_list_effective_access();

CREATE FUNCTION public.municipal_governance_list_effective_access()
RETURNS TABLE (
  user_id integer,
  user_uuid uuid,
  user_name text,
  user_email text,
  assignment_id uuid,
  role_id text,
  role_label text,
  org_unit_id text,
  org_unit_name text,
  module_id text,
  module_label text,
  module_is_ready boolean,
  valid_from date,
  valid_until date,
  scopes jsonb,
  task_ids jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.uuid,
    COALESCE(u.nome, '')::text,
    u.email::text,
    a.id,
    r.id,
    r.label::text,
    ou.id,
    ou.name::text,
    m.id,
    m.label::text,
    m.is_ready,
    a.valid_from,
    a.valid_until,
    COALESCE(
      jsonb_agg(
        jsonb_build_object('scope_type', s.scope_type, 'scope_key', s.scope_key)
        ORDER BY s.scope_type, s.scope_key
      ) FILTER (WHERE s.assignment_id IS NOT NULL),
      '[]'::jsonb
    ),
    COALESCE(
      jsonb_agg(DISTINCT at.task_id ORDER BY at.task_id)
        FILTER (WHERE at.task_id IS NOT NULL),
      '[]'::jsonb
    )
  FROM public.usuarios u
  JOIN public.municipal_user_assignments a ON a.user_id = u.id
  JOIN public.municipal_assignment_modules am ON am.assignment_id = a.id
  JOIN public.municipal_roles r ON r.id = a.role_id
  JOIN public.municipal_org_units ou ON ou.id = a.org_unit_id
  JOIN public.municipal_modules m ON m.id = am.module_id
  LEFT JOIN public.municipal_assignment_scopes s ON s.assignment_id = a.id
  LEFT JOIN public.municipal_assignment_tasks at
    ON at.assignment_id = a.id
   AND at.task_id IN (
     SELECT t.id
     FROM public.municipal_module_tasks t
     WHERE t.module_id = am.module_id
       AND t.is_active IS TRUE
   )
   AND at.active IS TRUE
   AND current_date BETWEEN COALESCE(at.valid_from, a.valid_from)
                       AND COALESCE(at.valid_until, a.valid_until, current_date)
  WHERE u.uuid IS NOT NULL
    AND u.ativo IS TRUE
    AND COALESCE(u.perfil, '') NOT LIKE 'POSTO%'
    AND a.active IS TRUE
    AND r.is_active IS TRUE
    AND ou.is_active IS TRUE
    AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date)
  GROUP BY
    u.id, u.uuid, u.nome, u.email,
    a.id, r.id, r.label, ou.id, ou.name,
    m.id, m.label, m.is_ready, m.sort_order, a.valid_from, a.valid_until
  ORDER BY u.nome NULLS LAST, u.email, a.valid_from DESC, m.sort_order, m.label;
END;
$function$;

REVOKE ALL ON FUNCTION public.municipal_governance_list_effective_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_effective_access() TO authenticated;

COMMIT;
