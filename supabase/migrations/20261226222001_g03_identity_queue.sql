-- G03 L01: preserve legacy lifecycle authority and lock, with review snapshot.
-- G03 L02: resend only an existing unconfirmed invite; no new identity/assignment.
-- G03 L03: request-review comparison and reason with existing approval reservation.
BEGIN;
CREATE FUNCTION app_private.g03_reason(p_reason text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 400 THEN
  RAISE EXCEPTION 'Motivo obrigatório (3 a 400 caracteres).' USING ERRCODE='22023';
 END IF;
 RETURN btrim(p_reason);
END$$;
CREATE FUNCTION app_private.g03_identity_token(p_user_id integer) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT md5(jsonb_build_array(u.uuid,u.nome,u.email,u.ativo,u.primeiro_acesso,u.updated_at,
  coalesce((SELECT jsonb_agg(jsonb_build_array(to_jsonb(a),
    (SELECT jsonb_agg(to_jsonb(am) ORDER BY am.module_id) FROM public.municipal_assignment_modules am WHERE am.assignment_id=a.id),
    (SELECT jsonb_agg(to_jsonb(at) ORDER BY at.task_id) FROM public.municipal_assignment_tasks at WHERE at.assignment_id=a.id),
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.scope_type,s.scope_key) FROM public.municipal_assignment_scopes s WHERE s.assignment_id=a.id)) ORDER BY a.id)
    FROM public.municipal_user_assignments a WHERE a.user_id=u.id),'[]'::jsonb))::text)
 FROM public.usuarios u WHERE u.id=p_user_id
