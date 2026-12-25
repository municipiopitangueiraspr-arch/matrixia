-- Correção incremental de disponibilidade de módulos e superfícies legadas.
BEGIN;
-- Serializar alterações administrativas capazes de remover o último acesso.
-- Revalidar ator depois da trava: dois administradores não podem suspender/
-- encerrar reciprocamente seus acessos com a autorização da leitura anterior.
CREATE FUNCTION app_private.governance_lock_administrative_lifecycle() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(20261225,81);
 -- A conta e os papéis do próprio ator precisam continuar vigentes. Locks
 -- de linha também tornam uma alteração concorrente visível ou causam retry
 -- de serialização se a transação usa snapshot mais antigo.
 PERFORM 1 FROM public.usuarios WHERE uuid=auth.uid() FOR UPDATE;
 PERFORM 1 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id
 WHERE u.uuid=auth.uid() AND a.role_id='SYSTEM_ADMIN' FOR UPDATE OF a;
 IF NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'A administração não está mais vigente; atualize sua sessão' USING ERRCODE='42501';END IF;
END$$;
REVOKE ALL ON FUNCTION app_private.governance_lock_administrative_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.municipal_user_has_module(p_module_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module_id AND is_ready IS TRUE) AND (public.municipal_governance_is_admin() OR EXISTS(
 SELECT 1 FROM public.municipal_assignment_modules am
 JOIN public.municipal_user_assignments a ON a.id=am.assignment_id
 JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 JOIN public.municipal_modules m ON m.id=am.module_id
 WHERE u.uuid=auth.uid() AND u.ativo IS TRUE AND am.module_id=p_module_id
 AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
 AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until,current_date)))
$$;
CREATE OR REPLACE FUNCTION public.municipal_user_has_task(p_task_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND EXISTS(SELECT 1 FROM public.municipal_module_tasks t JOIN public.municipal_modules m ON m.id=t.module_id AND m.is_ready IS TRUE WHERE t.id=p_task_id AND t.is_active IS TRUE) AND (public.municipal_governance_is_admin() OR EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id
 JOIN public.municipal_module_tasks t ON t.id=p_task_id AND t.module_id=am.module_id AND t.is_active
 JOIN public.municipal_assignment_tasks at ON at.assignment_id=a.id AND at.task_id=t.id
 WHERE u.uuid=auth.uid() AND u.ativo AND a.active AND r.is_active AND o.is_active AND at.active
 AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until,current_date)
 AND current_date BETWEEN COALESCE(at.valid_from,a.valid_from) AND COALESCE(at.valid_until,current_date)))
$$;

CREATE OR REPLACE FUNCTION app_private.governance_explicit_module(p_modules text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND app_private.current_municipio_id() IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id
 JOIN public.municipal_modules m ON m.id=am.module_id AND m.is_ready IS TRUE
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active
 WHERE a.user_id=app_private.current_user_id() AND a.active
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
 AND am.module_id=ANY(p_modules) AND public.municipal_role_module_compatible(a.role_id,am.module_id))
$$;
-- Encerrar é uma revogação, não exclusão física. Preservar a atribuição,
-- escopo e histórico de concessões; não permitir atuação fora do município.
CREATE OR REPLACE FUNCTION public.municipal_governance_delete_assignment(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target public.municipal_user_assignments%ROWTYPE;
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_assignment(p_assignment_id) THEN RAISE EXCEPTION 'Atribuição fora do contexto municipal' USING ERRCODE='42501'; END IF;
 SELECT * INTO target FROM public.municipal_user_assignments WHERE id=p_assignment_id FOR UPDATE;
 IF target.id IS NULL OR NOT app_private.governance_admin_target(target.user_id) THEN RAISE EXCEPTION 'Atribuição indisponível' USING ERRCODE='42501'; END IF;
 IF target.role_id='SYSTEM_ADMIN' AND target.user_id=app_private.current_user_id() AND target.active THEN
  RAISE EXCEPTION 'Não é permitido encerrar sua própria atribuição administrativa' USING ERRCODE='42501';
 END IF;
 IF target.active IS NOT TRUE THEN RETURN; END IF;
 UPDATE public.municipal_user_assignments SET active=false,updated_at=now() WHERE id=target.id;
 UPDATE public.municipal_assignment_tasks SET active=false,updated_at=now(),granted_by=auth.uid(),justification='Encerramento da atribuição' WHERE assignment_id=target.id AND active;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),target.user_id,target.id,'ASSIGNMENT_END',jsonb_build_object('municipality_id',app_private.current_municipio_id(),'before',to_jsonb(target),'after',jsonb_build_object('active',false)));
