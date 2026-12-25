-- Escopo municipal, ciclo de conta e histórico de concessões.
BEGIN;
CREATE FUNCTION app_private.governance_target_in_city(p_user integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND app_private.current_municipio_id() IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.usuarios u WHERE u.id=p_user AND u.uuid IS NOT NULL AND coalesce(u.perfil,'') NOT LIKE 'POSTO%')
 AND (SELECT count(DISTINCT v.municipio_id) FROM public.vinculos_acesso_municipais v
 JOIN public.municipios m ON m.id=v.municipio_id AND m.ativo
 WHERE v.user_id=p_user AND v.ativo)=1
 AND EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=p_user AND v.ativo AND v.municipio_id=app_private.current_municipio_id())
$$;
CREATE FUNCTION app_private.governance_admin_target(p_user integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT public.municipal_governance_is_admin() AND app_private.governance_target_in_city(p_user)
$$;
CREATE FUNCTION app_private.governance_admin_assignment(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.municipal_user_assignments a WHERE a.id=p_id AND app_private.governance_admin_target(a.user_id))
$$;
REVOKE ALL ON FUNCTION app_private.governance_target_in_city(integer),app_private.governance_admin_target(integer),app_private.governance_admin_assignment(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_admin_target(integer),app_private.governance_admin_assignment(uuid) TO authenticated;
-- Direct table mutations would bypass checks and audit. Existing UI reads
-- grants through SELECT, mutations use the versioned RPCs.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.municipal_user_assignments,public.municipal_assignment_modules,public.municipal_assignment_tasks,public.municipal_assignment_scopes FROM authenticated,anon,PUBLIC;
CREATE POLICY governance_city_assignments ON public.municipal_user_assignments AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.governance_admin_target(user_id));
CREATE POLICY governance_city_modules ON public.municipal_assignment_modules AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.governance_admin_assignment(assignment_id));
CREATE POLICY governance_city_tasks ON public.municipal_assignment_tasks AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.governance_admin_assignment(assignment_id));
CREATE POLICY governance_city_scopes ON public.municipal_assignment_scopes AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.governance_admin_assignment(assignment_id));
CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment(p_assignment_id uuid, p_user_id integer, p_org_unit_id text, p_role_id text, p_module_ids text[], p_active boolean, p_valid_from date, p_valid_until date, p_justification text, p_task_ids text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_assignment_id uuid;
  v_old public.municipal_user_assignments%ROWTYPE;
  v_before jsonb;
  v_after jsonb;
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

  IF NOT app_private.governance_admin_target(p_user_id) THEN
    RAISE EXCEPTION 'Pessoa fora do contexto municipal ou sem vínculo municipal inequívoco' USING ERRCODE='42501';
  END IF;
  IF p_assignment_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.municipal_user_assignments WHERE id=p_assignment_id FOR UPDATE;
    IF NOT FOUND OR v_old.user_id<>p_user_id THEN
      RAISE EXCEPTION 'A atribuição pertence a outra pessoa ou não existe' USING ERRCODE='42501';
    END IF;
    IF v_old.role_id='SYSTEM_ADMIN' AND p_user_id=app_private.current_user_id()
       AND (p_role_id<>'SYSTEM_ADMIN' OR NOT coalesce(p_active,true) OR coalesce(p_valid_from,v_old.valid_from)>current_date OR p_valid_until IS NOT NULL OR p_org_unit_id<>v_old.org_unit_id)
    THEN RAISE EXCEPTION 'Não é permitido retirar a própria administração vigente' USING ERRCODE='42501'; END IF;
    v_before:=jsonb_build_object('assignment',to_jsonb(v_old),
      'module_ids',(SELECT coalesce(jsonb_agg(module_id ORDER BY module_id),'[]') FROM public.municipal_assignment_modules WHERE assignment_id=p_assignment_id),
      'tasks',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY task_id),'[]') FROM public.municipal_assignment_tasks t WHERE assignment_id=p_assignment_id));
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

  -- Revocation is retained in the grant history. A retained grant keeps its
  -- original independent validity; changing lotação or papel requires review.
  UPDATE public.municipal_assignment_tasks SET active=false,updated_at=now(),
    granted_by=v_actor,justification=v_justification
  WHERE assignment_id=v_assignment_id AND active AND
    (NOT(task_id=ANY(v_task_ids)) OR NOT coalesce(p_active,true)
     OR (p_assignment_id IS NOT NULL AND (v_old.org_unit_id,v_old.role_id) IS DISTINCT FROM (p_org_unit_id,p_role_id)));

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
      updated_at = now()
  WHERE NOT municipal_assignment_tasks.active AND EXCLUDED.active;
  v_after:=jsonb_build_object('assignment',(SELECT to_jsonb(a) FROM public.municipal_user_assignments a WHERE id=v_assignment_id),
    'module_ids',to_jsonb(v_module_ids),
    'tasks',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY task_id),'[]') FROM public.municipal_assignment_tasks t WHERE assignment_id=v_assignment_id));

  INSERT INTO public.municipal_access_audit(
    actor_user_id, target_user_id, assignment_id, action, details
  )
  VALUES (
    v_actor,
    p_user_id,
    v_assignment_id,
    'ASSIGNMENT_SAVE',
    jsonb_build_object(
      'municipality_id', app_private.current_municipio_id(), 'before',v_before,'after',v_after,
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

CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment(p_assignment_id uuid, p_user_id integer, p_org_unit_id text, p_role_id text, p_module_ids text[], p_active boolean, p_valid_from date DEFAULT NULL::date, p_valid_until date DEFAULT NULL::date, p_justification text DEFAULT NULL::text)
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
    AND at.active IS TRUE AND EXISTS(SELECT 1 FROM public.municipal_module_tasks t WHERE t.id=at.task_id AND t.module_id=ANY(p_module_ids) AND t.is_active);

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

CREATE OR REPLACE FUNCTION public.municipal_governance_set_user_active(p_user_id integer,p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target public.usuarios%ROWTYPE;
BEGIN
 IF p_active IS NULL OR NOT app_private.governance_admin_target(p_user_id) THEN RAISE EXCEPTION 'Conta fora do contexto municipal' USING ERRCODE='42501'; END IF;
 SELECT * INTO target FROM public.usuarios WHERE id=p_user_id FOR UPDATE;
 IF target.uuid=auth.uid() AND NOT p_active THEN RAISE EXCEPTION 'Não é permitido suspender a própria conta' USING ERRCODE='42501';END IF;
 IF target.ativo IS NOT DISTINCT FROM p_active THEN RETURN;END IF;
 UPDATE public.usuarios SET ativo=p_active,desativado_em=CASE WHEN NOT p_active THEN now() ELSE desativado_em END,
 reativado_em=CASE WHEN p_active THEN now() ELSE reativado_em END,updated_at=now() WHERE id=p_user_id;
 -- Do not reactivate previously revoked assignments or task grants.
 -- A new session is required after either transition.
 INSERT INTO app_private.governance_first_access_control(user_uuid,session_cutoff) VALUES(target.uuid,clock_timestamp())
 ON CONFLICT(user_uuid) DO UPDATE SET session_cutoff=excluded.session_cutoff;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details)
 VALUES(auth.uid(),p_user_id,CASE WHEN p_active THEN 'USER_REACTIVATE' ELSE 'USER_DEACTIVATE' END,
 jsonb_build_object('municipality_id',app_private.current_municipio_id(),'before',jsonb_build_object('active',target.ativo),'after',jsonb_build_object('active',p_active)));
END$$;
CREATE OR REPLACE FUNCTION public.municipal_governance_list_users_v2()
 RETURNS TABLE(user_id integer, uuid uuid, name text, email text, ativo boolean, primeiro_acesso boolean, convite_enviado_em timestamp without time zone, convite_aceito_em timestamp without time zone, perfil_legacy text, assignments jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.uuid, u.nome::text, u.email::text, u.ativo,
         COALESCE(u.primeiro_acesso, false), u.convite_enviado_em, u.convite_aceito_em,
         COALESCE(u.perfil_municipal, u.perfil)::text,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object(
             'id', a.id, 'org_unit_id', a.org_unit_id, 'org_unit_name', ou.name,
             'org_unit_code', ou.code, 'role_id', a.role_id, 'role_label', r.label,
             'active', a.active, 'valid_from', a.valid_from, 'valid_until', a.valid_until,
             'task_ids',COALESCE((SELECT jsonb_agg(at.task_id ORDER BY at.task_id) FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id AND at.active),'[]'::jsonb),
             'module_ids', COALESCE((
               SELECT jsonb_agg(am.module_id ORDER BY am.module_id)
               FROM public.municipal_assignment_modules am WHERE am.assignment_id = a.id
             ), '[]'::jsonb)
           ) ORDER BY a.active DESC, ou.sort_order, ou.name)
           FROM public.municipal_user_assignments a
           JOIN public.municipal_org_units ou ON ou.id = a.org_unit_id
           JOIN public.municipal_roles r ON r.id = a.role_id
           WHERE a.user_id = u.id
         ), '[]'::jsonb)
  FROM public.usuarios u
  WHERE app_private.governance_admin_target(u.id) AND u.uuid IS NOT NULL
    AND COALESCE(u.perfil, '') NOT LIKE 'POSTO%'
    AND NOT EXISTS (
      SELECT 1 FROM public.municipal_user_invite_requests request_row
      WHERE lower(request_row.invitee_email) = lower(u.email)
        AND request_row.status IN ('SENDING', 'PENDING_ADMIN_APPROVAL')
    )
  ORDER BY u.ativo DESC, u.nome NULLS LAST, u.email
  LIMIT 500;
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_governance_list_effective_access()
 RETURNS TABLE(user_id integer, user_uuid uuid, user_name text, user_email text, assignment_id uuid, role_id text, role_label text, org_unit_id text, org_unit_name text, module_id text, module_label text, module_is_ready boolean, valid_from date, valid_until date, scopes jsonb, task_ids jsonb)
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
  WHERE app_private.governance_admin_target(u.id) AND u.primeiro_acesso IS NOT TRUE AND m.is_ready AND public.municipal_role_module_compatible(a.role_id,m.id) AND u.uuid IS NOT NULL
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

