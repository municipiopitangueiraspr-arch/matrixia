-- Pedido delegado não cria identidade nem envia e-mail. Somente aprovação
-- administrativa, após reserva atômica, autoriza a chamada externa ao Auth.
BEGIN;
ALTER TABLE public.municipal_user_invite_requests ADD COLUMN governance_municipio_id uuid REFERENCES public.municipios(id);
-- NULL identifica exclusivamente os pedidos anteriores à implantação.
CREATE FUNCTION app_private.governance_invite_municipio(p_request uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(r.governance_municipio_id,app_private.governance_municipio_for_actor(r.requested_by))
 FROM public.municipal_user_invite_requests r WHERE r.id=p_request
$$;
CREATE FUNCTION app_private.governance_invite_manage_units(p_actor uuid,p_module text)
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE units(id) AS (
  SELECT a.org_unit_id FROM public.usuarios u JOIN public.municipal_user_assignments a ON a.user_id=u.id
  JOIN public.municipal_roles mr ON mr.id=a.role_id AND mr.is_active
  JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id=p_module
  JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active AND o.unit_type='SECRETARIA'
  WHERE u.uuid=p_actor AND u.ativo AND u.primeiro_acesso IS NOT TRUE AND a.active AND a.role_id='UNIT_MANAGER'
  AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
  AND app_private.governance_municipio_for_actor(p_actor) IS NOT NULL
  UNION SELECT o.id FROM public.municipal_org_units o JOIN units p ON p.id=o.parent_id WHERE o.is_active
 )
 SELECT id FROM units
$$;
CREATE FUNCTION app_private.governance_invite_can_request(p_actor uuid,p_module text,p_unit text,p_role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_role NOT IN ('SYSTEM_ADMIN','UNIT_MANAGER','GOVERNANCE_ADMIN','EXECUTIVE_VIEW')
 AND public.municipal_module_access_role_grantable(p_module,p_role)
 AND public.municipal_role_module_compatible(p_role,p_module)
 AND p_unit IN(SELECT app_private.governance_invite_manage_units(p_actor,p_module))
$$;
CREATE FUNCTION app_private.governance_assert_invite_admin(p_request uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app_private.governance_identity_ready() OR NOT public.municipal_governance_is_admin()
 OR app_private.current_municipio_id() IS NULL
 OR app_private.governance_invite_municipio(p_request) IS DISTINCT FROM app_private.current_municipio_id()
 THEN RAISE EXCEPTION 'Pedido fora do escopo administrativo' USING ERRCODE='42501'; END IF;
END $$;
-- Listagem própria do secretário, sem dados de outros solicitantes.
CREATE FUNCTION app_private.governance_delegate_context(p_module text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); m uuid:=app_private.current_municipio_id();
BEGIN
 IF NOT app_private.governance_identity_ready() OR m IS NULL OR m IS DISTINCT FROM app_private.governance_municipio_for_actor(actor)
 OR NOT EXISTS(SELECT 1 FROM app_private.governance_invite_manage_units(actor,p_module))
 THEN RAISE EXCEPTION 'Gestão da secretaria obrigatória' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'units',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) ORDER BY o.name)
 FROM public.municipal_org_units o WHERE o.id IN(SELECT app_private.governance_invite_manage_units(actor,p_module))),'[]'::jsonb),
 'roles',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) ORDER BY r.label)
 FROM public.municipal_roles r WHERE r.is_active AND r.id NOT IN ('SYSTEM_ADMIN','UNIT_MANAGER','GOVERNANCE_ADMIN','EXECUTIVE_VIEW') AND public.municipal_module_access_role_grantable(p_module,r.id)),'[]'::jsonb),
 'requests',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.requested_at DESC) FROM
 (SELECT q.id,q.invitee_name,q.invitee_email,q.status,q.requested_at,q.invitation_sent_at FROM public.municipal_user_invite_requests q
 WHERE q.requested_by=actor AND app_private.governance_invite_municipio(q.id)=m
 AND EXISTS(SELECT 1 FROM public.municipal_user_invite_request_access a WHERE a.request_id=q.id AND a.module_id=p_module)
 ORDER BY q.requested_at DESC LIMIT 100)x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.municipal_governance_delegate_context(p_module_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.governance_delegate_context(p_module_id) $$;
-- Reserva de provisionamento com o mesmo ID do pedido: bloqueio concorrente
-- e snapshot de dados; nenhuma informação da interface redefine a solicitação.
CREATE FUNCTION app_private.governance_approve_delegate_begin(p_request uuid,p_actor uuid,p_municipio uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q public.municipal_user_invite_requests%ROWTYPE; mods text[]; tasks text[]; secs text[]; unit_id text; role_id text; n integer;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO q FROM public.municipal_user_invite_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR q.governance_municipio_id IS DISTINCT FROM p_municipio THEN RAISE EXCEPTION 'Pedido indisponível' USING ERRCODE='42501'; END IF;
 IF q.status='APPROVED' THEN RETURN jsonb_build_object('status','APPROVED','idempotent',true); END IF;
 IF q.status<>'PENDING_ADMIN_APPROVAL' OR q.invited_auth_user_id IS NOT NULL OR q.invited_user_id IS NOT NULL
 THEN RAISE EXCEPTION 'Pedido não disponível para envio' USING ERRCODE='40001'; END IF;
 IF app_private.governance_municipio_for_actor(q.requested_by) IS DISTINCT FROM p_municipio THEN RAISE EXCEPTION 'Solicitante sem vínculo vigente' USING ERRCODE='42501'; END IF;
 SELECT array_agg(a.module_id ORDER BY a.module_id),min(a.org_unit_id),min(a.role_id),count(DISTINCT (a.role_id,a.org_unit_id))
 INTO mods,unit_id,role_id,n FROM public.municipal_user_invite_request_access a WHERE a.request_id=q.id;
 IF n<>1 OR mods IS NULL OR EXISTS(SELECT 1 FROM public.municipal_user_invite_request_access a WHERE a.request_id=q.id
 AND (a.valid_until IS NOT NULL OR NOT app_private.governance_invite_can_request(q.requested_by,a.module_id,a.org_unit_id,a.role_id)))
 THEN RAISE EXCEPTION 'Escopo solicitado deixou de ser válido' USING ERRCODE='42501'; END IF;
 SELECT coalesce(array_agg(t.task_id ORDER BY t.task_id),'{}'::text[]) INTO tasks FROM public.municipal_user_invite_request_tasks t WHERE t.request_id=q.id AND t.active;
 IF EXISTS(SELECT 1 FROM unnest(tasks) t LEFT JOIN public.municipal_module_tasks mt ON mt.id=t
 WHERE mt.id IS NULL OR mt.is_active IS NOT TRUE OR NOT(mt.module_id=ANY(mods))) THEN RAISE EXCEPTION 'Tarefas inválidas' USING ERRCODE='22023'; END IF;
 -- Somente a interseção do vínculo institucional legado do solicitante com
 -- os módulos pedidos; o vínculo canônico por unidade/papel é independente.
 SELECT coalesce(array_agg(DISTINCT us.secretariat_id ORDER BY us.secretariat_id),'{}'::text[]) INTO secs
 FROM public.usuarios u JOIN public.municipal_user_secretariats us ON us.user_id=u.id
 JOIN public.municipal_secretariat_modules sm ON sm.secretariat_id=us.secretariat_id AND sm.module_id=ANY(mods)
 JOIN public.municipal_secretariats s ON s.id=us.secretariat_id AND s.is_active
 WHERE u.uuid=q.requested_by;
 PERFORM app_private.governance_prepare_provision(q.id,p_actor,p_municipio,q.invitee_email,'CONVITE',q.invitee_name,'ADMINISTRATIVO',secs,mods,unit_id,role_id,tasks);
 UPDATE public.municipal_user_invite_requests SET status='SENDING',reviewed_by=p_actor,reviewed_at=clock_timestamp() WHERE id=q.id;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details) VALUES(p_actor,NULL,'INVITE_REQUEST_APPROVAL_STARTED',jsonb_build_object('request_id',q.id,'municipality_id',p_municipio));
 RETURN jsonb_build_object('status','SENDING','request_id',q.id,'email',q.invitee_email,'name',q.invitee_name);
END $$;
CREATE FUNCTION app_private.governance_approve_delegate_finish(p_request uuid,p_actor uuid,p_municipio uuid,p_auth_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request AND municipio_id=p_municipio FOR UPDATE;
 IF NOT FOUND OR q.actor_uid<>p_actor OR NOT EXISTS(SELECT 1 FROM public.municipal_user_invite_requests r WHERE r.id=q.id AND r.governance_municipio_id=p_municipio AND r.status='SENDING')
 THEN RAISE EXCEPTION 'Reserva de aprovação indisponível' USING ERRCODE='42501'; END IF;
 RETURN app_private.governance_finalize_provision(q.id,p_auth_user,q.name,q.profile,q.secretariat_ids,q.module_ids,q.org_unit_id,q.role_id,q.task_ids);
END $$;
-- Finalização normal ou recuperação da fila de credenciais conclui o pedido
-- na MESMA transação. Liberação comprovada sem Auth reabre para decisão.
CREATE FUNCTION app_private.governance_delegate_provision_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_user integer; v_assignment uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE public.municipal_user_invite_requests SET status='PENDING_ADMIN_APPROVAL',reviewed_by=NULL,reviewed_at=NULL
  WHERE id=OLD.id AND governance_municipio_id=OLD.municipio_id AND status='SENDING' AND invited_auth_user_id IS NULL;
  RETURN OLD;
 END IF;
 IF OLD.finalized_at IS NOT NULL OR NEW.finalized_at IS NULL THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.municipal_user_invite_requests WHERE id=NEW.id AND governance_municipio_id=NEW.municipio_id AND status='SENDING') THEN
  SELECT u.id,a.id INTO STRICT v_user,v_assignment FROM public.usuarios u JOIN public.municipal_user_assignments a ON a.user_id=u.id AND a.active
  WHERE u.uuid=NEW.auth_user_id AND a.org_unit_id=NEW.org_unit_id AND a.role_id=NEW.role_id;
  UPDATE public.municipal_user_invite_requests SET status='APPROVED',invited_auth_user_id=NEW.auth_user_id,invited_user_id=v_user,
   invitation_sent_at=NEW.finalized_at,assignment_ids=ARRAY[v_assignment],failure_reason=NULL WHERE id=NEW.id;
  INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
  VALUES(NEW.finalized_by,v_user,v_assignment,'INVITE_REQUEST_APPROVED',jsonb_build_object('request_id',NEW.id,'municipality_id',NEW.municipio_id,'task_ids',NEW.task_ids));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER governance_delegate_provision_sync AFTER UPDATE OF finalized_at OR DELETE ON app_private.governance_provision_requests
FOR EACH ROW EXECUTE FUNCTION app_private.governance_delegate_provision_sync();
CREATE FUNCTION public.municipal_governance_approve_delegate_begin_service(p_request uuid,p_actor uuid,p_municipio uuid)
RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS $$ SELECT app_private.governance_approve_delegate_begin(p_request,p_actor,p_municipio) $$;
CREATE FUNCTION public.municipal_governance_approve_delegate_finish_service(p_request uuid,p_actor uuid,p_municipio uuid,p_auth_user uuid)
RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS $$ SELECT app_private.governance_approve_delegate_finish(p_request,p_actor,p_municipio,p_auth_user) $$;
REVOKE ALL ON FUNCTION app_private.governance_invite_municipio(uuid),app_private.governance_invite_manage_units(uuid,text),app_private.governance_invite_can_request(uuid,text,text,text),app_private.governance_assert_invite_admin(uuid),app_private.governance_delegate_context(text),public.municipal_governance_delegate_context(text),app_private.governance_approve_delegate_begin(uuid,uuid,uuid),app_private.governance_approve_delegate_finish(uuid,uuid,uuid,uuid),app_private.governance_delegate_provision_sync(),public.municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid),public.municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.governance_delegate_context(text),public.municipal_governance_delegate_context(text) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_approve_delegate_begin(uuid,uuid,uuid),app_private.governance_approve_delegate_finish(uuid,uuid,uuid,uuid),public.municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid),public.municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid) TO service_role;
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

  IF NOT app_private.governance_identity_ready() OR app_private.current_municipio_id() IS NULL OR app_private.current_municipio_id() IS DISTINCT FROM app_private.governance_municipio_for_actor(auth.uid()) THEN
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
    WHERE NOT app_private.governance_invite_can_request(auth.uid(),selected.module_id,p_org_unit_id,p_role_id)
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
  IF p_org_unit_id IS NULL THEN RAISE EXCEPTION 'Unidade obrigatória' USING ERRCODE='42501'; END IF;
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
  PERFORM pg_advisory_xact_lock(hashtextextended(v_email,64832));
  IF EXISTS (SELECT 1 FROM public.usuarios u WHERE lower(u.email) = v_email) OR EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=v_email) OR EXISTS(SELECT 1 FROM app_private.governance_provision_requests p WHERE p.email=v_email) THEN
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

  INSERT INTO public.municipal_user_invite_requests(invitee_name, invitee_email, requested_by, status, governance_municipio_id)
  VALUES (v_name, v_email, auth.uid(), 'PENDING_ADMIN_APPROVAL',app_private.current_municipio_id())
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
CREATE OR REPLACE FUNCTION public.municipal_governance_list_pending_invite_requests_v2()
RETURNS TABLE (
  id uuid,
  invitee_name text,
  invitee_email text,
  requested_by_name text,
  requested_by_email text,
  status text,
  requested_at timestamptz,
  invitation_sent_at timestamptz,
  requested_accesses jsonb,
  requested_tasks jsonb,
  requested_task_count integer,
  valid_task_count integer,
  invalid_task_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF NOT app_private.governance_identity_ready() OR NOT public.municipal_governance_is_admin() OR app_private.current_municipio_id() IS NULL THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    request_row.id::uuid,
    request_row.invitee_name::text,
    request_row.invitee_email::text,
    COALESCE(requester.nome::text, ''::text),
    requester.email::text,
    request_row.status::text,
    request_row.requested_at::timestamptz,
    request_row.invitation_sent_at::timestamptz,
    COALESCE(access_summary.requested_accesses, '[]'::jsonb),
    COALESCE(task_summary.requested_tasks, '[]'::jsonb),
    COALESCE(task_summary.requested_task_count, 0),
    COALESCE(task_summary.valid_task_count, 0),
    COALESCE(task_summary.invalid_task_count, 0)
  FROM public.municipal_user_invite_requests request_row
  LEFT JOIN public.usuarios requester ON requester.uuid = request_row.requested_by
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'module_id', access_row.module_id,
      'module_label', module_row.label,
      'role_id', access_row.role_id,
      'role_label', role_row.label,
      'org_unit_id', access_row.org_unit_id,
      'org_unit_name', unit_row.name
    ) ORDER BY access_row.module_id, access_row.org_unit_id) AS requested_accesses
    FROM public.municipal_user_invite_request_access access_row
    JOIN public.municipal_modules module_row ON module_row.id = access_row.module_id
    JOIN public.municipal_roles role_row ON role_row.id = access_row.role_id
    JOIN public.municipal_org_units unit_row ON unit_row.id = access_row.org_unit_id
    WHERE access_row.request_id = request_row.id
  ) access_summary ON true
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(jsonb_build_object(
        'id', request_task.task_id,
        'label', task_row.label,
        'description', task_row.description,
        'module_id', task_row.module_id,
        'is_active', task_row.is_active,
        'request_active', request_task.active,
        'valid', (
          request_task.active
          AND task_row.id IS NOT NULL
          AND task_row.is_active IS TRUE
          AND EXISTS (
            SELECT 1
            FROM public.municipal_user_invite_request_access task_access
            WHERE task_access.request_id = request_row.id
              AND task_access.module_id = task_row.module_id
          )
        ),
        'reason', CASE
          WHEN task_row.id IS NULL THEN 'Tarefa removida do catálogo'
          WHEN task_row.is_active IS NOT TRUE THEN 'Tarefa inativada desde o pedido'
          WHEN NOT EXISTS (
            SELECT 1
            FROM public.municipal_user_invite_request_access task_access
            WHERE task_access.request_id = request_row.id
              AND task_access.module_id = task_row.module_id
          ) THEN 'Tarefa fora dos módulos solicitados'
          ELSE NULL
        END
      ) ORDER BY COALESCE(task_row.sort_order, 2147483647), request_task.task_id) AS requested_tasks,
      COUNT(*)::integer AS requested_task_count,
      COUNT(*) FILTER (
        WHERE task_row.id IS NOT NULL
          AND task_row.is_active IS TRUE
          AND EXISTS (
            SELECT 1
            FROM public.municipal_user_invite_request_access task_access
            WHERE task_access.request_id = request_row.id
              AND task_access.module_id = task_row.module_id
          )
      )::integer AS valid_task_count,
      COUNT(*) FILTER (
        WHERE task_row.id IS NULL
          OR task_row.is_active IS NOT TRUE
          OR NOT EXISTS (
            SELECT 1
            FROM public.municipal_user_invite_request_access task_access
            WHERE task_access.request_id = request_row.id
              AND task_access.module_id = task_row.module_id
          )
      )::integer AS invalid_task_count
    FROM public.municipal_user_invite_request_tasks request_task
    LEFT JOIN public.municipal_module_tasks task_row ON task_row.id = request_task.task_id
    WHERE request_task.request_id = request_row.id
      AND request_task.active IS TRUE
  ) task_summary ON true
  WHERE request_row.status = 'PENDING_ADMIN_APPROVAL' AND app_private.governance_invite_municipio(request_row.id)=app_private.current_municipio_id()
  ORDER BY request_row.requested_at ASC
  LIMIT 200;
