DROP FUNCTION IF EXISTS public.municipal_governance_list_pending_invite_requests();

CREATE FUNCTION public.municipal_governance_list_pending_invite_requests()
RETURNS TABLE(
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
  JOIN public.municipal_user_invite_request_access access_row
    ON access_row.request_id = request_row.id
  JOIN public.municipal_modules module_row
    ON module_row.id = access_row.module_id
  JOIN public.municipal_roles role_row
    ON role_row.id = access_row.role_id
  JOIN public.municipal_org_units unit_row
    ON unit_row.id = access_row.org_unit_id
  LEFT JOIN public.usuarios requester
    ON requester.uuid = request_row.requested_by
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(
        jsonb_build_object(
          'id', request_task.task_id,
          'label', task_row.label,
          'description', task_row.description,
          'module_id', task_row.module_id,
          'is_active', task_row.is_active,
          'request_active', request_task.active,
          'valid', (
            request_task.active
            AND task_row.is_active
            AND task_row.module_id = access_row.module_id
          ),
          'reason', CASE
            WHEN NOT request_task.active THEN 'Pedido desativado'
            WHEN task_row.id IS NULL THEN 'Tarefa removida do catálogo'
            WHEN NOT task_row.is_active THEN 'Tarefa inativada desde o pedido'
            WHEN task_row.module_id <> access_row.module_id THEN 'Tarefa fora do módulo solicitado'
            ELSE NULL
          END
        ) ORDER BY COALESCE(task_row.sort_order, 2147483647), request_task.task_id
      ) AS requested_tasks,
      COUNT(*)::integer AS requested_task_count,
      COUNT(*) FILTER (
        WHERE request_task.active
          AND task_row.is_active
          AND task_row.module_id = access_row.module_id
      )::integer AS valid_task_count,
      COUNT(*) FILTER (
        WHERE NOT (
          request_task.active
          AND task_row.is_active
          AND task_row.module_id = access_row.module_id
        )
      )::integer AS invalid_task_count
    FROM public.municipal_user_invite_request_tasks request_task
    LEFT JOIN public.municipal_module_tasks task_row
      ON task_row.id = request_task.task_id
    WHERE request_task.request_id = request_row.id
  ) task_summary ON true
  WHERE request_row.status = 'PENDING_ADMIN_APPROVAL'
  ORDER BY request_row.requested_at ASC
  LIMIT 200;
END;
$function$;

REVOKE ALL ON FUNCTION public.municipal_governance_list_pending_invite_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_pending_invite_requests() TO authenticated, service_role;