CREATE OR REPLACE FUNCTION public.municipal_governance_save_assignment_scope(p_assignment_id uuid, p_scope_type text, p_scope_key text, p_justification text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_scope_type text := NULLIF(btrim(p_scope_type), '');
  v_scope_key text := NULLIF(btrim(p_scope_key), '');
  v_user_id integer;
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;
  IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN RAISE EXCEPTION 'Atribuição fora do município' USING ERRCODE='42501';END IF;
  IF p_assignment_id IS NULL OR v_scope_type IS NULL OR v_scope_key IS NULL THEN
    RAISE EXCEPTION 'Atribuição, tipo e chave do escopo são obrigatórios';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipal_user_assignments WHERE id = p_assignment_id) THEN
    RAISE EXCEPTION 'A atribuição não foi encontrada';
  END IF;

  SELECT a.user_id INTO v_user_id
  FROM public.municipal_user_assignments a
  WHERE a.id = p_assignment_id;

  INSERT INTO public.municipal_assignment_scopes(assignment_id, scope_type, scope_key)
  VALUES (p_assignment_id, v_scope_type, v_scope_key)
  ON CONFLICT (assignment_id, scope_type, scope_key) DO NOTHING;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, assignment_id, action, details)
  VALUES (
    v_actor, v_user_id, p_assignment_id, 'SCOPE_SAVE',
    jsonb_build_object('scope_type', v_scope_type, 'scope_key', v_scope_key, 'justification', NULLIF(btrim(p_justification), ''))
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_governance_delete_assignment_scope(p_assignment_id uuid, p_scope_type text, p_scope_key text, p_justification text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_user_id integer;
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN RAISE EXCEPTION 'Atribuição fora do município' USING ERRCODE='42501';END IF;
  SELECT a.user_id INTO v_user_id
  FROM public.municipal_user_assignments a
  WHERE a.id = p_assignment_id;

  DELETE FROM public.municipal_assignment_scopes
  WHERE assignment_id = p_assignment_id
    AND scope_type = p_scope_type
    AND scope_key = p_scope_key;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, assignment_id, action, details)
  VALUES (
    v_actor, v_user_id, p_assignment_id, 'SCOPE_DELETE',
    jsonb_build_object('scope_type', p_scope_type, 'scope_key', p_scope_key, 'justification', NULLIF(btrim(p_justification), ''))
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_governance_list_assignment_scopes()
 RETURNS TABLE(assignment_id uuid, scope_type text, scope_key text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT s.assignment_id, s.scope_type, s.scope_key
  FROM public.municipal_assignment_scopes s
  WHERE app_private.governance_admin_assignment(s.assignment_id)
  ORDER BY s.assignment_id, s.scope_type, s.scope_key;
END;
$function$;

CREATE OR REPLACE FUNCTION public.municipal_governance_list_audit(p_search text DEFAULT NULL::text)
 RETURNS TABLE(id bigint, action text, created_at timestamp with time zone, actor_name text, actor_email text, target_name text, target_email text, assignment_id uuid, details jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH events AS (
    SELECT
      audit.id,
      audit.action,
      audit.created_at,
      actor.nome::text AS actor_name,
      actor.email::text AS actor_email,
      target.nome::text AS target_name,
      target.email::text AS target_email,
      audit.assignment_id,
      audit.details
    FROM public.municipal_access_audit audit
    LEFT JOIN public.usuarios actor ON actor.uuid = audit.actor_user_id
    LEFT JOIN public.usuarios target ON target.id = audit.target_user_id
    WHERE (audit.target_user_id IS NOT NULL AND app_private.governance_admin_target(audit.target_user_id))
      OR (audit.target_user_id IS NULL AND audit.details->>'municipality_id'=app_private.current_municipio_id()::text)

    UNION ALL

    SELECT
      -canonical.id AS id,
      canonical.operacao AS action,
      canonical.ocorrido_em AS created_at,
      actor.nome::text AS actor_name,
      actor.email::text AS actor_email,
      target.nome::text AS target_name,
      target.email::text AS target_email,
      NULLIF(canonical.metadados->>'assignment_id', '')::uuid AS assignment_id,
      COALESCE(canonical.metadados->'details', '{}'::jsonb) || jsonb_build_object(
        'before', canonical.registro_anterior,
        'after', canonical.registro_novo,
        'municipality_id', canonical.municipio_id,
        'canonical', true
      ) AS details
    FROM public.auditoria_eventos canonical
    LEFT JOIN public.usuarios actor ON actor.uuid = canonical.ator_uuid
    LEFT JOIN public.usuarios target ON target.id = NULLIF(canonical.metadados->>'target_user_id', '')::integer
    WHERE canonical.entidade IN ('municipal_user_invite_requests', 'municipal_user_assignments', 'usuarios', 'municipal_access_audit')
      AND canonical.origem = 'municipal_governance' AND canonical.municipio_id=app_private.current_municipio_id()
  )
  SELECT events.id, events.action, events.created_at, events.actor_name, events.actor_email,
         events.target_name, events.target_email, events.assignment_id, events.details
  FROM events
  WHERE p_search IS NULL OR p_search = ''
     OR events.action ILIKE '%' || p_search || '%'
     OR COALESCE(events.actor_name, '') ILIKE '%' || p_search || '%'
     OR COALESCE(events.target_name, '') ILIKE '%' || p_search || '%'
     OR COALESCE(events.target_email, '') ILIKE '%' || p_search || '%'
     OR events.details::text ILIKE '%' || p_search || '%'
  ORDER BY events.created_at DESC, events.id DESC
  LIMIT 300;
END;
$function$;

CREATE POLICY governance_city_audit ON public.municipal_access_audit AS RESTRICTIVE FOR SELECT TO authenticated USING(app_private.governance_admin_target(target_user_id) OR (target_user_id IS NULL AND details->>'municipality_id'=app_private.current_municipio_id()::text));
COMMIT;