END;
$function$;
CREATE OR REPLACE FUNCTION public.municipal_governance_list_pending_invite_requests()
RETURNS TABLE (
  id uuid,
  invitee_name text,
  invitee_email text,
  requested_by_name text,
  requested_by_email text,
  module_id text,
  module_label text,
  role_id text,
  role_label text,
  org_unit_id text,
  org_unit_name text,
  requested_at timestamptz,
  invitation_sent_at timestamptz,
  requested_tasks jsonb,
  requested_task_count integer,
  valid_task_count integer,
  invalid_task_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF NOT app_private.governance_identity_ready() OR NOT public.municipal_governance_is_admin() OR app_private.current_municipio_id() IS NULL THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    request_row.id::uuid,
    request_row.invitee_name::text,
    request_row.invitee_email::text,
    COALESCE(requester.nome::text, ''::text),
    requester.email::text,
    access_row.module_id::text,
    module_row.label::text,
    access_row.role_id::text,
    role_row.label::text,
    access_row.org_unit_id::text,
    unit_row.name::text,
    request_row.requested_at::timestamptz,
    request_row.invitation_sent_at::timestamptz,
    COALESCE(task_summary.requested_tasks, '[]'::jsonb),
    COALESCE(task_summary.requested_task_count, 0),
    COALESCE(task_summary.valid_task_count, 0),
    COALESCE(task_summary.invalid_task_count, 0)
  FROM public.municipal_user_invite_requests request_row
  JOIN public.municipal_user_invite_request_access access_row ON access_row.request_id = request_row.id
  JOIN public.municipal_modules module_row ON module_row.id = access_row.module_id
  JOIN public.municipal_roles role_row ON role_row.id = access_row.role_id
  JOIN public.municipal_org_units unit_row ON unit_row.id = access_row.org_unit_id
  LEFT JOIN public.usuarios requester ON requester.uuid = request_row.requested_by
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(jsonb_build_object(
        'id', request_task.task_id,
        'label', task_row.label,
        'description', task_row.description,
        'module_id', task_row.module_id,
        'is_active', task_row.is_active,
        'request_active', request_task.active,
        'valid', (request_task.active AND task_row.is_active AND task_row.module_id = access_row.module_id),
        'reason', CASE
          WHEN task_row.id IS NULL THEN 'Tarefa removida do catálogo'
          WHEN NOT task_row.is_active THEN 'Tarefa inativada desde o pedido'
          WHEN task_row.module_id <> access_row.module_id THEN 'Tarefa fora do módulo solicitado'
          ELSE NULL
        END
      ) ORDER BY COALESCE(task_row.sort_order, 2147483647), request_task.task_id) AS requested_tasks,
      COUNT(*)::integer AS requested_task_count,
      COUNT(*) FILTER (WHERE task_row.id IS NOT NULL AND request_task.active AND task_row.is_active AND task_row.module_id = access_row.module_id)::integer AS valid_task_count,
      COUNT(*) FILTER (WHERE task_row.id IS NULL OR NOT (request_task.active AND task_row.is_active AND task_row.module_id = access_row.module_id))::integer AS invalid_task_count
    FROM public.municipal_user_invite_request_tasks request_task
    LEFT JOIN public.municipal_module_tasks task_row ON task_row.id = request_task.task_id
    WHERE request_task.request_id = request_row.id AND request_task.active IS TRUE
  ) task_summary ON true
  WHERE request_row.status = 'PENDING_ADMIN_APPROVAL' AND app_private.governance_invite_municipio(request_row.id)=app_private.current_municipio_id()
  ORDER BY request_row.requested_at ASC
  LIMIT 200;
