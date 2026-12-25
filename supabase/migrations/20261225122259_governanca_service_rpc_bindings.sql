-- Corrige 42501 no primeiro acesso/provisionamento sem abrir app_private.
-- Os 11 RPCs de serviço continuam SECURITY INVOKER. O corpo SQL-standard
-- RETURN é resolvido na criação e armazena dependência ao helper exato;
-- a execução ainda exige EXECUTE no helper e executa as guardas existentes.
-- PostgreSQL 14+; no projeto 17. Não concede USAGE, tabelas ou novos escopos.
BEGIN;
-- bridge:municipal_governance_approve_delegate_begin_service
CREATE OR REPLACE FUNCTION public.municipal_governance_approve_delegate_begin_service(p_request uuid, p_actor uuid, p_municipio uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_approve_delegate_begin(p_request,p_actor,p_municipio);

REVOKE ALL ON FUNCTION public.municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_approve_delegate_finish_service
CREATE OR REPLACE FUNCTION public.municipal_governance_approve_delegate_finish_service(p_request uuid, p_actor uuid, p_municipio uuid, p_auth_user uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_approve_delegate_finish(p_request,p_actor,p_municipio,p_auth_user);

REVOKE ALL ON FUNCTION public.municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_begin_first_access_service
CREATE OR REPLACE FUNCTION public.municipal_governance_begin_first_access_service(p_auth_user_id uuid, p_session_id text, p_operation_id uuid)
 RETURNS void
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_begin_first_access(p_auth_user_id,p_session_id,p_operation_id);

REVOKE ALL ON FUNCTION public.municipal_governance_begin_first_access_service(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_begin_first_access_service(uuid,text,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_begin_reissue_service
CREATE OR REPLACE FUNCTION public.municipal_governance_begin_reissue_service(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_begin_reissue(p_actor,p_municipio,p_request,p_operation);

REVOKE ALL ON FUNCTION public.municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_credential_queue_service
CREATE OR REPLACE FUNCTION public.municipal_governance_credential_queue_service(p_actor uuid, p_municipio uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_credential_queue(p_actor,p_municipio);

REVOKE ALL ON FUNCTION public.municipal_governance_credential_queue_service(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_credential_queue_service(uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_finalize_provision_service
CREATE OR REPLACE FUNCTION public.municipal_governance_finalize_provision_service(p_request uuid, p_auth_user_id uuid, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[])
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_finalize_provision(p_request,p_auth_user_id,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids);

REVOKE ALL ON FUNCTION public.municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[]) TO service_role;
-- endbridge

-- bridge:municipal_governance_finish_first_access_service
CREATE OR REPLACE FUNCTION public.municipal_governance_finish_first_access_service(p_auth_user_id uuid, p_operation_id uuid, p_nome text, p_telefone text)
 RETURNS void
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_finish_first_access(p_auth_user_id,p_operation_id,p_nome,p_telefone);

REVOKE ALL ON FUNCTION public.municipal_governance_finish_first_access_service(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_finish_first_access_service(uuid,uuid,text,text) TO service_role;
-- endbridge

-- bridge:municipal_governance_finish_reissue_service
CREATE OR REPLACE FUNCTION public.municipal_governance_finish_reissue_service(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_finish_reissue(p_actor,p_municipio,p_request,p_operation);

REVOKE ALL ON FUNCTION public.municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_prepare_provision_service
CREATE OR REPLACE FUNCTION public.municipal_governance_prepare_provision_service(p_request uuid, p_actor uuid, p_municipio uuid, p_email text, p_mode text, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[])
 RETURNS void
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_prepare_provision(p_request,p_actor,p_municipio,p_email,p_mode,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids);

REVOKE ALL ON FUNCTION public.municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[]) TO service_role;
-- endbridge

-- bridge:municipal_governance_recover_provision_service
CREATE OR REPLACE FUNCTION public.municipal_governance_recover_provision_service(p_actor uuid, p_municipio uuid, p_request uuid)
 RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_recover_provision(p_actor,p_municipio,p_request);

REVOKE ALL ON FUNCTION public.municipal_governance_recover_provision_service(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_recover_provision_service(uuid,uuid,uuid) TO service_role;
-- endbridge

-- bridge:municipal_governance_release_provision_service
CREATE OR REPLACE FUNCTION public.municipal_governance_release_provision_service(p_request uuid)
 RETURNS boolean
 LANGUAGE sql SECURITY INVOKER
 SET search_path TO 'pg_catalog'
RETURN app_private.governance_release_provision(p_request);

REVOKE ALL ON FUNCTION public.municipal_governance_release_provision_service(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.municipal_governance_release_provision_service(uuid) TO service_role;
-- endbridge

-- Validar o contrato sem ampliar permissões nem mutar dados de negócio.
DO $$
DECLARE r record; w oid; h oid;
BEGIN
 FOR r IN SELECT * FROM (VALUES
   ('public.municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid)','app_private.governance_approve_delegate_begin(uuid,uuid,uuid)'),
   ('public.municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid)','app_private.governance_approve_delegate_finish(uuid,uuid,uuid,uuid)'),
   ('public.municipal_governance_begin_first_access_service(uuid,text,uuid)','app_private.governance_begin_first_access(uuid,text,uuid)'),
   ('public.municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid)','app_private.governance_begin_reissue(uuid,uuid,uuid,uuid)'),
   ('public.municipal_governance_credential_queue_service(uuid,uuid)','app_private.governance_credential_queue(uuid,uuid)'),
   ('public.municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[])','app_private.governance_finalize_provision(uuid,uuid,text,text,text[],text[],text,text,text[],uuid)'),
   ('public.municipal_governance_finish_first_access_service(uuid,uuid,text,text)','app_private.governance_finish_first_access(uuid,uuid,text,text)'),
   ('public.municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid)','app_private.governance_finish_reissue(uuid,uuid,uuid,uuid)'),
   ('public.municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[])','app_private.governance_prepare_provision(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[])'),
   ('public.municipal_governance_recover_provision_service(uuid,uuid,uuid)','app_private.governance_recover_provision(uuid,uuid,uuid)'),
   ('public.municipal_governance_release_provision_service(uuid)','app_private.governance_release_provision(uuid)')
 ) AS v(wrapper,helper)
 LOOP
  w:=to_regprocedure(r.wrapper);h:=to_regprocedure(r.helper);
  IF w IS NULL OR h IS NULL OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc WHERE oid=w AND NOT prosecdef AND prosqlbody IS NOT NULL)
    OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_depend WHERE classid='pg_catalog.pg_proc'::regclass AND objid=w AND refclassid='pg_catalog.pg_proc'::regclass AND refobjid=h)
    OR NOT has_function_privilege('service_role',w,'EXECUTE')
    OR NOT has_function_privilege('service_role',h,'EXECUTE')
    OR has_function_privilege('anon',w,'EXECUTE') OR has_function_privilege('authenticated',w,'EXECUTE')
    OR has_function_privilege('anon',h,'EXECUTE') OR has_function_privilege('authenticated',h,'EXECUTE')
  THEN RAISE EXCEPTION 'Contrato de serviço governança incompleto: %',r.wrapper; END IF;
 END LOOP;
END $$;
COMMIT;