END $$;
CREATE OR REPLACE FUNCTION public.municipal_governance_save_user_assignments(p_user_id integer, p_profile text, p_secretariat_ids text[], p_module_ids text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF;
 IF NOT app_private.governance_admin_target(p_user_id) THEN RAISE EXCEPTION 'Pessoa fora do contexto municipal' USING ERRCODE='42501'; END IF;
 IF p_profile IS NULL OR p_profile NOT IN ('ADMIN','PREFEITO','SECRETARIO','ADMINISTRATIVO') THEN RAISE EXCEPTION 'Perfil municipal inválido'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_user_id AND uuid IS NOT NULL AND ativo IS TRUE AND COALESCE(perfil,'') NOT LIKE 'POSTO\_%' ESCAPE E'\\') THEN RAISE EXCEPTION 'Usuário municipal não encontrado'; END IF;
 IF EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_user_id AND perfil='ADMIN' AND ativo IS TRUE) AND p_profile<>'ADMIN' THEN RAISE EXCEPTION 'O administrador ativo existente permanece administrador nesta etapa'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(COALESCE(p_secretariat_ids,'{}'::text[])) AS selected(secretariat_id) WHERE NOT EXISTS(SELECT 1 FROM public.municipal_secretariats s WHERE s.id=selected.secretariat_id)) THEN RAISE EXCEPTION 'Secretaria inválida'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(COALESCE(p_module_ids,'{}'::text[])) AS selected(module_id) WHERE NOT EXISTS(SELECT 1 FROM public.municipal_modules m WHERE m.id=selected.module_id)) THEN RAISE EXCEPTION 'Módulo inválido'; END IF;
 UPDATE public.usuarios SET perfil_municipal=p_profile WHERE id=p_user_id;
 DELETE FROM public.municipal_user_secretariats WHERE user_id=p_user_id;
 DELETE FROM public.municipal_user_modules WHERE user_id=p_user_id;
 INSERT INTO public.municipal_user_secretariats(user_id,secretariat_id) SELECT p_user_id,selected.secretariat_id FROM unnest(COALESCE(p_secretariat_ids,'{}'::text[])) AS selected(secretariat_id) ON CONFLICT DO NOTHING;
 INSERT INTO public.municipal_user_modules(user_id,module_id) SELECT p_user_id,selected.module_id FROM unnest(COALESCE(p_module_ids,'{}'::text[])) AS selected(module_id) ON CONFLICT DO NOTHING;