END;
$function$;
CREATE OR REPLACE FUNCTION public.municipal_governance_update_invite_request_tasks(
  p_request_id uuid,
  p_task_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  v_status text;
  v_module_ids text[];
  v_task_ids text[];
  v_before_task_ids text[];
BEGIN
  PERFORM app_private.governance_assert_invite_admin(p_request_id);
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;

  SELECT request_row.status
    INTO v_status
  FROM public.municipal_user_invite_requests request_row
  WHERE request_row.id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O pedido de convite não foi encontrado';
  END IF;
  IF v_status <> 'PENDING_ADMIN_APPROVAL' THEN
    RAISE EXCEPTION 'Somente pedidos aguardando aprovação podem ter as tarefas corrigidas';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT access_row.module_id ORDER BY access_row.module_id), ARRAY[]::text[])
    INTO v_module_ids
  FROM public.municipal_user_invite_request_access access_row
  WHERE access_row.request_id = p_request_id;
  IF cardinality(v_module_ids) = 0 THEN
    RAISE EXCEPTION 'O pedido não possui módulos de acesso para validar as tarefas';
  END IF;

  SELECT COALESCE(array_agg(task_id ORDER BY task_id), ARRAY[]::text[])
    INTO v_task_ids
  FROM (
    SELECT DISTINCT btrim(selected.task_id) AS task_id
    FROM unnest(COALESCE(p_task_ids, ARRAY[]::text[])) AS selected(task_id)
    WHERE NULLIF(btrim(selected.task_id), '') IS NOT NULL
  ) normalized;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_task_ids) selected(task_id)
    LEFT JOIN public.municipal_module_tasks task ON task.id = selected.task_id
    WHERE task.id IS NULL OR task.is_active IS NOT TRUE OR NOT (task.module_id = ANY(v_module_ids))
  ) THEN
    RAISE EXCEPTION 'Uma ou mais tarefas são inexistentes, inativas ou não pertencem ao módulo solicitado';
  END IF;

  SELECT COALESCE(array_agg(request_task.task_id ORDER BY request_task.task_id), ARRAY[]::text[])
    INTO v_before_task_ids
  FROM public.municipal_user_invite_request_tasks request_task
  WHERE request_task.request_id = p_request_id AND request_task.active IS TRUE;

  UPDATE public.municipal_user_invite_request_tasks
  SET active = false
  WHERE request_id = p_request_id AND active IS TRUE;

  INSERT INTO public.municipal_user_invite_request_tasks(request_id, task_id, active)
  SELECT p_request_id, selected.task_id, true
  FROM unnest(v_task_ids) selected(task_id)
  ON CONFLICT (request_id, task_id) DO UPDATE SET active = true;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, action, details)
  SELECT auth.uid(), request_row.invited_user_id, 'INVITE_REQUEST_TASKS_UPDATED', jsonb_build_object(
    'request_id', p_request_id,
    'module_ids', v_module_ids,
    'task_ids', v_task_ids,
    'changed_fields', jsonb_build_array('task_ids'),
    'before', jsonb_build_object('status', v_status, 'task_ids', v_before_task_ids),
    'after', jsonb_build_object('status', v_status, 'task_ids', v_task_ids),
    'source', 'governance_invite_correction'
  )
  FROM public.municipal_user_invite_requests request_row
  WHERE request_row.id = p_request_id;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'status', v_status,
    'task_ids', v_task_ids,
    'requested_task_count', cardinality(v_task_ids),
    'valid_task_count', cardinality(v_task_ids),
    'invalid_task_count', 0
  );