$$;
CREATE FUNCTION public.municipal_g03_identity_review(p_user_id integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.usuarios%ROWTYPE;
BEGIN
 IF NOT app_private.governance_admin_target(p_user_id) THEN RAISE EXCEPTION 'Conta fora do escopo' USING ERRCODE='42501'; END IF;
 SELECT * INTO u FROM public.usuarios WHERE id=p_user_id;
 IF NOT FOUND OR u.uuid IS NULL THEN RAISE EXCEPTION 'Conta indisponível' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('token',app_private.g03_identity_token(p_user_id),'name',u.nome,'email',u.email,'active',u.ativo,'pending',u.primeiro_acesso,'self',u.uuid=auth.uid(),
  'assignments',(SELECT count(*) FROM public.municipal_user_assignments WHERE user_id=u.id));
END$$;
CREATE FUNCTION public.municipal_g03_set_user_active(p_user_id integer,p_active boolean,p_expected text,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.usuarios%ROWTYPE; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 IF NOT app_private.governance_admin_target(p_user_id) OR p_active IS NULL THEN RAISE EXCEPTION 'Conta fora do escopo' USING ERRCODE='42501'; END IF;
 SELECT * INTO u FROM public.usuarios WHERE id=p_user_id FOR UPDATE;
 IF NOT FOUND OR u.uuid IS NULL OR (u.uuid=auth.uid() AND NOT p_active) THEN RAISE EXCEPTION 'Conta protegida' USING ERRCODE='42501'; END IF;
 IF u.ativo IS NOT DISTINCT FROM p_active THEN RETURN jsonb_build_object('active',p_active,'already',true); END IF;
 PERFORM 1 FROM public.municipal_user_assignments WHERE user_id=p_user_id ORDER BY id FOR UPDATE;
 IF p_expected IS NULL OR app_private.g03_identity_token(p_user_id) IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Revisão alterada' USING ERRCODE='40001'; END IF;
 -- Actor is a different current administrator, rechecked under global lifecycle lock by existing procedure.
 PERFORM public.municipal_governance_set_user_active(p_user_id,p_active);
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details)
 VALUES(auth.uid(),p_user_id,'USER_STATE_REVIEWED',jsonb_build_object('municipality_id',app_private.current_municipio_id(),'before',jsonb_build_object('active',u.ativo),'after',jsonb_build_object('active',p_active),'justification',v_reason));
 RETURN jsonb_build_object('active',p_active,'already',false);
END$$;

-- Existing queue remains authority for unfinished provisioning and temporary passwords.
-- Additional invite state comes from finalized provisioning + authenticated identity.
CREATE TABLE app_private.g03_invite_delivery(
 user_uuid uuid PRIMARY KEY,
 operation_id uuid NOT NULL,
 attempted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 accepted_at timestamptz,
 mode text NOT NULL CHECK(mode IN ('RESEND','RECOVERY'))
);
ALTER TABLE app_private.g03_invite_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app_private.g03_invite_delivery FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.municipal_g03_credential_status_service(p_actor uuid,p_municipio uuid,p_user_id integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.usuarios%ROWTYPE; q app_private.governance_provision_requests%ROWTYPE; a auth.users%ROWTYPE; d app_private.g03_invite_delivery%ROWTYPE; v_state text; v_time timestamptz;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO u FROM public.usuarios WHERE id=p_user_id AND uuid IS NOT NULL;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=p_user_id AND v.municipio_id=p_municipio AND v.ativo)
 OR EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=p_user_id AND v.municipio_id<>p_municipio AND v.ativo)
 THEN RAISE EXCEPTION 'Conta fora do escopo' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM auth.users WHERE id=u.uuid AND lower(email)=lower(u.email);
 IF NOT FOUND THEN RAISE EXCEPTION 'Identidade divergente' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE auth_user_id=u.uuid AND municipio_id=p_municipio AND finalized_at IS NOT NULL;
 SELECT * INTO d FROM app_private.g03_invite_delivery WHERE user_uuid=u.uuid;
 v_time:=coalesce(d.accepted_at,a.invited_at);
 v_state:=CASE WHEN u.ativo IS NOT TRUE THEN 'SUSPENDED'
  WHEN u.primeiro_acesso IS NOT TRUE THEN 'ACTIVE'
  WHEN q.mode='TEMPORARIA' THEN 'TEMPORARY'
  WHEN q.mode IS DISTINCT FROM 'TEMPORARIA' AND a.invited_at IS NOT NULL AND a.email_confirmed_at IS NULL THEN 'INVITED'
  ELSE 'FIRST_ACCESS' END;
 RETURN jsonb_build_object('token',md5(jsonb_build_array(app_private.g03_identity_token(u.id),v_state,a.invited_at,a.email_confirmed_at,d.operation_id,d.accepted_at)::text),
 'state',v_state,'sent_at',v_time,'last_attempt',d.attempted_at,'last_accepted',d.accepted_at,
 'can_resend',v_state='INVITED','can_recover',v_state IN ('ACTIVE','FIRST_ACCESS') AND u.uuid<>p_actor AND a.email_confirmed_at IS NOT NULL);
END$$;
CREATE FUNCTION public.municipal_g03_begin_delivery_service(p_actor uuid,p_municipio uuid,p_user_id integer,p_expected text,p_operation uuid,p_mode text,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.usuarios%ROWTYPE; s jsonb; d app_private.g03_invite_delivery%ROWTYPE; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO u FROM public.usuarios WHERE id=p_user_id FOR UPDATE;
 IF NOT FOUND OR u.uuid=p_actor OR p_operation IS NULL OR p_mode NOT IN ('RESEND','RECOVERY') THEN RAISE EXCEPTION 'Operação inválida' USING ERRCODE='42501'; END IF;
 s:=public.municipal_g03_credential_status_service(p_actor,p_municipio,p_user_id);
 IF s->>'token' IS DISTINCT FROM p_expected OR (p_mode='RESEND' AND NOT (s->>'can_resend')::boolean)
 OR (p_mode='RECOVERY' AND NOT (s->>'can_recover')::boolean) THEN RAISE EXCEPTION 'Revisão alterada ou conta indisponível' USING ERRCODE='40001'; END IF;
 SELECT * INTO d FROM app_private.g03_invite_delivery WHERE user_uuid=u.uuid FOR UPDATE;
 IF (FOUND AND d.attempted_at>clock_timestamp()-interval '10 minutes')
 OR (p_mode='RESEND' AND (s->>'sent_at')::timestamptz>clock_timestamp()-interval '10 minutes') THEN RAISE EXCEPTION 'Envio recente ou em andamento' USING ERRCODE='55P03'; END IF;
 INSERT INTO app_private.g03_invite_delivery(user_uuid,operation_id,mode) VALUES(u.uuid,p_operation,p_mode)
 ON CONFLICT(user_uuid) DO UPDATE SET operation_id=EXCLUDED.operation_id,mode=EXCLUDED.mode,attempted_at=clock_timestamp(),accepted_at=NULL;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details)
 VALUES(p_actor,p_user_id,'CREDENTIAL_DELIVERY_STARTED',jsonb_build_object('municipality_id',p_municipio,'mode',p_mode,'justification',v_reason));
 RETURN jsonb_build_object('auth_user_id',u.uuid,'email',u.email,'name',u.nome);
