-- G03 L08: conta municipal sem atribuição funcional.
-- Preserva o contrato legado; os novos RPCs não recebem papel/unidade/módulo.
BEGIN;
ALTER TABLE app_private.governance_provision_requests
 ADD COLUMN account_only boolean NOT NULL DEFAULT false,
 ADD COLUMN account_only_reason text,
 ALTER COLUMN org_unit_id DROP NOT NULL,
 ALTER COLUMN role_id DROP NOT NULL,
 ADD CONSTRAINT governance_provision_assignment_shape CHECK(
   (account_only AND org_unit_id IS NULL AND role_id IS NULL
    AND profile='ADMINISTRATIVO' AND cardinality(secretariat_ids)=0
    AND cardinality(module_ids)=0 AND cardinality(task_ids)=0
    AND account_only_reason IS NOT NULL
    AND length(btrim(account_only_reason)) BETWEEN 3 AND 400)
   OR (NOT account_only AND org_unit_id IS NOT NULL AND role_id IS NOT NULL AND account_only_reason IS NULL));

CREATE FUNCTION app_private.governance_prepare_account_only(
 p_request uuid,p_actor uuid,p_municipio uuid,p_email text,p_mode text,p_name text,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 IF p_request IS NULL OR p_email IS NULL OR p_email<>lower(btrim(p_email)) OR length(p_email)>254
 OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 OR p_mode IS NULL OR p_mode NOT IN ('CONVITE','TEMPORARIA')
 OR length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 160
 OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 400
 THEN RAISE EXCEPTION 'Dados de cadastro inválidos' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=p_email)
 OR EXISTS(SELECT 1 FROM public.usuarios WHERE lower(email)=p_email)
 OR EXISTS(SELECT 1 FROM public.municipal_user_invite_requests WHERE lower(invitee_email)=p_email AND status IN ('SENDING','PENDING_ADMIN_APPROVAL'))
 THEN RAISE EXCEPTION 'Identidade ou pedido já existente; não será sobrescrito' USING ERRCODE='23505'; END IF;
 -- Reserva única compartilhada também pelo caminho legado; nenhuma concessão.
 INSERT INTO app_private.governance_provision_requests(id,actor_uid,municipio_id,email,mode,name,profile,
 secretariat_ids,module_ids,org_unit_id,role_id,task_ids,account_only,account_only_reason)
 VALUES(p_request,p_actor,p_municipio,p_email,p_mode,btrim(p_name),'ADMINISTRATIVO','{}','{}',NULL,NULL,'{}',true,btrim(p_reason));
END $$;

