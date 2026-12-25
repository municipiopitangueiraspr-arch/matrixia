-- Recuperação sem substituir identidades existentes e sem persistir credenciais.
BEGIN;
CREATE FUNCTION app_private.governance_credential_queue(p_actor uuid,p_municipio uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT coalesce(jsonb_agg(jsonb_build_object('request_id',q.id,'name',q.name,'email',q.email,'mode',q.mode,
 'created_at',q.created_at,'expires_at',c.credential_expires_at,
 'action',CASE WHEN q.finalized_at IS NOT NULL THEN 'REEMITIR'
 WHEN q.created_at>now()-interval '10 minutes' THEN 'AGUARDAR'
 WHEN au.id IS NULL AND NOT EXISTS(SELECT 1 FROM public.usuarios pu WHERE lower(pu.email)=q.email) THEN 'LIBERAR_RESERVA'
 WHEN au.created_at>=q.created_at AND ((q.mode='CONVITE' AND au.invited_at>=q.created_at) OR
  (q.mode='TEMPORARIA' AND au.raw_app_meta_data->>'governance_provision_id'=q.id::text)) THEN 'RECUPERAR'
 ELSE 'BLOQUEADO' END) ORDER BY q.created_at DESC),'[]'::jsonb) INTO result
 FROM app_private.governance_provision_requests q
 LEFT JOIN auth.users au ON lower(au.email)=q.email
 LEFT JOIN public.usuarios u ON u.uuid=q.auth_user_id
 LEFT JOIN app_private.governance_first_access_control c ON c.user_uuid=q.auth_user_id
 WHERE q.municipio_id=p_municipio AND (q.finalized_at IS NULL OR
 (q.mode='TEMPORARIA' AND u.ativo IS TRUE AND u.primeiro_acesso IS TRUE AND c.credential_expires_at IS NOT NULL));
 RETURN result;
END $$;
CREATE FUNCTION app_private.governance_recover_provision(p_actor uuid,p_municipio uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; v_auth uuid; v_result jsonb;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request AND municipio_id=p_municipio FOR UPDATE;
 IF NOT FOUND OR q.finalized_at IS NOT NULL OR q.created_at>clock_timestamp()-interval '10 minutes' THEN
  RAISE EXCEPTION 'Reserva não disponível para recuperação' USING ERRCODE='42501'; END IF;
 SELECT id INTO v_auth FROM auth.users WHERE lower(email)=q.email;
 IF v_auth IS NULL THEN
  IF NOT app_private.governance_release_provision(q.id) THEN RAISE EXCEPTION 'Identidade conflitante; nenhuma alteração realizada' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('action','RESERVA_LIBERADA');
 END IF;
 -- Finalização revalida marcador Auth, convite, dados originais e vínculos.
 v_result:=app_private.governance_finalize_provision(q.id,v_auth,q.name,q.profile,q.secretariat_ids,q.module_ids,q.org_unit_id,q.role_id,q.task_ids,p_actor);
 IF q.mode='TEMPORARIA' THEN
  -- Senha da chamada original não é recuperável. Expirar antes de qualquer
  -- novo primeiro acesso e exigir reemissão explícita pelo administrador.
  UPDATE app_private.governance_first_access_control SET credential_expires_at=clock_timestamp(),session_cutoff=clock_timestamp()
   WHERE user_uuid=v_auth;
 END IF;
 RETURN jsonb_build_object('action',CASE WHEN q.mode='TEMPORARIA' THEN 'REEMISSAO_NECESSARIA' ELSE 'VINCULO_RECUPERADO' END,
 'user_id',v_result->'user_id');
END $$;

CREATE FUNCTION app_private.governance_begin_reissue(p_actor uuid,p_municipio uuid,p_request uuid,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; c app_private.governance_first_access_control%ROWTYPE;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request AND municipio_id=p_municipio AND mode='TEMPORARIA' AND finalized_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND OR p_operation IS NULL OR q.auth_user_id=p_actor THEN RAISE EXCEPTION 'Reemissão não autorizada' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM app_private.governance_first_access_control WHERE user_uuid=q.auth_user_id FOR UPDATE;
 IF NOT FOUND OR c.credential_expires_at IS NULL OR (c.operation_id IS NOT NULL AND c.reserved_until>=clock_timestamp())
 OR NOT EXISTS(SELECT 1 FROM public.usuarios u WHERE u.uuid=q.auth_user_id AND lower(u.email)=q.email AND u.ativo IS TRUE AND u.primeiro_acesso IS TRUE)
 THEN RAISE EXCEPTION 'Credencial não pendente ou operação já em andamento' USING ERRCODE='42501'; END IF;
 UPDATE app_private.governance_first_access_control SET operation_id=p_operation,operation_kind='REEMISSAO',
 reserved_until=clock_timestamp()+interval '10 minutes',credential_expires_at=clock_timestamp(),session_cutoff=clock_timestamp()
 WHERE user_uuid=q.auth_user_id;
 RETURN jsonb_build_object('auth_user_id',q.auth_user_id,'email',q.email);
END $$;
CREATE FUNCTION app_private.governance_finish_reissue(p_actor uuid,p_municipio uuid,p_request uuid,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; v_expiry timestamptz; v_id integer;
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request AND municipio_id=p_municipio AND mode='TEMPORARIA' AND finalized_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reemissão não autorizada' USING ERRCODE='42501'; END IF;
 v_expiry:=clock_timestamp()+interval '24 hours';
 UPDATE app_private.governance_first_access_control SET credential_expires_at=v_expiry,
 session_cutoff=clock_timestamp(),operation_id=NULL,operation_kind=NULL,reserved_until=NULL
 WHERE user_uuid=q.auth_user_id AND operation_id=p_operation AND operation_kind='REEMISSAO' AND reserved_until>=clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de reemissão inválida' USING ERRCODE='42501'; END IF;
 SELECT id INTO v_id FROM public.usuarios WHERE uuid=q.auth_user_id AND lower(email)=q.email AND ativo IS TRUE AND primeiro_acesso IS TRUE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conta não pendente' USING ERRCODE='42501'; END IF;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,action,details) VALUES(p_actor,v_id,'TEMPORARY_CREDENTIAL_REISSUED',
 jsonb_build_object('municipality_id',p_municipio,'request_id',p_request,'credential_expires_at',v_expiry));
 RETURN jsonb_build_object('email',q.email,'credential_expires_at',v_expiry);
END $$;

CREATE FUNCTION public.municipal_governance_credential_queue_service(p_actor uuid,p_municipio uuid) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS
$$ SELECT app_private.governance_credential_queue(p_actor,p_municipio) $$;
CREATE FUNCTION public.municipal_governance_recover_provision_service(p_actor uuid,p_municipio uuid,p_request uuid) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS
$$ SELECT app_private.governance_recover_provision(p_actor,p_municipio,p_request) $$;
CREATE FUNCTION public.municipal_governance_begin_reissue_service(p_actor uuid,p_municipio uuid,p_request uuid,p_operation uuid) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS
$$ SELECT app_private.governance_begin_reissue(p_actor,p_municipio,p_request,p_operation) $$;
CREATE FUNCTION public.municipal_governance_finish_reissue_service(p_actor uuid,p_municipio uuid,p_request uuid,p_operation uuid) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog AS
$$ SELECT app_private.governance_finish_reissue(p_actor,p_municipio,p_request,p_operation) $$;
REVOKE ALL ON FUNCTION app_private.governance_credential_queue(uuid,uuid),app_private.governance_recover_provision(uuid,uuid,uuid),
 app_private.governance_begin_reissue(uuid,uuid,uuid,uuid),app_private.governance_finish_reissue(uuid,uuid,uuid,uuid),
 public.municipal_governance_credential_queue_service(uuid,uuid),public.municipal_governance_recover_provision_service(uuid,uuid,uuid),
 public.municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid),public.municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_credential_queue(uuid,uuid),app_private.governance_recover_provision(uuid,uuid,uuid),
 app_private.governance_begin_reissue(uuid,uuid,uuid,uuid),app_private.governance_finish_reissue(uuid,uuid,uuid,uuid),
 public.municipal_governance_credential_queue_service(uuid,uuid),public.municipal_governance_recover_provision_service(uuid,uuid,uuid),
 public.municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid),public.municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid) TO service_role;
COMMIT;
