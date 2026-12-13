-- A chamada legada, sem p_task_ids, preserva as tarefas já concedidas.
-- A nova chamada de dez argumentos continua substituindo explicitamente a seleção.

BEGIN;

CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment(
  p_assignment_id uuid,
  p_user_id integer,
  p_org_unit_id text,
  p_role_id text,
  p_module_ids text[],
  p_active boolean,
  p_valid_from date DEFAULT NULL::date,
  p_valid_until date DEFAULT NULL::date,
  p_justification text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_task_ids text[];
BEGIN
  SELECT COALESCE(array_agg(at.task_id ORDER BY at.task_id), ARRAY[]::text[])
    INTO v_task_ids
  FROM public.municipal_assignment_tasks at
  WHERE at.assignment_id = p_assignment_id
    AND at.active IS TRUE;

  RETURN public.municipal_governance_save_assignment(
    p_assignment_id,
    p_user_id,
    p_org_unit_id,
    p_role_id,
    p_module_ids,
    p_active,
    p_valid_from,
    p_valid_until,
    p_justification,
    COALESCE(v_task_ids, ARRAY[]::text[])
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text) TO authenticated;

COMMIT;