END $function$;
CREATE OR REPLACE FUNCTION public.municipal_governance_save_org_unit(p_id text, p_parent_id text, p_code text, p_name text, p_unit_type text, p_description text, p_sort_order integer, p_is_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$ BEGIN PERFORM app_private.governance_lock_administrative_lifecycle(); IF NOT public.municipal_governance_is_admin() THEN RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE='42501'; END IF; IF nullif(btrim(p_id),'') IS NULL OR nullif(btrim(p_code),'') IS NULL OR nullif(btrim(p_name),'') IS NULL THEN RAISE EXCEPTION 'Código e nome da unidade são obrigatórios'; END IF; IF p_is_active IS FALSE AND EXISTS(SELECT 1 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id WHERE a.role_id='SYSTEM_ADMIN' AND a.active AND u.ativo AND a.org_unit_id=lower(btrim(p_id)) AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)) THEN RAISE EXCEPTION 'Transfira a atribuição de administrador vigente antes de inativar a unidade' USING ERRCODE='42501'; END IF; IF p_parent_id IS NOT NULL AND EXISTS(WITH RECURSIVE ancestors(id,parent_id) AS (SELECT id,parent_id FROM public.municipal_org_units WHERE id=p_parent_id UNION SELECT u.id,u.parent_id FROM public.municipal_org_units u JOIN ancestors a ON u.id=a.parent_id) SELECT 1 FROM ancestors WHERE id=lower(btrim(p_id))) THEN RAISE EXCEPTION 'A hierarquia organizacional não pode conter ciclos' USING ERRCODE='23514'; END IF; IF p_parent_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.municipal_org_units WHERE id=p_parent_id) THEN RAISE EXCEPTION 'Unidade superior não encontrada'; END IF; IF p_unit_type NOT IN ('MUNICIPIO','ORGAO','SECRETARIA','DEPARTAMENTO','DIVISAO','ASSESSORIA','COMISSAO','UNIDADE') THEN RAISE EXCEPTION 'Tipo de unidade inválido'; END IF; INSERT INTO public.municipal_org_units(id,parent_id,code,name,unit_type,description,sort_order,is_active,updated_at) VALUES(lower(btrim(p_id)),p_parent_id,btrim(p_code),btrim(p_name),p_unit_type,coalesce(btrim(p_description),''),coalesce(p_sort_order,0),coalesce(p_is_active,true),now()) ON CONFLICT(id) DO UPDATE SET parent_id=EXCLUDED.parent_id,code=EXCLUDED.code,name=EXCLUDED.name,unit_type=EXCLUDED.unit_type,description=EXCLUDED.description,sort_order=EXCLUDED.sort_order,is_active=EXCLUDED.is_active,updated_at=now(); INSERT INTO public.municipal_access_audit(actor_user_id,action,details) VALUES(auth.uid(),'ORG_UNIT_SAVE',jsonb_build_object('id',p_id,'name',p_name,'active',p_is_active)); END $function$;
CREATE OR REPLACE FUNCTION app_private.governance_scoped_task_context(p_module text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_assignments jsonb; v_catalog jsonb;
BEGIN
 IF NOT app_private.governance_identity_ready() OR app_private.current_municipio_id() IS NULL
 OR NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module)
 THEN RAISE EXCEPTION 'Contexto de acesso inválido' USING ERRCODE='42501'; END IF;
 IF NOT public.municipal_governance_is_admin() AND NOT EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=p_module
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active AND o.unit_type='SECRETARIA'
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 WHERE a.user_id=app_private.current_user_id() AND a.active AND a.role_id='UNIT_MANAGER'
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
 THEN RAISE EXCEPTION 'Sem atribuição de gestão neste módulo' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'label',t.label,'description',t.description,
 'surface',t.surface,'group',t.task_group,'active',t.is_active) ORDER BY t.sort_order,t.id),'[]'::jsonb)
 INTO v_catalog FROM public.municipal_module_tasks t WHERE t.module_id=p_module;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'user_id',u.id,'name',coalesce(u.nome,u.email),
 'email',u.email,'unit',o.name,'role',r.label,'pending_first_access',u.primeiro_acesso IS TRUE,
 'task_ids',coalesce((SELECT jsonb_agg(at.task_id ORDER BY at.task_id) FROM public.municipal_assignment_tasks at
 JOIN public.municipal_module_tasks t ON t.id=at.task_id AND t.module_id=p_module AND t.is_active
 WHERE at.assignment_id=a.id AND at.active AND (at.valid_until IS NULL OR at.valid_until>=current_date)),'[]'::jsonb))
 ORDER BY u.nome,u.id,a.id),'[]'::jsonb) INTO v_assignments
 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 WHERE app_private.governance_manages_assignment(a.id,p_module);
 RETURN jsonb_build_object('module_id',p_module,'module_ready',(SELECT is_ready FROM public.municipal_modules WHERE id=p_module),'catalog',v_catalog,'assignments',v_assignments);
