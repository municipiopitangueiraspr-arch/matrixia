-- Opaque fingerprint of the actor's current authorized geographic population.
-- No names, IDs or destinations leave the private function. Read at snapshot
-- boundaries; normal replay still checks exact task and domain scope on each RPC.
BEGIN;
CREATE FUNCTION app_private.health_acs_offline_scope_revision()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; fingerprint text; n bigint;
BEGIN
 SELECT * INTO STRICT c FROM app_private.health_acs_field_context();
 IF auth.uid() IS NULL OR c.assignment_id IS NULL OR c.microarea_id IS NULL OR coalesce(cardinality(app_private.governance_acs_effective_tasks()),0)=0 THEN
 RAISE EXCEPTION 'Lotação indisponível' USING ERRCODE='42501';END IF;
 WITH lots AS MATERIALIZED(
 SELECT l.id,x.version FROM public.health_microarea_lot_links x
 JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ), homes AS MATERIALIZED(
 SELECT h.id,h.lot_id,h.building_id FROM app_private.acs_current_households h JOIN lots l ON l.id=h.lot_id
 WHERE h.municipio_id=c.municipio_id AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id
 ), families AS MATERIALIZED(
 SELECT f.id,f.household_id FROM public.census_families f JOIN homes h ON h.id=f.household_id
 WHERE f.canonical_municipality_id=c.municipality_id AND f.active
 ), subjects AS(
 SELECT jsonb_build_array('LOT',l.id,l.version)::text AS edge FROM lots l
 UNION ALL SELECT jsonb_build_array('BUILDING',b.municipal_lot_id,b.municipal_building_id)::text FROM public.municipal_building_lot_links b JOIN lots l ON l.id=b.municipal_lot_id WHERE b.municipio_id=c.municipio_id
 UNION ALL SELECT jsonb_build_array('HOME',h.id,h.lot_id,h.building_id)::text FROM homes h
 UNION ALL SELECT jsonb_build_array('FAMILY',f.id,f.household_id)::text FROM families f
 UNION ALL SELECT jsonb_build_array('PERSON',p.id,m.id,m.family_id)::text FROM public.census_family_members m JOIN families f ON f.id=m.family_id JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=c.municipality_id
 WHERE m.canonical_municipality_id=c.municipality_id AND m.valid_until IS NULL AND p.situacao_cadastral='ativa'
 ), bounded AS (SELECT edge FROM subjects LIMIT 50001)
 SELECT count(*),encode(extensions.digest(concat_ws('|',c.municipio_id,c.municipality_id,c.microarea_id,c.assignment_id,coalesce(string_agg(edge,E'\n' ORDER BY edge),'')),'sha256'),'hex') INTO n,fingerprint FROM bounded;
 IF n>50000 THEN RAISE EXCEPTION 'Escopo acima do limite de preparação local' USING ERRCODE='54000';END IF;
 RETURN fingerprint;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_scope_revision() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_scope_revision() TO authenticated;
-- Lightweight context for each replay operation, deliberately not usable as a
-- local lease. It does not issue a timeout window or a population fingerprint.
CREATE FUNCTION public.health_acs_offline_runtime()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE c record; tasks text[];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM public.health_acs_field_context();
 tasks:=public.municipal_governance_acs_effective_tasks();
 IF c.assignment_id IS NULL OR c.microarea_id IS NULL OR coalesce(cardinality(tasks),0)=0 THEN RAISE EXCEPTION 'Lotação indisponível' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('userId',auth.uid(),'context',to_jsonb(c),'tasks',to_jsonb(tasks));
END $$;
REVOKE ALL ON FUNCTION public.health_acs_offline_runtime() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_offline_runtime() TO authenticated;
CREATE OR REPLACE FUNCTION public.health_acs_offline_lease()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE runtime jsonb; issued timestamptz:=statement_timestamp();
BEGIN
 runtime:=public.health_acs_offline_runtime();
 RETURN runtime||jsonb_build_object('version',1,'scopeRevision',app_private.health_acs_offline_scope_revision(),'issuedAt',floor(extract(epoch FROM issued)*1000),'expiresAt',floor(extract(epoch FROM issued+interval '12 hours')*1000));
END $$;
REVOKE ALL ON FUNCTION public.health_acs_offline_lease() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_offline_lease() TO authenticated;
COMMIT;