END$$;
CREATE FUNCTION public.municipal_g03_finish_delivery_service(p_actor uuid,p_municipio uuid,p_user_id integer,p_operation uuid,p_mode text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u public.usuarios%ROWTYPE;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 -- Revalidate tenant and identity after Auth; status may legitimately have changed.
 PERFORM public.municipal_g03_credential_status_service(p_actor,p_municipio,p_user_id);
 SELECT * INTO u FROM public.usuarios WHERE id=p_user_id FOR UPDATE;
 UPDATE app_private.g03_invite_delivery SET accepted_at=clock_timestamp() WHERE user_uuid=u.uuid AND operation_id=p_operation AND mode=p_mode AND accepted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de envio inválida' USING ERRCODE='40001'; END IF;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details)
 VALUES(p_actor,p_user_id,'CREDENTIAL_DELIVERY_ACCEPTED',jsonb_build_object('municipality_id',p_municipio,'mode',p_mode));
 RETURN jsonb_build_object('accepted',true);
END$$;

CREATE FUNCTION app_private.g03_request_review(p_request uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',q.id,'token',md5(jsonb_build_array(to_jsonb(q),
  (SELECT jsonb_agg(jsonb_build_array(to_jsonb(a),m.is_ready,m.label,r.is_active,r.label,o.is_active,o.name) ORDER BY a.module_id,a.role_id,a.org_unit_id) FROM public.municipal_user_invite_request_access a LEFT JOIN public.municipal_modules m ON m.id=a.module_id LEFT JOIN public.municipal_roles r ON r.id=a.role_id LEFT JOIN public.municipal_org_units o ON o.id=a.org_unit_id WHERE a.request_id=q.id),
  (SELECT jsonb_agg(jsonb_build_array(to_jsonb(t),mt.is_active,mt.label,mt.module_id) ORDER BY t.task_id) FROM public.municipal_user_invite_request_tasks t LEFT JOIN public.municipal_module_tasks mt ON mt.id=t.task_id WHERE t.request_id=q.id))::text),
  'status',q.status,'name',q.invitee_name,'email',q.invitee_email,'requested_by',coalesce(u.nome,'Origem indisponível'),
  'requested_at',q.requested_at,'invitation_sent_at',q.invitation_sent_at,
  'accesses',coalesce((SELECT jsonb_agg(jsonb_build_object('module_id',a.module_id,'module_label',m.label,'unit_label',o.name,'role_label',r.label) ORDER BY a.module_id,a.role_id,a.org_unit_id)
 FROM public.municipal_user_invite_request_access a LEFT JOIN public.municipal_modules m ON m.id=a.module_id LEFT JOIN public.municipal_org_units o ON o.id=a.org_unit_id LEFT JOIN public.municipal_roles r ON r.id=a.role_id WHERE a.request_id=q.id),'[]'::jsonb),
  'tasks',coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.task_id,'label',coalesce(mt.label,'Jornada indisponível'),'active',t.active,'valid',(mt.is_active IS TRUE AND EXISTS(SELECT 1 FROM public.municipal_user_invite_request_access x WHERE x.request_id=q.id AND x.module_id=mt.module_id))) ORDER BY t.task_id)
 FROM public.municipal_user_invite_request_tasks t LEFT JOIN public.municipal_module_tasks mt ON mt.id=t.task_id WHERE t.request_id=q.id AND t.active),'[]'::jsonb))
 FROM public.municipal_user_invite_requests q LEFT JOIN public.usuarios u ON u.uuid=q.requested_by WHERE q.id=p_request
