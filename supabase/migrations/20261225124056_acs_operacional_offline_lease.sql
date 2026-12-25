-- Short-lived server-issued scope. The lease is informational for local
-- encryption only; it never grants authority to any server-side operation.
BEGIN;
CREATE FUNCTION public.health_acs_offline_lease()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE c record; tasks text[]; issued timestamptz:=statement_timestamp();
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM public.health_acs_field_context();
 tasks:=public.municipal_governance_acs_effective_tasks();
 IF c.assignment_id IS NULL OR c.microarea_id IS NULL OR coalesce(cardinality(tasks),0)=0 THEN
 RAISE EXCEPTION 'Não há lotação e jornadas autorizadas' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('version',1,'userId',auth.uid(),'context',to_jsonb(c),'tasks',to_jsonb(tasks),
 'issuedAt',floor(extract(epoch FROM issued)*1000),'expiresAt',floor(extract(epoch FROM issued+interval '12 hours')*1000));
END $$;
REVOKE ALL ON FUNCTION public.health_acs_offline_lease() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_offline_lease() TO authenticated;
COMMIT;
