-- Read-path performance only: preserve canonical identity, live scopes, exact geometries and stage rules.
BEGIN;
CREATE INDEX IF NOT EXISTS acs_map_households_building_active_idx
 ON public.census_households(canonical_municipality_id,canonical_municipio_id,municipal_lot_id,municipal_building_id,id)
 WHERE active AND canonical_municipality_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS acs_map_families_household_active_idx
 ON public.census_families(canonical_municipality_id,household_id,id)
 WHERE active AND canonical_municipality_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS acs_map_pending_identity_family_idx
 ON app_private.acs_identity_reviews(family_id) WHERE status='PENDENTE';
CREATE INDEX IF NOT EXISTS acs_map_pending_move_family_idx
 ON app_private.acs_member_movements(source_family_id) WHERE status='PENDENTE';

-- Evaluate each building once, not once per expression expanded from a lateral SELECT.
CREATE OR REPLACE FUNCTION app_private.acs_lot_progress(p_home_mun uuid,p_tenant uuid,p_lot uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;all1 boolean;all2 boolean;any_data boolean;eligibility text;
BEGIN
 eligibility:=territorio_previa.avaliar_uso_acs_lote(p_tenant,p_lot);
 IF eligibility='NAO_RESIDENCIAL' THEN RETURN jsonb_build_object('etapa1','NAO_RESIDENCIAL','etapa2','NAO_RESIDENCIAL');END IF;
 WITH buildings AS MATERIALIZED(
 SELECT app_private.acs_building_progress(p_home_mun,p_tenant,p_lot,b.id) AS x
 FROM public.municipal_building_lot_links l JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(l.municipio_id,l.municipal_building_id)
 WHERE l.municipio_id=p_tenant AND l.municipal_lot_id=p_lot AND b.registration_status<>'INATIVA'
 )
 SELECT count(*),bool_and(x->>'etapa1'='CONCLUIDO'),bool_and(x->>'etapa2'='CONCLUIDO'),bool_or(x->>'etapa1' IN('PARCIAL','CONCLUIDO')) INTO n,all1,all2,any_data
 FROM buildings WHERE x->>'etapa1'<>'NAO_RESIDENCIAL';
 RETURN jsonb_build_object('etapa1',CASE WHEN n>0 AND all1 AND eligibility IN('RESIDENCIAL_POTENCIAL','USO_MISTO') THEN 'CONCLUIDO' WHEN any_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END,
 'etapa2',CASE WHEN n>0 AND all2 AND eligibility IN('RESIDENCIAL_POTENCIAL','USO_MISTO') THEN 'CONCLUIDO' WHEN any_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END);
END$$;
REVOKE ALL ON FUNCTION app_private.acs_lot_progress(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Page stable identifiers first; only the bounded page receives PostGIS JSON,
-- building context and progress. Revision detects changed membership/order between pages.
CREATE OR REPLACE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; v_count integer; v_items jsonb; v_revision text;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar','acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.esus.complementar');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id
   OR p_versao IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Contexto ou versão cartográfica mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Não existe versão cartográfica operacional publicada.' USING ERRCODE='55000'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 WITH base AS MATERIALIZED(
 SELECT l.id,l.registry_code,l.street_name,l.address_number,l.neighborhood_name,l.property_type_code,l.municipio_id,x.version
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ), page AS MATERIALIZED(
 SELECT * FROM base ORDER BY registry_code NULLS LAST,id LIMIT p_limit OFFSET p_offset
 ), enriched AS MATERIALIZED(
 SELECT l.id,l.registry_code,concat_ws(' · ',nullif(l.street_name,''),nullif(l.address_number,''),nullif(l.neighborhood_name,'')) AS endereco,coalesce(l.property_type_code,'NAO_CLASSIFICADO') AS tipo,
 territorio_previa.avaliar_uso_acs_lote(l.municipio_id,l.id) AS elegibilidade,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometria,
 l.version AS vinculo_version,coalesce((SELECT observed_use<>'NAO_CONFIRMADO' FROM app_private.acs_territory_observations o WHERE o.municipio_id=c.municipio_id AND o.microarea_id=c.microarea_id AND o.lot_id=l.id ORDER BY revision DESC LIMIT 1),false) AS reconhecido,
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'uso',territorio_previa.avaliar_uso_acs_edificacao(b.municipio_id,b.id),
 'geometria',CASE WHEN bf.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(bf.geometria_wgs84)::jsonb END) ORDER BY b.id)
 FROM public.municipal_building_lot_links bl JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(bl.municipio_id,bl.municipal_building_id)
 LEFT JOIN territorio_previa.versao_cartografica_feicoes bf ON bf.municipio_id=b.municipio_id AND bf.versao_id=c.map_version_id AND bf.municipal_building_id=b.id AND bf.decisao='INCLUIR'
 WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id AND b.registration_status<>'INATIVA'),'[]') AS edificacoes,
 app_private.acs_lot_progress(c.municipality_id,c.municipio_id,l.id) AS progress
 FROM page l LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=l.municipio_id AND f.versao_id=c.map_version_id AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 ), result AS (
 SELECT id,registry_code,endereco,tipo,elegibilidade,geometria,vinculo_version,reconhecido,edificacoes,progress->>'etapa1' AS etapa1,progress->>'etapa2' AS etapa2 FROM enriched
 )
 SELECT (SELECT count(*) FROM base),
 (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,version,registry_code) ORDER BY id),'[]')::text) FROM base),
 (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') FROM result q)
 INTO v_count,v_revision,v_items;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit,'microarea_id',c.microarea_id,'map_version_id',c.map_version_id,'scope_revision',v_revision);
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) TO authenticated;
-- Report map already enriches a bounded page; add the same membership/order check.
CREATE OR REPLACE FUNCTION app_private.health_acs_report_map(p_manage boolean,p_area uuid,p_unit uuid,p_team uuid,p_professional uuid,p_map uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;area uuid;c record;v uuid;items jsonb;total integer;revision text;
BEGIN
 IF p_manage IS TRUE THEN
  m:=public.health_current_municipality_id();tenant:=app_private.current_municipio_id();area:=p_area;
  IF m IS NULL OR tenant IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
  SELECT id INTO v FROM territorio_previa.versoes_cartograficas WHERE municipio_id=tenant AND estado='PUBLICADA';
 ELSE
  PERFORM app_private.governance_acs_require('acs.relatorio.consultar');
  PERFORM app_private.governance_acs_require('acs.territorio.consultar');
  SELECT * INTO c FROM app_private.health_acs_field_context();m:=c.municipality_id;tenant:=c.municipio_id;area:=c.microarea_id;v:=c.map_version_id;
  IF (p_area IS NOT NULL AND p_area IS DISTINCT FROM area) OR p_unit IS NOT NULL OR p_team IS NOT NULL OR p_professional IS NOT NULL THEN RAISE EXCEPTION 'Filtro territorial não autorizado.' USING ERRCODE='42501';END IF;
 END IF;
 IF area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE municipality_id=m AND id=area)
 OR p_unit IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_establishments WHERE municipality_id=m AND id=p_unit)
 OR p_team IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_teams WHERE municipality_id=m AND id=p_team)
 OR p_professional IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_professionals WHERE municipality_id=m AND id=p_professional)
 THEN RAISE EXCEPTION 'Filtro indisponível.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='22023';END IF;
 IF p_map IS NOT NULL AND p_map IS DISTINCT FROM v THEN RAISE EXCEPTION 'A versão do mapa mudou. Atualize a consulta.' USING ERRCODE='40001';END IF;
 IF v IS NULL THEN RETURN jsonb_build_object('map_version_id',NULL,'items','[]'::jsonb,'total',0,'offset',p_offset,'limit',p_limit);END IF;
 WITH base AS MATERIALIZED (
  SELECT l.id,l.registry_code,ma.code AS microarea,ma.id AS area_id,x.version AS vinculo_version
   FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
   JOIN public.health_microareas ma ON ma.id=x.microarea_id AND ma.municipality_id=m
   LEFT JOIN public.health_teams t ON t.id=ma.team_id AND t.municipality_id=m
   WHERE x.municipality_id=m AND x.municipio_id=tenant AND l.registration_status<>'INATIVO'
   AND (area IS NULL OR ma.id=area) AND (p_unit IS NULL OR t.establishment_id=p_unit) AND (p_team IS NULL OR t.id=p_team)
   AND (p_professional IS NULL OR EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=m AND a.professional_id=p_professional
     AND a.microarea_id=ma.id AND a.role_id='ACS' AND a.active AND a.valid_from<=app_private.health_catalog_today(m) AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(m))))
 ), selected AS MATERIALIZED (
 SELECT id,registry_code,microarea FROM base ORDER BY registry_code NULLS LAST,id LIMIT p_limit OFFSET p_offset
 ), enriched AS MATERIALIZED (
 SELECT p.id,p.registry_code,p.microarea,territorio_previa.avaliar_uso_acs_lote(tenant,p.id) AS eligibility,
 app_private.acs_lot_progress(m,tenant,p.id) AS progress,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometry FROM selected p
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=tenant AND f.versao_id=v AND f.municipal_lot_id=p.id AND f.decisao='INCLUIR'
 ), page AS (
 SELECT id,registry_code,microarea,eligibility,progress->>'etapa1' AS etapa1,progress->>'etapa2' AS etapa2,geometry FROM enriched
 )
 SELECT (SELECT count(*) FROM base),(SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY registry_code NULLS LAST,id),'[]') FROM page),
  (SELECT md5(coalesce(jsonb_agg(jsonb_build_array(id,registry_code,area_id,vinculo_version) ORDER BY id),'[]')::text) FROM base) INTO total,items,revision;
 RETURN jsonb_build_object('map_version_id',v,'items',items,'total',total,'offset',p_offset,'limit',p_limit,'scope_revision',revision);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) TO authenticated;
COMMIT;