CREATE FUNCTION app_private.governance_finalize_account_only(
 p_request uuid,p_auth_user_id uuid,p_recovery_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; v_id integer; v_expiry timestamptz; v_actor uuid;
BEGIN
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT q.account_only OR q.finalized_at IS NOT NULL OR p_auth_user_id IS NULL
 THEN RAISE EXCEPTION 'Solicitação de cadastro indisponível' USING ERRCODE='42501'; END IF;
 v_actor:=coalesce(p_recovery_actor,q.actor_uid);
 PERFORM app_private.governance_assert_provision_actor(v_actor,q.municipio_id);
 IF NOT EXISTS(SELECT 1 FROM auth.users au WHERE au.id=p_auth_user_id AND lower(au.email)=q.email
 AND au.created_at>=q.created_at AND ((q.mode='CONVITE' AND au.invited_at>=q.created_at)
  OR (q.mode='TEMPORARIA' AND au.raw_app_meta_data->>'governance_provision_id'=q.id::text)))
 THEN RAISE EXCEPTION 'Identidade não corresponde à criação reservada' USING ERRCODE='42501'; END IF;
 -- O gatilho Auth preexistente deve ter criado um cadastro SEM perfil
 -- municipal. Não inventar identidade nem reaproveitar uma conta anterior.
 SELECT u.id INTO v_id FROM public.usuarios u WHERE u.uuid=p_auth_user_id AND lower(u.email)=q.email
 AND u.primeiro_acesso IS TRUE AND u.perfil_municipal IS NULL
 AND coalesce(u.perfil,'') NOT IN ('ADMIN','PREFEITO','SECRETARIO','BIBLIOTECARIO','BIBLIOTECARIO_RESPONSAVEL')
 AND coalesce(u.perfil,'') NOT LIKE 'POSTO%'
 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cadastro institucional inicial não disponível' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.municipal_user_assignments WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.municipal_user_modules WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.municipal_user_secretariats WHERE user_id=v_id)
 THEN RAISE EXCEPTION 'Identidade possui concessões/vínculos anteriores' USING ERRCODE='42501'; END IF;

 -- Vínculo MUNICIPAL de identidade é necessário para escopo do diretório e
 -- primeiro acesso; não é atribuição de papel, secretaria, tarefa ou módulo.
 -- O marcador existente governance_member fecha fronteiras de RLS legada.
 UPDATE public.usuarios SET nome=q.name,ativo=true,primeiro_acesso=true,
 perfil_municipal='ADMINISTRATIVO',perfil_completo=false,updated_at=clock_timestamp()
 WHERE id=v_id;
 INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo)
 VALUES(q.municipio_id,v_id,'governance_member',true);
 IF q.mode='TEMPORARIA' THEN
  v_expiry:=clock_timestamp()+interval '24 hours';
  INSERT INTO app_private.governance_first_access_control(user_uuid,credential_expires_at) VALUES(p_auth_user_id,v_expiry)
  ON CONFLICT(user_uuid) DO UPDATE SET credential_expires_at=excluded.credential_expires_at;
 ELSE
  UPDATE public.usuarios SET convite_enviado_em=clock_timestamp() WHERE id=v_id;
 END IF;
 -- Pós-condição: nenhum gatilho histórico pode ter criado atribuição oculta.
 IF EXISTS(SELECT 1 FROM public.municipal_user_assignments WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.municipal_user_modules WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.municipal_user_secretariats WHERE user_id=v_id)
 OR EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais WHERE user_id=v_id AND role<>'governance_member')
 THEN RAISE EXCEPTION 'Cadastro sem atribuição não confirmado' USING ERRCODE='42501'; END IF;
 UPDATE app_private.governance_provision_requests SET auth_user_id=p_auth_user_id,finalized_at=clock_timestamp(),finalized_by=v_actor WHERE id=q.id;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(v_actor,v_id,NULL,'USER_PROVISIONED',jsonb_build_object('requested_by',q.actor_uid,'municipality_id',q.municipio_id,
  'mode',q.mode,'request_id',q.id,'account_only',true,'justification',q.account_only_reason,'before',NULL,'after',jsonb_build_object('assignments',0),'credential_expires_at',v_expiry));
 RETURN jsonb_build_object('user_id',v_id,'assignment_id',NULL,'credential_expires_at',v_expiry,'account_only',true);
END $$;

-- Preserva todo o contrato conjunto; a guarda adicional evita finalizar
-- uma reserva isolada por engano pelo caminho legado.
CREATE OR REPLACE FUNCTION app_private.governance_finalize_provision(p_request uuid,p_auth_user_id uuid,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[],p_recovery_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; v_id integer; v_assignment uuid; v_expiry timestamptz; v_actor uuid;
BEGIN
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR q.account_only OR q.finalized_at IS NOT NULL OR p_auth_user_id IS NULL THEN
  RAISE EXCEPTION 'Solicitação não disponível para conclusão' USING ERRCODE='42501'; END IF;
 v_actor:=coalesce(p_recovery_actor,q.actor_uid);
 PERFORM app_private.governance_assert_provision_actor(v_actor,q.municipio_id);
 -- O usuário deve ser a identidade criada após a reserva. O gatilho Auth
 -- vigente cria uma linha institucional ainda sem perfil: não sobrescrever
 -- identidade previamente vinculada ou cadastro com acesso ativo.
 IF NOT EXISTS(SELECT 1 FROM auth.users au WHERE au.id=p_auth_user_id AND lower(au.email)=q.email
 AND au.created_at>=q.created_at AND ((q.mode='CONVITE' AND au.invited_at>=q.created_at) OR (q.mode='TEMPORARIA' AND au.raw_app_meta_data->>'governance_provision_id'=q.id::text)))
 OR NOT EXISTS(SELECT 1 FROM public.usuarios u WHERE u.uuid=p_auth_user_id AND lower(u.email)=q.email
 AND u.primeiro_acesso IS TRUE AND u.perfil_municipal IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.municipal_user_assignments a WHERE a.user_id=u.id))
 THEN RAISE EXCEPTION 'Identidade não corresponde à criação reservada' USING ERRCODE='42501'; END IF;
 IF (p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids) IS DISTINCT FROM (q.name,q.profile,q.secretariat_ids,q.module_ids,q.org_unit_id,q.role_id,q.task_ids) THEN
 RAISE EXCEPTION 'Dados de cadastro inválidos' USING ERRCODE='22023'; END IF;
 -- Ambas as funções legadas competentes são chamadas na mesma transação.
 -- Se a segunda falhar não sobra cadastro com concessão parcial.
 v_id:=public.municipal_governance_register_invited_user(p_auth_user_id,p_name,q.email,p_profile,p_secretariat_ids,p_module_ids);
 -- A identidade recém-criada deve pertencer ao mesmo município do ator.
 IF EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=v_id)
 THEN RAISE EXCEPTION 'Identidade possui vínculo municipal anterior' USING ERRCODE='42501'; END IF;
 INSERT INTO public.vinculos_acesso_municipais(municipio_id,user_id,role,ativo)
 VALUES(q.municipio_id,v_id,'governance_member',true);
 v_assignment:=public.municipal_governance_register_invited_assignment(p_auth_user_id,p_org_unit_id,p_role_id,p_module_ids,p_task_ids,v_actor,q.municipio_id);
 IF q.mode='TEMPORARIA' THEN
  v_expiry:=clock_timestamp()+interval '24 hours';
  INSERT INTO app_private.governance_first_access_control(user_uuid,credential_expires_at) VALUES(p_auth_user_id,v_expiry)
  ON CONFLICT(user_uuid) DO UPDATE SET credential_expires_at=excluded.credential_expires_at;
 ELSE
  UPDATE public.usuarios SET convite_enviado_em=clock_timestamp() WHERE id=v_id;
 END IF;
 UPDATE app_private.governance_provision_requests SET auth_user_id=p_auth_user_id,finalized_at=clock_timestamp(),finalized_by=v_actor WHERE id=q.id;
 INSERT INTO public.municipal_access_audit(actor_user_id,target_user_id,assignment_id,action,details)
 VALUES(v_actor,v_id,v_assignment,'USER_PROVISIONED',jsonb_build_object('requested_by',q.actor_uid,'municipality_id',q.municipio_id,'mode',q.mode,'request_id',q.id,'credential_expires_at',v_expiry));
 RETURN jsonb_build_object('user_id',v_id,'assignment_id',v_assignment,'credential_expires_at',v_expiry);
