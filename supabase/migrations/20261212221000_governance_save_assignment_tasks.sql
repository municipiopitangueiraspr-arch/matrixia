-- Evolui a atribuição de Governança para persistir tarefas por módulo.
-- A assinatura antiga permanece como wrapper compatível.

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
BEGIN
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
    ARRAY[]::text[]
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment(
  p_assignment_id uuid,
  p_user_id integer,
  p_org_unit_id text,
  p_role_id text,
  p_module_ids text[],
  p_active boolean,
  p_valid_from date DEFAULT NULL::date,
  p_valid_until date DEFAULT NULL::date,
  p_justification text DEFAULT NULL::text,
  p_task_ids text[] DEFAULT NULL::text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_assignment_id uuid;
  v_actor uuid := auth.uid();
  v_valid_from date;
  v_justification text := NULLIF(btrim(p_justification), '');
  v_module_ids text[] := ARRAY(
    SELECT DISTINCT module_id
    FROM unnest(COALESCE(p_module_ids, ARRAY[]::text[])) AS selected(module_id)
    WHERE NULLIF(btrim(module_id), '') IS NOT NULL
  );
  v_task_ids text[] := ARRAY(
    SELECT DISTINCT task_id
    FROM unnest(COALESCE(p_task_ids, ARRAY[]::text[])) AS selected(task_id)
    WHERE NULLIF(btrim(task_id), '') IS NOT NULL
  );
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.usuarios
  WHERE id = p_user_id
    AND uuid IS NOT NULL
    AND COALESCE(perfil, '') NOT LIKE 'POSTO%'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário municipal não encontrado';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.municipal_org_units
    WHERE id = p_org_unit_id AND is_active IS TRUE
  ) THEN
    RAISE EXCEPTION 'A unidade organizacional não existe ou está inativa';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.municipal_roles
    WHERE id = p_role_id AND is_active IS TRUE
  ) THEN
    RAISE EXCEPTION 'Papel não existe ou está inativo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_module_ids) selected(module_id)
    WHERE NOT public.municipal_role_module_compatible(p_role_id, selected.module_id)
  ) OR (
    EXISTS (
      SELECT 1 FROM public.municipal_role_module_restrictions restriction
      WHERE restriction.role_id = p_role_id
    )
    AND cardinality(v_module_ids) = 0
  ) THEN
    RAISE EXCEPTION 'O papel selecionado não é compatível com um ou mais módulos';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_task_ids) selected(task_id)
    LEFT JOIN public.municipal_module_tasks task
      ON task.id = selected.task_id
    WHERE task.id IS NULL
       OR task.is_active IS FALSE
       OR NOT (task.module_id = ANY(v_module_ids))
  ) THEN
    RAISE EXCEPTION 'Uma ou mais tarefas são inválidas, inativas ou não pertencem a um módulo selecionado';
  END IF;

  IF p_assignment_id IS NULL THEN
    v_valid_from := COALESCE(p_valid_from, current_date);
  ELSE
    SELECT a.valid_from
      INTO v_valid_from
    FROM public.municipal_user_assignments a
    WHERE a.id = p_assignment_id
    FOR UPDATE;

    IF v_valid_from IS NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.municipal_user_assignments WHERE id = p_assignment_id
      ) THEN
        RAISE EXCEPTION 'A atribuição não foi encontrada';
      END IF;
      v_valid_from := COALESCE(p_valid_from, current_date);
    ELSIF p_valid_from IS NOT NULL THEN
      v_valid_from := p_valid_from;
    END IF;
  END IF;

  IF p_valid_until IS NOT NULL AND p_valid_until < v_valid_from THEN
    RAISE EXCEPTION 'A validade final não pode ser anterior ao início da vigência';
  END IF;

  IF p_assignment_id IS NULL THEN
    INSERT INTO public.municipal_user_assignments(
      user_id, org_unit_id, role_id, active, valid_from, valid_until, created_by
    )
    VALUES (
      p_user_id, p_org_unit_id, p_role_id, COALESCE(p_active, true),
      v_valid_from, p_valid_until, v_actor
    )
    RETURNING id INTO v_assignment_id;
  ELSE
    UPDATE public.municipal_user_assignments
    SET user_id = p_user_id,
        org_unit_id = p_org_unit_id,
        role_id = p_role_id,
        active = COALESCE(p_active, true),
        valid_from = v_valid_from,
        valid_until = p_valid_until,
        updated_at = now()
    WHERE id = p_assignment_id
    RETURNING id INTO v_assignment_id;

    IF v_assignment_id IS NULL THEN
      RAISE EXCEPTION 'A atribuição não foi encontrada';
    END IF;
  END IF;

  DELETE FROM public.municipal_assignment_modules
  WHERE assignment_id = v_assignment_id;

  INSERT INTO public.municipal_assignment_modules(assignment_id, module_id)
  SELECT v_assignment_id, selected.module_id
  FROM unnest(v_module_ids) selected(module_id)
  ON CONFLICT DO NOTHING;

  DELETE FROM public.municipal_assignment_tasks
  WHERE assignment_id = v_assignment_id;

  INSERT INTO public.municipal_assignment_tasks(
    assignment_id, task_id, active, valid_from, valid_until, justification, granted_by
  )
  SELECT
    v_assignment_id,
    selected.task_id,
    COALESCE(p_active, true),
    v_valid_from,
    p_valid_until,
    v_justification,
    v_actor
  FROM unnest(v_task_ids) selected(task_id)
  ON CONFLICT (assignment_id, task_id) DO UPDATE
  SET active = EXCLUDED.active,
      valid_from = EXCLUDED.valid_from,
      valid_until = EXCLUDED.valid_until,
      justification = EXCLUDED.justification,
      granted_by = EXCLUDED.granted_by,
      updated_at = now();

  INSERT INTO public.municipal_access_audit(
    actor_user_id, target_user_id, assignment_id, action, details
  )
  VALUES (
    v_actor,
    p_user_id,
    v_assignment_id,
    'ASSIGNMENT_SAVE',
    jsonb_build_object(
      'org_unit_id', p_org_unit_id,
      'role_id', p_role_id,
      'module_ids', v_module_ids,
      'task_ids', v_task_ids,
      'active', COALESCE(p_active, true),
      'valid_from', v_valid_from,
      'valid_until', p_valid_until,
      'justification', v_justification
    )
  );

  RETURN v_assignment_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text, text[]) TO authenticated;

COMMIT;