END;
$function$;
CREATE OR REPLACE FUNCTION public.municipal_governance_review_invite_request(p_request_id uuid, p_decision text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  v_request public.municipal_user_invite_requests%ROWTYPE;
  v_task_ids text[];
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
BEGIN
  PERFORM app_private.governance_assert_invite_admin(p_request_id);
  IF NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;
  IF v_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decisão inválida; use approve ou reject';
  END IF;

  SELECT * INTO v_request
  FROM public.municipal_user_invite_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O pedido de convite não foi encontrado';
  END IF;

  IF v_request.status = 'APPROVED' AND v_decision = 'approve' THEN
    SELECT COALESCE(array_agg(task_id ORDER BY task_id), ARRAY[]::text[])
      INTO v_task_ids
    FROM public.municipal_user_invite_request_tasks
    WHERE request_id = p_request_id AND active IS TRUE;
    RETURN jsonb_build_object('success', true, 'status', 'APPROVED', 'assignment_ids', v_request.assignment_ids, 'task_ids', v_task_ids, 'idempotent', true);
  ELSIF v_request.status = 'REJECTED' AND v_decision = 'reject' THEN
    SELECT COALESCE(array_agg(task_id ORDER BY task_id), ARRAY[]::text[])
      INTO v_task_ids
    FROM public.municipal_user_invite_request_tasks
    WHERE request_id = p_request_id AND active IS TRUE;
    RETURN jsonb_build_object('success', true, 'status', 'REJECTED', 'task_ids', v_task_ids, 'idempotent', true);
  ELSIF v_request.status <> 'PENDING_ADMIN_APPROVAL' THEN
    RAISE EXCEPTION 'O pedido já foi processado com a decisão %', v_request.status USING ERRCODE = '40001';
  END IF;

  IF v_request.governance_municipio_id IS NOT NULL THEN
    IF v_decision='approve' THEN RAISE EXCEPTION 'Use o envio administrativo com reserva' USING ERRCODE='42501'; END IF;
    IF v_request.invited_user_id IS NOT NULL OR v_request.invited_auth_user_id IS NOT NULL THEN RAISE EXCEPTION 'Identidade já vinculada'; END IF;
    UPDATE public.municipal_user_invite_requests SET status='REJECTED',reviewed_by=auth.uid(),reviewed_at=clock_timestamp(),review_note='Rejeitado pelo Admin do Sistema' WHERE id=p_request_id;
    INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details) VALUES(auth.uid(),NULL,'INVITE_REQUEST_REJECTED',jsonb_build_object('request_id',p_request_id,'municipality_id',v_request.governance_municipio_id));
    RETURN jsonb_build_object('success',true,'status','REJECTED');
  END IF;
  -- Pedido anterior ao novo fluxo: preservar identidade já convidada, nunca reenviar.
  IF v_decision='approve' THEN
    IF EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=v_request.invited_user_id AND municipio_id<>app_private.current_municipio_id())
    THEN RAISE EXCEPTION 'Conta já possui vínculo em outro município' USING ERRCODE='42501'; END IF;
    INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo)
    SELECT app_private.current_municipio_id(),v_request.invited_user_id,'governance_member',true
    WHERE v_request.invited_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=v_request.invited_user_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN public.municipal_governance_review_invite_request_once(p_request_id, upper(v_decision));
