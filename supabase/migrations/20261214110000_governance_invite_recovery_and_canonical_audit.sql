-- Fecha a edição de tarefas de convites pendentes, torna as decisões repetíveis
-- e redireciona novos eventos específicos para a trilha canônica sem backfill/dual-write.
-- Pré-requisito: baseline institucional já implantado (RPCs e tabelas municipais).

BEGIN;

CREATE OR REPLACE FUNCTION app_private.governance_municipio_for_actor(p_actor_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_count integer;
  v_municipio_id uuid;
BEGIN
  IF p_actor_user_id IS NULL THEN
    RETURN app_private.current_municipio_id();
  END IF;

  SELECT count(DISTINCT m.id), (array_agg(DISTINCT m.id ORDER BY m.id))[1]
    INTO v_count, v_municipio_id
  FROM public.usuarios u
  JOIN public.vinculos_acesso_municipais v ON v.user_id = u.id AND v.ativo IS TRUE
  JOIN public.municipios m ON m.id = v.municipio_id AND m.ativo IS TRUE
  WHERE u.uuid = p_actor_user_id AND u.ativo IS TRUE;

  IF v_count <> 1 THEN
    RETURN NULL;
  END IF;
  RETURN v_municipio_id;
END;
$function$;
REVOKE ALL ON FUNCTION app_private.governance_municipio_for_actor(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.municipal_governance_get_audit_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, app_private
AS $function$
DECLARE
  v_municipio_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.municipal_governance_is_admin() THEN
    RAISE EXCEPTION 'Acesso administrativo obrigatório' USING ERRCODE = '42501';
  END IF;
  v_municipio_id := app_private.current_municipio_id();
  IF v_municipio_id IS NULL THEN
    RAISE EXCEPTION 'O contexto municipal do usuário não é único; a auditoria não pode ser registrada com segurança' USING ERRCODE = '23514';
  END IF;
  RETURN jsonb_build_object('actor_user_id', auth.uid(), 'municipality_id', v_municipio_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_get_audit_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_get_audit_context() TO authenticated;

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
REVOKE ALL ON FUNCTION public.municipal_governance_update_invite_request_tasks(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_update_invite_request_tasks(uuid, text[]) TO authenticated;

-- A lista representa tarefas atualmente solicitadas; linhas desativadas são histórico,
-- não devem reaparecer como tarefas inválidas nem impedir uma decisão válida.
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
  IF NOT public.municipal_governance_is_admin() THEN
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
  WHERE request_row.status = 'PENDING_ADMIN_APPROVAL'
  ORDER BY request_row.requested_at ASC
  LIMIT 200;
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_list_pending_invite_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_pending_invite_requests() TO authenticated, service_role;

-- Preserve the deployed decision logic as a private implementation and put an idempotent
-- wrapper at the stable RPC name. Same-decision retries return the committed result.
ALTER FUNCTION public.municipal_governance_review_invite_request(uuid, text)
  RENAME TO municipal_governance_review_invite_request_once;
REVOKE ALL ON FUNCTION public.municipal_governance_review_invite_request_once(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.municipal_governance_review_invite_request(p_request_id uuid, p_decision text)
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

  RETURN public.municipal_governance_review_invite_request_once(p_request_id, v_decision);
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_review_invite_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_review_invite_request(uuid, text) TO authenticated, service_role;

-- The original service-role implementation remains the single transactional writer.
-- Repeated finalization of the same already-finalized request is now a no-op. A failed
-- request may be retried only for the Auth identity already recorded on that request.
ALTER FUNCTION public.municipal_module_invite_request_finalize(uuid, uuid)
  RENAME TO municipal_module_invite_request_finalize_once;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_finalize_once(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.municipal_module_invite_request_finalize(p_request_id uuid, p_auth_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  v_request public.municipal_user_invite_requests%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente service_role' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request
  FROM public.municipal_user_invite_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O pedido de convite não foi encontrado';
  END IF;

  IF v_request.status = 'PENDING_ADMIN_APPROVAL'
     AND v_request.invited_auth_user_id = p_auth_user_id THEN
    RETURN;
  END IF;

  IF v_request.status = 'FAILED'
     AND v_request.invited_auth_user_id = p_auth_user_id THEN
    UPDATE public.municipal_user_invite_requests
    SET status = 'SENDING', failure_reason = NULL
    WHERE id = p_request_id;
  ELSIF v_request.status <> 'SENDING' THEN
    RAISE EXCEPTION 'O pedido de convite não está em estado de envio recuperável';
  END IF;

  PERFORM public.municipal_module_invite_request_finalize_once(p_request_id, p_auth_user_id);
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_finalize(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_finalize(uuid, uuid) TO service_role;

-- Failure is idempotent and auditable; no account activation or grant is made here.
CREATE OR REPLACE FUNCTION public.municipal_module_invite_request_fail(
  p_request_id uuid,
  p_auth_user_id uuid DEFAULT NULL::uuid,
  p_failure_reason text DEFAULT 'Falha ao enviar ou concluir o convite'::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  v_request public.municipal_user_invite_requests%ROWTYPE;
  v_user_id integer;
  v_reason text := left(COALESCE(NULLIF(btrim(p_failure_reason), ''), 'Falha ao concluir o convite'), 240);
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente service_role' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request
  FROM public.municipal_user_invite_requests
  WHERE id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'O pedido de convite não foi encontrado';
  END IF;
  IF v_request.status = 'FAILED'
     AND v_request.invited_auth_user_id IS NOT DISTINCT FROM p_auth_user_id THEN
    RETURN;
  END IF;
  IF v_request.status <> 'SENDING' THEN
    RAISE EXCEPTION 'Somente um pedido em envio pode ser marcado como falha';
  END IF;

  IF p_auth_user_id IS NOT NULL THEN
    UPDATE public.usuarios
    SET ativo = false, desativado_em = now(), updated_at = now()
    WHERE uuid = p_auth_user_id
    RETURNING id INTO v_user_id;
  END IF;

  UPDATE public.municipal_user_invite_requests
  SET status = 'FAILED',
      invited_auth_user_id = COALESCE(p_auth_user_id, invited_auth_user_id),
      invited_user_id = COALESCE(v_user_id, invited_user_id),
      failure_reason = v_reason
  WHERE id = p_request_id;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, action, details)
  VALUES (v_request.requested_by, COALESCE(v_user_id, v_request.invited_user_id), 'INVITE_REQUEST_FAILED', jsonb_build_object(
    'request_id', p_request_id,
    'before', jsonb_build_object('status', v_request.status),
    'after', jsonb_build_object('status', 'FAILED', 'failure_reason', v_reason),
    'changed_fields', jsonb_build_array('status', 'failure_reason'),
    'source', 'invite-municipal-user'
  ));
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_module_invite_request_fail(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_module_invite_request_fail(uuid, uuid, text) TO service_role;

-- One transaction may append only one canonical event for each Governance event.
-- Existing municipal_access_audit rows remain historical; no backfill is performed.
CREATE OR REPLACE FUNCTION app_private.redirect_municipal_access_audit_to_canonical()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, app_private, extensions
AS $function$
DECLARE
  v_actor_uuid uuid;
  v_actor_id integer;
  v_actor_municipio uuid;
  v_municipio uuid;
  v_entity text;
  v_entity_id text;
  v_request_id text;
  v_correlation_id text;
  v_occurred_at timestamptz;
  v_before jsonb;
  v_after jsonb;
  v_changed jsonb;
  v_metadata jsonb;
  v_previous_hash text;
  v_payload jsonb;
  v_hash text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  v_actor_uuid := COALESCE(NULLIF(NEW.details->>'actor_user_id', '')::uuid, NEW.actor_user_id, auth.uid());
  v_actor_municipio := app_private.governance_municipio_for_actor(v_actor_uuid);
  v_municipio := COALESCE(
    NULLIF(NEW.details->>'municipality_id', '')::uuid,
    NULLIF(NEW.details->>'municipio_id', '')::uuid,
    v_actor_municipio
  );
  IF v_actor_uuid IS NULL OR v_actor_municipio IS NULL OR v_municipio IS DISTINCT FROM v_actor_municipio THEN
    RAISE EXCEPTION 'Auditoria canônica recusada: ator e município não possuem contexto municipal único e correspondente' USING ERRCODE = '23514';
  END IF;
  SELECT u.id INTO v_actor_id FROM public.usuarios u WHERE u.uuid = v_actor_uuid AND u.ativo IS TRUE;
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Auditoria canônica recusada: ator municipal ativo não encontrado' USING ERRCODE = '23514';
  END IF;

  v_request_id := NULLIF(NEW.details->>'request_id', '');
  v_correlation_id := COALESCE(NULLIF(NEW.details->>'correlation_id', ''), v_request_id, 'municipal-access-audit:' || NEW.id::text);
  v_occurred_at := COALESCE(NEW.created_at, clock_timestamp());
  v_entity := CASE
    WHEN v_request_id IS NOT NULL THEN 'municipal_user_invite_requests'
    WHEN NEW.assignment_id IS NOT NULL THEN 'municipal_user_assignments'
    WHEN NEW.target_user_id IS NOT NULL THEN 'usuarios'
    ELSE 'municipal_access_audit'
  END;
  v_entity_id := COALESCE(v_request_id, NEW.assignment_id::text, NEW.target_user_id::text, NEW.id::text);
  v_before := NEW.details->'before';
  v_after := COALESCE(NEW.details->'after', jsonb_build_object(
    'event_id', NEW.id,
    'action', NEW.action,
    'actor_user_id', v_actor_uuid,
    'target_user_id', NEW.target_user_id,
    'assignment_id', NEW.assignment_id,
    'details', NEW.details
  ));
  v_changed := CASE
    WHEN jsonb_typeof(NEW.details->'changed_fields') = 'array' THEN NEW.details->'changed_fields'
    ELSE '[]'::jsonb
  END;
  v_metadata := jsonb_build_object(
    'record_source', 'municipal_access_audit',
    'legacy_event_id', NEW.id,
    'action', NEW.action,
    'actor_user_id', v_actor_uuid,
    'target_user_id', NEW.target_user_id,
    'assignment_id', NEW.assignment_id,
    'details', NEW.details
  );

  PERFORM pg_advisory_xact_lock(hashtextextended(v_municipio::text, 0));
  SELECT audit.hash_evento INTO v_previous_hash
  FROM public.auditoria_eventos audit
  WHERE audit.municipio_id = v_municipio
  ORDER BY audit.id DESC
  LIMIT 1
  FOR UPDATE;

  v_payload := jsonb_build_object(
    'municipio_id', v_municipio,
    'entidade', v_entity,
    'entidade_id', v_entity_id,
    'operacao', NEW.action,
    'ator_id', v_actor_id,
    'ator_uuid', v_actor_uuid,
    'unidade_organizacional_id', NULL,
    'ocorrido_em', v_occurred_at,
    'request_id', v_request_id,
    'correlacao_id', v_correlation_id,
    'registro_anterior', v_before,
    'registro_novo', v_after,
    'campos_alterados', v_changed,
    'hash_anterior', v_previous_hash
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.auditoria_eventos(
    municipio_id, entidade, entidade_id, operacao, ator_id, ator_uuid,
    ocorrido_em, origem, request_id, correlacao_id,
    registro_anterior, registro_novo, campos_alterados, metadados,
    hash_anterior, hash_evento, unidade_organizacional_id
  ) VALUES (
    v_municipio, v_entity, v_entity_id, NEW.action, v_actor_id, v_actor_uuid,
    v_occurred_at, 'municipal_governance', v_request_id, v_correlation_id,
    v_before, v_after, v_changed, v_metadata,
    v_previous_hash, v_hash, NULL
  );

  -- Single-write path: the event is now in the canonical append-only log.
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION app_private.redirect_municipal_access_audit_to_canonical() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS municipal_access_audit_canonical_redirect ON public.municipal_access_audit;
CREATE TRIGGER municipal_access_audit_canonical_redirect
BEFORE INSERT ON public.municipal_access_audit
FOR EACH ROW EXECUTE FUNCTION app_private.redirect_municipal_access_audit_to_canonical();

CREATE OR REPLACE FUNCTION public.municipal_governance_list_audit(p_search text DEFAULT NULL::text)
RETURNS TABLE (
  id bigint,
  action text,
  created_at timestamptz,
  actor_name text,
  actor_email text,
  target_name text,
  target_email text,
  assignment_id uuid,
  details jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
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
      AND canonical.origem = 'municipal_governance'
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
REVOKE ALL ON FUNCTION public.municipal_governance_list_audit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_audit(text) TO authenticated, service_role;

-- New global assignments must carry an actor/context resolved from the authenticated
-- Edge request. The legacy 4/5-argument service RPCs remain in place, but the redirect
-- trigger fails closed if they attempt an event with no unambiguous actor context.
CREATE OR REPLACE FUNCTION public.municipal_governance_register_invited_assignment(
  p_auth_user_id uuid,
  p_org_unit_id text,
  p_role_id text,
  p_module_ids text[],
  p_task_ids text[],
  p_actor_user_id uuid,
  p_municipio_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, app_private
AS $function$
DECLARE
  v_user_id integer;
  v_assignment_id uuid;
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
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente service_role' USING ERRCODE = '42501';
  END IF;
  IF p_actor_user_id IS NULL OR p_municipio_id IS NULL
     OR app_private.governance_municipio_for_actor(p_actor_user_id) IS DISTINCT FROM p_municipio_id THEN
    RAISE EXCEPTION 'Contexto municipal do solicitante inválido ou ambíguo' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.usuarios actor
    JOIN public.municipal_user_assignments assignment_row ON assignment_row.user_id = actor.id AND assignment_row.active IS TRUE
    JOIN public.municipal_roles role_row ON role_row.id = assignment_row.role_id AND role_row.is_active IS TRUE
    JOIN public.municipal_org_units unit_row ON unit_row.id = assignment_row.org_unit_id AND unit_row.is_active IS TRUE
    WHERE actor.uuid = p_actor_user_id AND actor.ativo IS TRUE AND role_row.id = 'GOVERNANCE_ADMIN'
      AND current_date BETWEEN assignment_row.valid_from AND COALESCE(assignment_row.valid_until, current_date)
  ) THEN
    RAISE EXCEPTION 'O ator não possui papel administrativo vigente' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_user_id
  FROM public.usuarios
  WHERE uuid = p_auth_user_id
  FOR UPDATE;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário convidado não foi registrado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipal_org_units WHERE id = p_org_unit_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Unidade organizacional inválida';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipal_roles WHERE id = p_role_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Papel inválido';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(v_module_ids) selected(module_id)
    WHERE NOT public.municipal_role_module_compatible(p_role_id, selected.module_id)
  ) OR (
    EXISTS (SELECT 1 FROM public.municipal_role_module_restrictions restriction WHERE restriction.role_id = p_role_id)
    AND cardinality(v_module_ids) = 0
  ) THEN
    RAISE EXCEPTION 'O papel selecionado não é compatível com um ou mais módulos';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM unnest(v_task_ids) selected(task_id)
    LEFT JOIN public.municipal_module_tasks task ON task.id = selected.task_id
    WHERE task.id IS NULL OR task.is_active IS FALSE OR NOT (task.module_id = ANY(v_module_ids))
  ) THEN
    RAISE EXCEPTION 'Uma ou mais tarefas são inválidas, inativas ou não pertencem a um módulo selecionado';
  END IF;

  INSERT INTO public.municipal_user_assignments(user_id, org_unit_id, role_id, active, created_by)
  VALUES (v_user_id, p_org_unit_id, p_role_id, true, p_actor_user_id)
  RETURNING id INTO v_assignment_id;
  INSERT INTO public.municipal_assignment_modules(assignment_id, module_id)
  SELECT v_assignment_id, selected.module_id
  FROM unnest(v_module_ids) selected(module_id)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.municipal_assignment_tasks(assignment_id, task_id, active, valid_from, valid_until, justification, granted_by)
  SELECT v_assignment_id, selected.task_id, true, current_date, NULL, 'Concessão inicial por convite', p_actor_user_id
  FROM unnest(v_task_ids) selected(task_id)
  ON CONFLICT (assignment_id, task_id) DO NOTHING;

  INSERT INTO public.municipal_access_audit(actor_user_id, target_user_id, assignment_id, action, details)
  VALUES (
    p_actor_user_id, v_user_id, v_assignment_id, 'INVITED_ASSIGNMENT_CREATE',
    jsonb_build_object(
      'municipality_id', p_municipio_id,
      'actor_user_id', p_actor_user_id,
      'source', 'invite-municipal-user',
      'org_unit_id', p_org_unit_id,
      'role_id', p_role_id,
      'module_ids', v_module_ids,
      'task_ids', v_task_ids,
      'before', NULL,
      'after', jsonb_build_object('assignment_id', v_assignment_id, 'org_unit_id', p_org_unit_id, 'role_id', p_role_id, 'module_ids', v_module_ids, 'task_ids', v_task_ids),
      'changed_fields', jsonb_build_array('assignment', 'module_ids', 'task_ids')
    )
  );
  RETURN v_assignment_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_register_invited_assignment(uuid, text, text, text[], text[], uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_register_invited_assignment(uuid, text, text, text[], text[], uuid, uuid) TO service_role;

COMMIT;
