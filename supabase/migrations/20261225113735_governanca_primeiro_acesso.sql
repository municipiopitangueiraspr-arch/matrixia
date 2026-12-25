-- Primeiro acesso: decisão persistida no banco, nunca em user_metadata.
BEGIN;
-- Não armazenar senhas, tokens ou hashes. A sessão de credencial provisória
-- nunca se torna autorizada após a conclusão, mesmo se o JWT ainda não expirou.
CREATE TABLE app_private.governance_first_access_control(
 user_uuid uuid PRIMARY KEY,
 operation_id uuid,
 operation_kind text CHECK(operation_kind IN ('PRIMEIRO_ACESSO','REEMISSAO')),
 reserved_until timestamptz,
 session_cutoff timestamptz,
 credential_expires_at timestamptz,
 CHECK ((operation_id IS NULL) = (reserved_until IS NULL)),
 CHECK ((operation_id IS NULL) = (operation_kind IS NULL))
);
ALTER TABLE app_private.governance_first_access_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.governance_first_access_control FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.governance_session_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS (
  SELECT 1 FROM app_private.governance_first_access_control c
  WHERE c.user_uuid=auth.uid() AND c.session_cutoff IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id::text=auth.jwt()->>'session_id'
   AND s.user_id=c.user_uuid AND s.created_at>c.session_cutoff
   AND (s.not_after IS NULL OR s.not_after>now()))
 )
$$;
REVOKE ALL ON FUNCTION app_private.governance_session_ready() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_session_ready() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION app_private.governance_identity_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_session_ready() AND EXISTS (
  SELECT 1 FROM public.usuarios u
  WHERE u.uuid=auth.uid() AND u.ativo IS TRUE AND u.primeiro_acesso IS NOT TRUE
 )
$$;
REVOKE ALL ON FUNCTION app_private.governance_identity_ready() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_identity_ready() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION app_private.current_user_id()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id FROM public.usuarios u
 WHERE u.uuid=auth.uid() AND u.ativo IS TRUE AND u.primeiro_acesso IS NOT TRUE
 AND app_private.governance_session_ready()
 ORDER BY u.id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.municipal_user_has_role(p_role_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND EXISTS(
 SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 WHERE u.uuid=auth.uid() AND u.ativo IS TRUE AND a.role_id=p_role_id
 AND a.active IS TRUE AND r.is_active IS TRUE AND o.is_active IS TRUE
 AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until,current_date))