END $$;

CREATE OR REPLACE FUNCTION app_private.governance_save_scoped_tasks(p_assignment uuid,p_module text,p_task_ids text[],p_justification text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target integer; v_before jsonb; v_after jsonb; v_ids text[];
BEGIN
 IF p_task_ids IS NULL OR cardinality(p_task_ids)>500 OR length(btrim(coalesce(p_justification,''))) NOT BETWEEN 3 AND 400
 THEN RAISE EXCEPTION 'Informe as tarefas e a justificativa' USING ERRCODE='22023'; END IF;
 SELECT user_id INTO v_target FROM public.municipal_user_assignments WHERE id=p_assignment FOR UPDATE;
 IF NOT FOUND OR NOT app_private.governance_manages_assignment(p_assignment,p_module)
 THEN RAISE EXCEPTION 'Atribuição ou módulo fora do seu escopo' USING ERRCODE='42501'; END IF;
 SELECT coalesce(array_agg(DISTINCT x ORDER BY x),'{}') INTO v_ids FROM unnest(p_task_ids) x;
 IF cardinality(v_ids)<>cardinality(p_task_ids) OR EXISTS(SELECT 1 FROM unnest(v_ids) x WHERE x IS NULL OR NOT EXISTS(
 SELECT 1 FROM public.municipal_module_tasks t WHERE t.id=x AND t.module_id=p_module AND t.is_active))
 THEN RAISE EXCEPTION 'Há tarefas indisponíveis ou de outro módulo' USING ERRCODE='23514'; END IF;
 -- Administração pode remover concessões de módulo indisponível, mas nunca
 -- criar/reativar novas concessões até restaurar a disponibilidade.
 IF NOT EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module AND is_ready IS TRUE)
 AND EXISTS(SELECT 1 FROM unnest(v_ids) x WHERE NOT EXISTS(
 SELECT 1 FROM public.municipal_assignment_tasks at
 WHERE at.assignment_id=p_assignment AND at.task_id=x AND at.active
 AND (at.valid_until IS NULL OR at.valid_until>=current_date)))
 THEN RAISE EXCEPTION 'Módulo indisponível: permitido somente manter ou revogar concessões existentes' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(at) ORDER BY at.task_id),'[]'::jsonb) INTO v_before
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment AND t.module_id=p_module;
 -- Revoga somente neste módulo; mantém as concessões dos outros módulos.
 UPDATE public.municipal_assignment_tasks at SET active=false,updated_at=clock_timestamp(),
 granted_by=auth.uid(),justification=btrim(p_justification)
 FROM public.municipal_module_tasks t WHERE t.id=at.task_id AND t.module_id=p_module
 AND at.assignment_id=p_assignment AND at.active AND NOT(at.task_id=ANY(v_ids));
 INSERT INTO public.municipal_assignment_tasks(assignment_id,task_id,active,valid_from,valid_until,justification,granted_by)
 SELECT p_assignment,x,true,current_date,NULL,btrim(p_justification),auth.uid() FROM unnest(v_ids) x
 ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true,valid_from=current_date,valid_until=NULL,
 justification=excluded.justification,granted_by=excluded.granted_by,updated_at=clock_timestamp()
 -- Concessão mantida não perde sua validade ou data; só reativa vencidas/inativas.
 WHERE NOT municipal_assignment_tasks.active OR municipal_assignment_tasks.valid_until<current_date;
 SELECT coalesce(jsonb_agg(to_jsonb(at) ORDER BY at.task_id),'[]'::jsonb) INTO v_after
 FROM public.municipal_assignment_tasks at JOIN public.municipal_module_tasks t ON t.id=at.task_id
 WHERE at.assignment_id=p_assignment AND t.module_id=p_module;
 IF v_before IS DISTINCT FROM v_after THEN
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(auth.uid(),v_target,p_assignment,'SCOPED_TASK_GRANTS',jsonb_build_object('municipality_id',app_private.current_municipio_id(),
 'module_id',p_module,'justification',btrim(p_justification),'before',v_before,'after',v_after));
 END IF;
 RETURN jsonb_build_object('assignment_id',p_assignment,'module_id',p_module,'task_ids',to_jsonb(v_ids));
