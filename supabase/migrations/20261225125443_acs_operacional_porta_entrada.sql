-- Entrada de interface, não autorização de operação. Perfil de campo conhecido
-- continua na tela de configuração quando a última atribuição é encerrada.
BEGIN;
CREATE FUNCTION public.health_acs_entry_profile() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND app_private.governance_identity_ready()
 AND app_private.health_acs_field_profile()
$$;
REVOKE ALL ON FUNCTION public.health_acs_entry_profile() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_entry_profile() TO authenticated;
COMMIT;