END;
$function$;
CREATE OR REPLACE FUNCTION app_private.governance_prepare_provision(p_request uuid,p_actor uuid,p_municipio uuid,p_email text,p_mode text,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 IF p_request IS NULL OR p_email IS NULL OR p_email<>lower(btrim(p_email)) OR length(p_email)>254
 OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR p_mode NOT IN ('CONVITE','TEMPORARIA') OR length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 160
 OR cardinality(coalesce(p_module_ids,'{}'))=0 OR p_profile NOT IN ('ADMIN','PREFEITO','SECRETARIO','ADMINISTRATIVO')
 THEN RAISE EXCEPTION 'Dados de provisionamento inválidos' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_email,64832));
 IF EXISTS(SELECT 1 FROM public.municipal_user_invite_requests r WHERE lower(r.invitee_email)=p_email
 AND r.status IN('SENDING','PENDING_ADMIN_APPROVAL') AND
 NOT(r.id=p_request AND r.governance_municipio_id=p_municipio AND r.status='PENDING_ADMIN_APPROVAL'))
 THEN RAISE EXCEPTION 'Há pedido institucional em aberto para este e-mail' USING ERRCODE='23505'; END IF;
 -- Reserva única de e-mail, inclusive entre chamadas concorrentes.
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=p_email)
 OR EXISTS(SELECT 1 FROM public.usuarios WHERE lower(email)=p_email)
 THEN RAISE EXCEPTION 'Identidade já existente; não será sobrescrita' USING ERRCODE='23505'; END IF;
 INSERT INTO app_private.governance_provision_requests(id,actor_uid,municipio_id,email,mode,name,profile,secretariat_ids,module_ids,org_unit_id,role_id,task_ids)
 VALUES(p_request,p_actor,p_municipio,p_email,p_mode,btrim(p_name),p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids);
END
$$;
-- Requests contain institutional identity data; every client entry is mediated.
ALTER TABLE public.municipal_user_invite_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.municipal_user_invite_request_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.municipal_user_invite_request_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.municipal_user_invite_requests, public.municipal_user_invite_request_access, public.municipal_user_invite_request_tasks FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_prepare(text,text,text,text,text[],text[]),public.municipal_governance_review_invite_request(uuid,text),public.municipal_governance_update_invite_request_tasks(uuid,text[]),public.municipal_governance_list_pending_invite_requests(),public.municipal_governance_list_pending_invite_requests_v2() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_prepare(text,text,text,text,text[],text[]),public.municipal_governance_review_invite_request(uuid,text),public.municipal_governance_update_invite_request_tasks(uuid,text[]),public.municipal_governance_list_pending_invite_requests(),public.municipal_governance_list_pending_invite_requests_v2() TO authenticated;
COMMIT;