END
$$;

-- Recuperação reconhece a forma
-- reservada server-side, sem aceitar alteração do exato efeito original.
CREATE OR REPLACE FUNCTION app_private.governance_recover_provision(p_actor uuid,p_municipio uuid,p_request uuid)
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
 IF q.account_only THEN
  v_result:=app_private.governance_finalize_account_only(q.id,v_auth,p_actor);
 ELSE
  v_result:=app_private.governance_finalize_provision(q.id,v_auth,q.name,q.profile,q.secretariat_ids,q.module_ids,q.org_unit_id,q.role_id,q.task_ids,p_actor);
 END IF;
 IF q.mode='TEMPORARIA' THEN
  UPDATE app_private.governance_first_access_control SET credential_expires_at=clock_timestamp(),session_cutoff=clock_timestamp()
   WHERE user_uuid=v_auth;
 END IF;
 RETURN jsonb_build_object('action',CASE WHEN q.mode='TEMPORARIA' THEN 'REEMISSAO_NECESSARIA'
  WHEN q.account_only THEN 'CONTA_RECUPERADA' ELSE 'VINCULO_RECUPERADO' END,
  'user_id',v_result->'user_id','account_only',q.account_only);
END $$;

-- O caminho de conta sem atribuição NÃO aceita os parâmetros legados.
-- Bridges SQL-standard persistem dependência sem abrir USAGE em app_private.
CREATE FUNCTION public.municipal_governance_prepare_account_only_service(
 p_request uuid,p_actor uuid,p_municipio uuid,p_email text,p_mode text,p_name text,p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog
RETURN app_private.governance_prepare_account_only(p_request,p_actor,p_municipio,p_email,p_mode,p_name,p_reason);

CREATE FUNCTION public.municipal_governance_finalize_account_only_service(p_request uuid,p_auth_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog
RETURN app_private.governance_finalize_account_only(p_request,p_auth_user_id);

CREATE FUNCTION public.municipal_governance_account_only_supported()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
RETURN coalesce(public.municipal_governance_is_admin(),false);

REVOKE ALL ON FUNCTION app_private.governance_prepare_account_only(uuid,uuid,uuid,text,text,text,text),app_private.governance_finalize_account_only(uuid,uuid,uuid),
 public.municipal_governance_prepare_account_only_service(uuid,uuid,uuid,text,text,text,text), public.municipal_governance_finalize_account_only_service(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_prepare_account_only(uuid,uuid,uuid,text,text,text,text),app_private.governance_finalize_account_only(uuid,uuid,uuid),
 public.municipal_governance_prepare_account_only_service(uuid,uuid,uuid,text,text,text,text),public.municipal_governance_finalize_account_only_service(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.municipal_governance_account_only_supported() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_account_only_supported() TO authenticated;
COMMIT;
