BEGIN;

-- Generaliza a preparação de convites delegados sem quebrar as assinaturas
-- legadas de Saúde. A autorização continua sendo decidida no servidor para
-- cada módulo, papel, unidade e tarefa enviada.
CREATE OR REPLACE FUNCTION public.municipal_module_invite_request_prepare(
  p_name text,
  p_email text,
  p_role_id text,
  p_org_unit_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  RETURN public.municipal_module_invite_request_prepare(
    p_name,
    p_email,
    p_role_id,
    p_org_unit_id,
    ARRAY['census']::text[],
    ARRAY[]::text[]
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_module_invite_request_prepare(
  p_name text,
  p_email text,
  p_role_id text,
  p_org_unit_id text,
  p_task_ids text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  RETURN public.municipal_module_invite_request_prepare(
    p_name,
    p_email,
    p_role_id,
    p_org_unit_id,
    ARRAY['census']::text[],
    p_task_ids
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_module_invite_request_prepare(
  p_name text,
  p_email text,
  p_role_id text,
  p_org_unit_id text,
  p_module_ids text[],
  p_task_ids text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := btrim(COALESCE(p_name, ''));
  v_request_id uuid;
  v_user_id integer;
  v_module_ids text[];
  v_task_ids text[];
  v_raw_module_ids text[];
BEGIN
  v_raw_module_ids := ARRAY(
    SELECT btrim(selected.module_id)
    FROM unnest(COALESCE(p_module_ids, ARRAY[]::text[])) AS selected(module_id)
    WHERE NULLIF(btrim(selected.module_id), '') IS NOT NULL
  );
  v_module_ids := ARRAY(
    SELECT DISTINCT btrim(selected.module_id)
    FROM unnest(COALESCE(p_module_ids, ARRAY[]::text[])) AS selected(module_id)
    WHERE NULLIF(btrim(selected.module_id), '') IS NOT NULL
    ORDER BY btrim(selected.module_id)
  );
  v_task_ids := ARRAY(
    SELECT DISTINCT btrim(selected.task_id)
    FROM unnest(COALESCE(p_task_ids, ARRAY[]::text[])) AS selected(task_id)
    WHERE NULLIF(btrim(selected.task_id), '') IS NOT NULL
    ORDER BY btrim(selected.task_id)
  );

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão autenticada obrigatória' USING ERRCODE = '42501';
  END IF;
  IF public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'O Admin do Sistema deve usar o fluxo global de convites' USING ERRCODE = '42501';
  END IF;
  IF cardinality(v_module_ids) = 0 THEN
    RAISE EXCEPTION 'Selecione ao menos um módulo para o convite';
  END IF;
  IF cardinality(v_raw_module_ids) <> cardinality(v_module_ids) THEN
    RAISE EXCEPTION 'A lista de módulos contém valores duplicados';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM unnest(v_module_ids) selected(module_id)
    WHERE NOT public.municipal_module_access_can_manage(selected.module_id)
  ) THEN
    RAISE EXCEPTION 'Você não tem autorização para convidar em um ou mais módulos' USING ERRCODE = '42501';
  END IF;
  IF v_name IS NULL OR length(v_name) NOT BETWEEN 2 AND 160 THEN
    RAISE EXCEPTION 'Informe o nome completo do usuário';
  END IF;
  IF v_email IS NULL OR length(v_email) > 254 OR v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Informe um e-mail válido';
  END IF;
  IF p_role_id IS NULL OR EXISTS (
    SELECT 1
    FROM unnest(v_module_ids) selected(module_id)
    WHERE NOT public.municipal_module_access_role_grantable(selected.module_id, p_role_id)
       OR NOT public.municipal_role_module_compatible(p_role_id, selected.module_id)
  ) THEN
    RAISE EXCEPTION 'Este papel ainda não está liberado para convite em um ou mais módulos';
  END IF;
  IF p_org_unit_id IS NULL OR EXISTS (
    SELECT 1
    FROM unnest(v_module_ids) selected(module_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.municipal_module_access_scope_units(selected.module_id) scoped
      JOIN public.municipal_org_units unit_row ON unit_row.id = scoped.id
      WHERE scoped.id = p_org_unit_id AND unit_row.is_active IS TRUE
    )
  ) THEN
    RAISE EXCEPTION 'A unidade solicitada está fora do escopo autorizado ou inativa' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM unnest(v_task_ids) selected(task_id)
    LEFT JOIN public.municipal_module_tasks task ON task.id = selected.task_id
    WHERE task.id IS NULL
       OR task.is_active IS NOT TRUE
       OR NOT (task.module_id = ANY(v_module_ids))
  ) THEN
    RAISE EXCEPTION 'Uma ou mais tarefas são inexistentes, inativas ou não pertencem aos módulos selecionados';
  END IF;
  IF EXISTS (SELECT 1 FROM public.usuarios u WHERE lower(u.email) = v_email) THEN
    RAISE EXCEPTION 'Este e-mail já possui uma conta municipal; localize e gerencie a identidade existente em vez de convidá-la novamente' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.municipal_user_invite_requests request_row
    WHERE lower(request_row.invitee_email) = v_email
      AND request_row.status IN ('SENDING', 'PENDING_ADMIN_APPROVAL')
  ) THEN
    RAISE EXCEPTION 'Já existe um convite aberto para este e-mail' USING ERRCODE = '23505';
  END IF;
  SELECT u.id
    INTO v_user_id
  FROM public.usuarios u
  WHERE u.uuid = auth.uid() AND u.ativo IS TRUE;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'A conta solicitante não está ativa' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.municipal_user_invite_requests(invitee_name, invitee_email, requested_by, status)
  VALUES (v_name, v_email, auth.uid(), 'SENDING')
  RETURNING id INTO v_request_id;

  INSERT INTO public.municipal_user_invite_request_access(request_id, module_id, role_id, org_unit_id)
  SELECT v_request_id, selected.module_id, p_role_id, p_org_unit_id
  FROM unnest(v_module_ids) selected(module_id);

  INSERT INTO public.municipal_user_invite_request_tasks(request_id, task_id, active)
  SELECT v_request_id, selected.task_id, true
  FROM unnest(v_task_ids) selected(task_id)
  ON CONFLICT (request_id, task_id) DO UPDATE SET active = EXCLUDED.active;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, action, details)
  VALUES (
    auth.uid(),
    NULL,
    'INVITE_REQUEST_CREATED',
    jsonb_build_object(
      'request_id', v_request_id,
      'module_ids', v_module_ids,
      'role_id', p_role_id,
      'org_unit_id', p_org_unit_id,
      'task_ids', v_task_ids
    )
  );
  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text, text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_prepare(text, text, text, text, text[], text[]) TO authenticated;

COMMIT;