END $$;
CREATE OR REPLACE FUNCTION public.municipal_governance_get_my_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_user public.usuarios%ROWTYPE;
  v_admin boolean := false;
  v_count integer := 0;
  v_assignments jsonb := '[]'::jsonb;
  v_modules jsonb := '[]'::jsonb;
  v_permissions jsonb := '[]'::jsonb;
  v_acs jsonb := NULL;
  v_invite_status text;
  v_initial_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('status', 'pending-assignment', 'user', NULL, 'is_administrator', false, 'assignments', '[]'::jsonb, 'module_ids', '[]'::jsonb, 'permission_ids', '[]'::jsonb, 'acs', NULL);
  END IF;
  SELECT u.* INTO v_user FROM public.usuarios u WHERE u.uuid = auth.uid() LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'pending-assignment', 'user', NULL, 'is_administrator', false, 'assignments', '[]'::jsonb, 'module_ids', '[]'::jsonb, 'permission_ids', '[]'::jsonb, 'acs', NULL);
  END IF;
  SELECT request_row.status INTO v_invite_status
  FROM public.municipal_user_invite_requests request_row
  WHERE request_row.invited_user_id = v_user.id OR lower(request_row.invitee_email) = lower(v_user.email)
  ORDER BY request_row.requested_at DESC
  LIMIT 1;
  IF v_invite_status IN ('SENDING', 'PENDING_ADMIN_APPROVAL') THEN
    v_initial_status := 'pending-approval';
  ELSIF v_user.ativo IS NOT TRUE THEN
    v_initial_status := CASE WHEN v_invite_status = 'REJECTED' THEN 'invite-rejected' ELSE 'inactive' END;
  END IF;
  IF v_initial_status IS NULL AND NOT app_private.governance_identity_ready() THEN
    v_initial_status := 'pending-assignment';
  END IF;
  IF v_initial_status IS NOT NULL THEN
    RETURN jsonb_build_object('status', v_initial_status,
      'user', jsonb_build_object('id', v_user.id, 'auth_user_id', v_user.uuid,
        'name', COALESCE(v_user.nome, ''), 'email', v_user.email,
        'avatar_url', v_user.foto_url, 'first_access_pending', COALESCE(v_user.primeiro_acesso, false)),
      'is_administrator', false, 'assignments', '[]'::jsonb,
      'module_ids', '[]'::jsonb, 'permission_ids', '[]'::jsonb, 'acs', NULL);
  END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.municipal_user_assignments a
    JOIN public.municipal_roles r ON r.id = a.role_id
    JOIN public.municipal_org_units o ON o.id = a.org_unit_id
    WHERE a.user_id = v_user.id AND a.active IS TRUE AND r.id = 'SYSTEM_ADMIN'
      AND r.is_active IS TRUE AND o.is_active IS TRUE
      AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date)
  ) INTO v_admin;
  SELECT count(*) INTO v_count
  FROM public.municipal_user_assignments a
  JOIN public.municipal_roles r ON r.id = a.role_id
  JOIN public.municipal_org_units o ON o.id = a.org_unit_id
  WHERE a.user_id = v_user.id AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
    AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date);
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', a.id, 'org_unit_id', o.id, 'org_unit_name', o.name,
    'role_id', r.id, 'role_label', r.label,
    'module_ids', COALESCE((
      SELECT jsonb_agg(am.module_id ORDER BY am.module_id)
      FROM public.municipal_assignment_modules am
      JOIN public.municipal_modules m ON m.id = am.module_id AND m.is_ready IS TRUE
      WHERE am.assignment_id = a.id
    ), '[]'::jsonb),
    'scopes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('type', s.scope_type, 'key', s.scope_key) ORDER BY s.scope_type, s.scope_key)
      FROM public.municipal_assignment_scopes s WHERE s.assignment_id = a.id
    ), '[]'::jsonb)
  ) ORDER BY o.sort_order, o.name), '[]'::jsonb)
  INTO v_assignments
  FROM public.municipal_user_assignments a
  JOIN public.municipal_roles r ON r.id = a.role_id
  JOIN public.municipal_org_units o ON o.id = a.org_unit_id
  WHERE a.user_id = v_user.id AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
    AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date);
  IF v_admin THEN
    SELECT COALESCE(jsonb_agg(m.id ORDER BY m.sort_order, m.id), '[]'::jsonb) INTO v_modules FROM public.municipal_modules m WHERE m.is_ready IS TRUE;
    SELECT COALESCE(jsonb_agg(p.id ORDER BY p.id), '[]'::jsonb) INTO v_permissions FROM public.municipal_permissions p;
  ELSE
    SELECT COALESCE(jsonb_agg(DISTINCT am.module_id ORDER BY am.module_id), '[]'::jsonb)
    INTO v_modules
    FROM public.municipal_assignment_modules am
    JOIN public.municipal_user_assignments a ON a.id = am.assignment_id
    JOIN public.municipal_roles r ON r.id = a.role_id
    JOIN public.municipal_org_units o ON o.id = a.org_unit_id
    JOIN public.municipal_modules m ON m.id = am.module_id AND m.is_ready IS TRUE
    WHERE a.user_id = v_user.id AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
      AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date);
    SELECT COALESCE(jsonb_agg(DISTINCT rp.permission_id ORDER BY rp.permission_id), '[]'::jsonb)
    INTO v_permissions
    FROM public.municipal_role_permissions rp
    JOIN public.municipal_user_assignments a ON a.role_id = rp.role_id
    JOIN public.municipal_roles r ON r.id = a.role_id
    JOIN public.municipal_org_units o ON o.id = a.org_unit_id
    WHERE a.user_id = v_user.id AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
      AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until, current_date);
  END IF;
  SELECT jsonb_build_object('id', acs.id, 'full_name', acs.full_name, 'active', acs.active)
  INTO v_acs
  FROM public.health_professionals acs
  JOIN public.usuarios u ON u.id = acs.user_id
  JOIN public.health_professional_assignments assignment ON assignment.professional_id = acs.id
  WHERE u.uuid = auth.uid() AND u.ativo IS TRUE AND acs.professional_category = 'ACS'
    AND acs.active IS TRUE AND assignment.role_id = 'ACS' AND assignment.active IS TRUE
    AND current_date >= assignment.valid_from
    AND (assignment.valid_until IS NULL OR current_date <= assignment.valid_until)
  ORDER BY assignment.valid_from DESC, assignment.created_at DESC
  LIMIT 1;
  RETURN jsonb_build_object('status', CASE WHEN v_count = 0 THEN 'pending-assignment' ELSE 'ready' END,
    'user', jsonb_build_object('id', v_user.id, 'auth_user_id', v_user.uuid,
      'name', COALESCE(v_user.nome, ''), 'email', v_user.email,
      'avatar_url', v_user.foto_url, 'first_access_pending', COALESCE(v_user.primeiro_acesso, false)),
    'is_administrator', v_admin, 'assignments', v_assignments,
    'module_ids', v_modules, 'permission_ids', v_permissions, 'acs', v_acs);
END;
$function$;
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
  PERFORM app_private.governance_lock_administrative_lifecycle();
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

CREATE OR REPLACE FUNCTION public.municipal_governance_set_user_active(p_user_id integer, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE target public.usuarios%ROWTYPE;
BEGIN
  PERFORM app_private.governance_lock_administrative_lifecycle();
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
END$function$;

COMMIT;
