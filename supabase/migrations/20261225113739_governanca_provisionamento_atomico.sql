-- Criação institucional: Auth cria a identidade; o cadastro e concessões
-- são vinculados juntos em uma transação. Nenhuma senha é armazenada aqui.
BEGIN;
-- Vínculo municipal canônico, sem conceder um papel legado de Compras.
ALTER TABLE public.vinculos_acesso_municipais DROP CONSTRAINT app_tenant_memberships_role_check;
ALTER TABLE public.vinculos_acesso_municipais ADD CONSTRAINT app_tenant_memberships_role_check
 CHECK(role IN ('tenant_admin','compras_manager','solicitante','leitor','bibliotecario','governance_member'));
CREATE TABLE app_private.governance_provision_requests(
 id uuid PRIMARY KEY,
 actor_uid uuid NOT NULL,
 municipio_id uuid NOT NULL,
 email text NOT NULL UNIQUE,
 mode text NOT NULL CHECK(mode IN ('CONVITE','TEMPORARIA')),
 name text NOT NULL,
 profile text NOT NULL,
 secretariat_ids text[] NOT NULL,
 module_ids text[] NOT NULL,
 org_unit_id text NOT NULL,
 role_id text NOT NULL,
 task_ids text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 auth_user_id uuid UNIQUE,
 finalized_at timestamptz,
 finalized_by uuid,
 CHECK(email=lower(btrim(email))),
 CHECK((auth_user_id IS NULL)=(finalized_at IS NULL))
);
ALTER TABLE app_private.governance_provision_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.governance_provision_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.governance_assert_provision_actor(p_actor uuid,p_municipio uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_actor IS NULL OR p_municipio IS NULL OR app_private.governance_municipio_for_actor(p_actor) IS DISTINCT FROM p_municipio
 OR NOT EXISTS(SELECT 1 FROM public.usuarios u JOIN public.municipal_user_assignments a ON a.user_id=u.id
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active
 WHERE u.uuid=p_actor AND u.ativo AND u.primeiro_acesso IS NOT TRUE AND a.role_id='SYSTEM_ADMIN' AND a.active
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
 THEN RAISE EXCEPTION 'Administrador municipal vigente obrigatório' USING ERRCODE='42501'; END IF;
END
$$;
CREATE FUNCTION app_private.governance_prepare_provision(p_request uuid,p_actor uuid,p_municipio uuid,p_email text,p_mode text,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM app_private.governance_assert_provision_actor(p_actor,p_municipio);
 IF p_request IS NULL OR p_email IS NULL OR p_email<>lower(btrim(p_email)) OR length(p_email)>254
 OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR p_mode NOT IN ('CONVITE','TEMPORARIA') OR length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 160
 OR cardinality(coalesce(p_module_ids,'{}'))=0 OR p_profile NOT IN ('ADMIN','PREFEITO','SECRETARIO','ADMINISTRATIVO')
 THEN RAISE EXCEPTION 'Dados de provisionamento inválidos' USING ERRCODE='22023'; END IF;
 -- Reserva única de e-mail, inclusive entre chamadas concorrentes.
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=p_email)
 OR EXISTS(SELECT 1 FROM public.usuarios WHERE lower(email)=p_email)
 THEN RAISE EXCEPTION 'Identidade já existente; não será sobrescrita' USING ERRCODE='23505'; END IF;
 INSERT INTO app_private.governance_provision_requests(id,actor_uid,municipio_id,email,mode,name,profile,secretariat_ids,module_ids,org_unit_id,role_id,task_ids)
 VALUES(p_request,p_actor,p_municipio,p_email,p_mode,btrim(p_name),p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids);
END
$$;
CREATE FUNCTION app_private.governance_finalize_provision(p_request uuid,p_auth_user_id uuid,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[],p_recovery_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q app_private.governance_provision_requests%ROWTYPE; v_id integer; v_assignment uuid; v_expiry timestamptz; v_actor uuid;
BEGIN
 SELECT * INTO q FROM app_private.governance_provision_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR q.finalized_at IS NOT NULL OR p_auth_user_id IS NULL THEN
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
-- Reversão somente da reserva quando comprovado que não há identidade Auth.
CREATE FUNCTION app_private.governance_release_provision(p_request uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM app_private.governance_provision_requests q WHERE q.id=p_request AND q.finalized_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM auth.users au WHERE lower(au.email)=q.email)
 AND NOT EXISTS(SELECT 1 FROM public.usuarios u WHERE lower(u.email)=q.email);
 RETURN FOUND;
END
$$;
CREATE FUNCTION public.municipal_governance_prepare_provision_service(p_request uuid,p_actor uuid,p_municipio uuid,p_email text,p_mode text,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[])
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_prepare_provision(p_request,p_actor,p_municipio,p_email,p_mode,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids)
$$;
CREATE FUNCTION public.municipal_governance_finalize_provision_service(p_request uuid,p_auth_user_id uuid,p_name text,p_profile text,
 p_secretariat_ids text[],p_module_ids text[],p_org_unit_id text,p_role_id text,p_task_ids text[])
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_finalize_provision(p_request,p_auth_user_id,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids)
$$;
CREATE FUNCTION public.municipal_governance_release_provision_service(p_request uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_release_provision(p_request)
$$;
REVOKE ALL ON FUNCTION app_private.governance_assert_provision_actor(uuid,uuid),app_private.governance_prepare_provision(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]),
 app_private.governance_finalize_provision(uuid,uuid,text,text,text[],text[],text,text,text[],uuid),app_private.governance_release_provision(uuid),
 public.municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]),
 public.municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[]),
 public.municipal_governance_release_provision_service(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_prepare_provision(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]),
 app_private.governance_finalize_provision(uuid,uuid,text,text,text[],text[],text,text,text[],uuid),app_private.governance_release_provision(uuid),
 public.municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]),
 public.municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[]),
 public.municipal_governance_release_provision_service(uuid) TO service_role;
-- Uma identidade criada pelo gatilho Auth fica pendente até o vínculo inicial.
-- Impede que a própria pessoa finalize antes de o administrador concluir.
CREATE FUNCTION app_private.governance_require_provisioned_onboarding() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.primeiro_acesso IS TRUE AND NEW.primeiro_acesso IS NOT TRUE
 AND EXISTS(SELECT 1 FROM app_private.governance_provision_requests p
 WHERE p.email=lower(OLD.email) AND p.finalized_at IS NULL)
 THEN RAISE EXCEPTION 'Aguarde a conclusão do cadastro institucional' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER governance_require_provisioned_onboarding BEFORE UPDATE ON public.usuarios
FOR EACH ROW EXECUTE FUNCTION app_private.governance_require_provisioned_onboarding();
COMMIT;