$$;
CREATE FUNCTION public.municipal_g03_request_review(p_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.governance_assert_invite_admin(p_request_id);
 RETURN app_private.g03_request_review(p_request_id);
END$$;
CREATE FUNCTION public.municipal_g03_update_request_tasks(p_request_id uuid,p_expected text,p_task_ids text[],p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_assert_invite_admin(p_request_id);
 PERFORM 1 FROM public.municipal_user_invite_requests WHERE id=p_request_id FOR UPDATE;
 s:=public.municipal_g03_request_review(p_request_id);
 IF s->>'token' IS DISTINCT FROM p_expected OR s->>'status'<>'PENDING_ADMIN_APPROVAL' THEN RAISE EXCEPTION 'Pedido alterado' USING ERRCODE='40001'; END IF;
 PERFORM public.municipal_governance_update_invite_request_tasks(p_request_id,p_task_ids);
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details) VALUES(auth.uid(),'INVITE_REQUEST_TASK_REVIEW',jsonb_build_object('request_id',p_request_id,'municipality_id',app_private.current_municipio_id(),'justification',v_reason));
 RETURN public.municipal_g03_request_review(p_request_id);
END$$;
CREATE FUNCTION public.municipal_g03_decide_request(p_request_id uuid,p_expected text,p_decision text,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb; r jsonb; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_lock_administrative_lifecycle();
 PERFORM app_private.governance_assert_invite_admin(p_request_id);
 PERFORM 1 FROM public.municipal_user_invite_requests WHERE id=p_request_id FOR UPDATE;
 s:=public.municipal_g03_request_review(p_request_id);
 IF s->>'token' IS DISTINCT FROM p_expected OR s->>'status'<>'PENDING_ADMIN_APPROVAL' THEN RAISE EXCEPTION 'Pedido alterado' USING ERRCODE='40001'; END IF;
 r:=public.municipal_governance_review_invite_request(p_request_id,p_decision);
 UPDATE public.municipal_user_invite_requests SET review_note=v_reason WHERE id=p_request_id;
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details) VALUES(auth.uid(),'INVITE_REQUEST_REVIEWED',jsonb_build_object('request_id',p_request_id,'municipality_id',app_private.current_municipio_id(),'decision',p_decision,'justification',v_reason));
 RETURN r;
END$$;
CREATE FUNCTION public.municipal_g03_approve_delegate_begin_service(p_request uuid,p_actor uuid,p_municipio uuid,p_expected text,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb; r jsonb; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 IF app_private.governance_invite_municipio(p_request) IS DISTINCT FROM p_municipio THEN RAISE EXCEPTION 'Pedido fora do escopo' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.municipal_user_invite_requests WHERE id=p_request FOR UPDATE;
 s:=app_private.g03_request_review(p_request);
 IF s->>'token' IS DISTINCT FROM p_expected OR s->>'status'<>'PENDING_ADMIN_APPROVAL' THEN RAISE EXCEPTION 'Pedido alterado' USING ERRCODE='40001'; END IF;
 r:=app_private.governance_approve_delegate_begin(p_request,p_actor,p_municipio);
 UPDATE public.municipal_user_invite_requests SET review_note=v_reason WHERE id=p_request;
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details) VALUES(p_actor,'INVITE_REQUEST_REVIEWED',jsonb_build_object('request_id',p_request,'municipality_id',p_municipio,'decision','approve','justification',v_reason));
 RETURN r;
END$$;
-- Guard pending-recovery action against the exact selected status, not a new identity.
CREATE FUNCTION app_private.g03_check_queue(p_actor uuid,p_municipio uuid,p_request uuid,p_expected jsonb,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual jsonb; v_reason text:=app_private.g03_reason(p_reason);
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 PERFORM 1 FROM app_private.governance_provision_requests WHERE id=p_request AND municipio_id=p_municipio FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva fora do escopo' USING ERRCODE='42501'; END IF;
 SELECT item INTO actual FROM jsonb_array_elements(app_private.governance_credential_queue(p_actor,p_municipio)) item WHERE item->>'request_id'=p_request::text;
 IF actual IS NULL OR actual IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Fila alterada desde revisão' USING ERRCODE='40001'; END IF;
 INSERT INTO public.municipal_access_audit(actor_user_id,action,details)
 VALUES(p_actor,'CREDENTIAL_QUEUE_REVIEWED',jsonb_build_object('municipality_id',p_municipio,'request_id',p_request,'action',actual->>'action','justification',v_reason));
END$$;
CREATE FUNCTION public.municipal_g03_recover_provision_service(p_actor uuid,p_municipio uuid,p_request uuid,p_expected jsonb,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.g03_check_queue(p_actor,p_municipio,p_request,p_expected,p_reason);
 IF p_expected->>'action' NOT IN ('RECUPERAR','LIBERAR_RESERVA') THEN RAISE EXCEPTION 'Ação não disponível' USING ERRCODE='42501'; END IF;
 RETURN app_private.governance_recover_provision(p_actor,p_municipio,p_request);
END$$;
CREATE FUNCTION public.municipal_g03_begin_reissue_service(p_actor uuid,p_municipio uuid,p_request uuid,p_operation uuid,p_expected jsonb,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.g03_check_queue(p_actor,p_municipio,p_request,p_expected,p_reason);
 IF p_expected->>'action'<>'REEMITIR' THEN RAISE EXCEPTION 'Ação não disponível' USING ERRCODE='42501'; END IF;
 RETURN app_private.governance_begin_reissue(p_actor,p_municipio,p_request,p_operation);
END$$;
REVOKE ALL ON FUNCTION app_private.g03_check_queue(uuid,uuid,uuid,jsonb,text),public.municipal_g03_recover_provision_service(uuid,uuid,uuid,jsonb,text),public.municipal_g03_begin_reissue_service(uuid,uuid,uuid,uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_g03_recover_provision_service(uuid,uuid,uuid,jsonb,text),public.municipal_g03_begin_reissue_service(uuid,uuid,uuid,uuid,jsonb,text) TO service_role;
REVOKE ALL ON FUNCTION app_private.g03_reason(text),app_private.g03_identity_token(integer),app_private.g03_request_review(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.municipal_g03_identity_review(integer),public.municipal_g03_set_user_active(integer,boolean,text,text),public.municipal_g03_request_review(uuid),public.municipal_g03_update_request_tasks(uuid,text,text[],text),public.municipal_g03_decide_request(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_g03_identity_review(integer),public.municipal_g03_set_user_active(integer,boolean,text,text),public.municipal_g03_request_review(uuid),public.municipal_g03_update_request_tasks(uuid,text,text[],text),public.municipal_g03_decide_request(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.municipal_g03_credential_status_service(uuid,uuid,integer),public.municipal_g03_begin_delivery_service(uuid,uuid,integer,text,uuid,text,text),public.municipal_g03_finish_delivery_service(uuid,uuid,integer,uuid,text),public.municipal_g03_approve_delegate_begin_service(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.municipal_g03_credential_status_service(uuid,uuid,integer),public.municipal_g03_begin_delivery_service(uuid,uuid,integer,text,uuid,text,text),public.municipal_g03_finish_delivery_service(uuid,uuid,integer,uuid,text),public.municipal_g03_approve_delegate_begin_service(uuid,uuid,uuid,text,text) TO service_role;
COMMIT;
