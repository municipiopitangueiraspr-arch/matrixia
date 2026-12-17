BEGIN;

-- A assinatura antiga retorna uma linha por acesso e agrega todas as tarefas em cada
-- linha, fazendo tarefas válidas de outros módulos parecerem inválidas. Esta RPC mantém
-- uma linha por pedido e informa separadamente todos os acessos e tarefas do pedido.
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
  WHERE request_row.status = 'PENDING_ADMIN_APPROVAL'
  ORDER BY request_row.requested_at ASC
  LIMIT 200;
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_list_pending_invite_requests_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_pending_invite_requests_v2() TO authenticated, service_role;

-- The idempotent public wrapper accepts either letter case but the preserved
-- transactional implementation validates only uppercase APPROVE / REJECT.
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

  RETURN public.municipal_governance_review_invite_request_once(p_request_id, upper(v_decision));
END;
$function$;
REVOKE ALL ON FUNCTION public.municipal_governance_review_invite_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_review_invite_request(uuid, text) TO authenticated, service_role;

COMMIT;