$$;
CREATE OR REPLACE FUNCTION public.municipal_user_has_module(p_module_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND (public.municipal_governance_is_admin() OR EXISTS(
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
 SELECT app_private.governance_identity_ready() AND (public.municipal_governance_is_admin() OR EXISTS(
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

-- Uma política existente de equipes/microáreas não chamava o helper de identidade.
CREATE OR REPLACE FUNCTION public.municipal_health_territory_can_manage()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready() AND (
 public.municipal_governance_is_admin() OR EXISTS (
 SELECT 1 FROM public.municipal_user_assignments a JOIN public.usuarios u ON u.id=a.user_id
 JOIN public.municipal_roles r ON r.id=a.role_id JOIN public.municipal_org_units o ON o.id=a.org_unit_id
 WHERE u.uuid=auth.uid() AND u.ativo IS TRUE AND a.active IS TRUE AND a.role_id='UNIT_MANAGER'
 AND a.org_unit_id='ssvs' AND r.is_active IS TRUE AND o.is_active IS TRUE
 AND current_date BETWEEN a.valid_from AND COALESCE(a.valid_until,current_date)))
$$;
REVOKE EXECUTE ON FUNCTION public.municipal_health_territory_can_manage() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.municipal_health_territory_can_manage() TO authenticated;

-- Estado de onboarding mínimo, acessível exclusivamente pelo titular.
CREATE FUNCTION app_private.governance_first_access_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT jsonb_build_object('status',
  CASE WHEN u.ativo IS NOT TRUE THEN 'BLOQUEADO' WHEN u.primeiro_acesso IS TRUE AND EXISTS(SELECT 1 FROM app_private.governance_first_access_control c WHERE c.user_uuid=u.uuid AND c.credential_expires_at<=now()) THEN 'CREDENCIAL_EXPIRADA' WHEN NOT app_private.governance_session_ready() THEN 'NOVA_SESSAO' WHEN u.primeiro_acesso IS TRUE THEN 'PENDENTE' ELSE 'LIBERADO' END,
  'nome',u.nome,'telefone',u.telefone)
 FROM public.usuarios u WHERE u.uuid=auth.uid() ORDER BY u.id LIMIT 1),
 jsonb_build_object('status','SEM_VINCULO'))
$$;
REVOKE ALL ON FUNCTION app_private.governance_first_access_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_first_access_status() TO authenticated;
CREATE FUNCTION public.municipal_governance_first_access_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_first_access_status()
$$;
REVOKE ALL ON FUNCTION public.municipal_governance_first_access_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_first_access_status() TO authenticated;

-- O RPC legado não comprova alteração da credencial: nunca mais conclui.
CREATE OR REPLACE FUNCTION public.municipal_governance_complete_first_access()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Conclua o primeiro acesso pelo serviço autenticado' USING ERRCODE='42501'; END
$$;
REVOKE ALL ON FUNCTION public.municipal_governance_complete_first_access() FROM PUBLIC,anon,authenticated,service_role;
-- Reserva exclusiva antes da alteração no Auth; prazo maior que a execução
-- máxima da Edge Function. Falha não libera o acesso e pode ser repetida com
-- a senha atual após o prazo. O UUID da operação não contém segredo.
CREATE FUNCTION app_private.governance_begin_first_access(p_user uuid,p_session text,p_operation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_operation IS NULL OR NOT EXISTS(SELECT 1 FROM auth.sessions s
 WHERE s.user_id=p_user AND s.id::text=p_session AND (s.not_after IS NULL OR s.not_after>now())
 AND NOT EXISTS(SELECT 1 FROM app_private.governance_first_access_control c WHERE c.user_uuid=p_user AND c.session_cutoff>=s.created_at))
 OR NOT EXISTS(SELECT 1 FROM public.usuarios u WHERE u.uuid=p_user AND u.ativo IS TRUE AND u.primeiro_acesso IS TRUE)
 OR EXISTS(SELECT 1 FROM app_private.governance_first_access_control c WHERE c.user_uuid=p_user AND c.credential_expires_at<=now())
 THEN RAISE EXCEPTION 'Primeiro acesso indisponível' USING ERRCODE='42501'; END IF;
 INSERT INTO app_private.governance_first_access_control(user_uuid,operation_id,operation_kind,reserved_until)
 VALUES(p_user,p_operation,'PRIMEIRO_ACESSO',clock_timestamp()+interval '10 minutes')
 ON CONFLICT(user_uuid) DO UPDATE SET operation_id=excluded.operation_id,operation_kind=excluded.operation_kind,reserved_until=excluded.reserved_until
 WHERE (governance_first_access_control.operation_id IS NULL OR governance_first_access_control.reserved_until<clock_timestamp())
 AND (governance_first_access_control.credential_expires_at IS NULL OR governance_first_access_control.credential_expires_at>clock_timestamp())
 AND (governance_first_access_control.session_cutoff IS NULL OR EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id::text=p_session AND s.user_id=p_user AND s.created_at>governance_first_access_control.session_cutoff));
 IF NOT FOUND THEN RAISE EXCEPTION 'Já existe uma conclusão em andamento' USING ERRCODE='55P03'; END IF;
END
$$;
CREATE FUNCTION app_private.governance_finish_first_access(p_user uuid,p_operation uuid,p_nome text,p_telefone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_user IS NULL OR p_operation IS NULL OR length(btrim(coalesce(p_nome,''))) NOT BETWEEN 2 AND 160
 OR length(btrim(coalesce(p_telefone,''))) > 30 THEN RAISE EXCEPTION 'Dados inválidos' USING ERRCODE='22023'; END IF;
 UPDATE app_private.governance_first_access_control SET session_cutoff=clock_timestamp(),credential_expires_at=NULL,operation_id=NULL,operation_kind=NULL,reserved_until=NULL
 WHERE user_uuid=p_user AND operation_id=p_operation AND operation_kind='PRIMEIRO_ACESSO' AND reserved_until>=clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de primeiro acesso inválida' USING ERRCODE='42501'; END IF;
 UPDATE public.usuarios SET nome=btrim(p_nome),telefone=nullif(btrim(coalesce(p_telefone,'')),''),primeiro_acesso=false,perfil_completo=true,
 convite_aceito_em=coalesce(convite_aceito_em,now()),senha_alterada_em=now(),updated_at=now()
 WHERE uuid=p_user AND ativo IS TRUE AND primeiro_acesso IS TRUE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Primeiro acesso não pendente' USING ERRCODE='42501'; END IF;
END
$$;
CREATE FUNCTION public.municipal_governance_begin_first_access_service(p_auth_user_id uuid,p_session_id text,p_operation_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_begin_first_access(p_auth_user_id,p_session_id,p_operation_id)
$$;
CREATE FUNCTION public.municipal_governance_finish_first_access_service(p_auth_user_id uuid,p_operation_id uuid,p_nome text,p_telefone text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_finish_first_access(p_auth_user_id,p_operation_id,p_nome,p_telefone)
$$;
REVOKE ALL ON FUNCTION app_private.governance_begin_first_access(uuid,text,uuid),app_private.governance_finish_first_access(uuid,uuid,text,text),
 public.municipal_governance_begin_first_access_service(uuid,text,uuid),public.municipal_governance_finish_first_access_service(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_begin_first_access(uuid,text,uuid),app_private.governance_finish_first_access(uuid,uuid,text,text),
 public.municipal_governance_begin_first_access_service(uuid,text,uuid),public.municipal_governance_finish_first_access_service(uuid,uuid,text,text) TO service_role;

-- Impede Lado Cliente de modificar os indicadores diretamente, mesmo se uma policy legada permitir editar perfil.
CREATE FUNCTION app_private.governance_guard_first_access_update() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF current_user IN ('authenticated','anon') AND
 (NEW.primeiro_acesso IS DISTINCT FROM OLD.primeiro_acesso OR NEW.perfil_completo IS DISTINCT FROM OLD.perfil_completo OR NEW.senha_alterada_em IS DISTINCT FROM OLD.senha_alterada_em OR NEW.convite_aceito_em IS DISTINCT FROM OLD.convite_aceito_em) THEN
 RAISE EXCEPTION 'Estado do primeiro acesso controlado pelo servidor' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER governance_guard_first_access_update BEFORE UPDATE ON public.usuarios
FOR EACH ROW EXECUTE FUNCTION app_private.governance_guard_first_access_update();
COMMIT;
