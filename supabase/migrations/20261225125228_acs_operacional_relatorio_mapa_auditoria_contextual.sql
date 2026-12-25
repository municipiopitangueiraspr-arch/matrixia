-- Current geographic coverage, never a clinical or patient map.
BEGIN;
CREATE FUNCTION app_private.health_acs_report_map(p_manage boolean,p_area uuid,p_unit uuid,p_team uuid,p_professional uuid,p_map uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;area uuid;c record;v uuid;items jsonb;total integer;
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
  SELECT l.id,l.registry_code,ma.code AS microarea, f.geometria_wgs84 AS geom
   FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
   JOIN public.health_microareas ma ON ma.id=x.microarea_id AND ma.municipality_id=m
   LEFT JOIN public.health_teams t ON t.id=ma.team_id AND t.municipality_id=m
   LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=tenant AND f.versao_id=v AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
   WHERE x.municipality_id=m AND x.municipio_id=tenant AND l.registration_status<>'INATIVO'
   AND (area IS NULL OR ma.id=area) AND (p_unit IS NULL OR t.establishment_id=p_unit) AND (p_team IS NULL OR t.id=p_team)
   AND (p_professional IS NULL OR EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=m AND a.professional_id=p_professional
     AND a.microarea_id=ma.id AND a.role_id='ACS' AND a.active AND a.valid_from<=app_private.health_catalog_today(m) AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(m))))
 ), selected AS MATERIALIZED (
 SELECT id,registry_code,microarea,geom FROM base ORDER BY registry_code NULLS LAST,id LIMIT p_limit OFFSET p_offset
 ), enriched AS MATERIALIZED (
 SELECT id,registry_code,microarea,territorio_previa.avaliar_uso_acs_lote(tenant,id) AS eligibility,
 app_private.acs_lot_progress(m,tenant,id) AS progress,
 CASE WHEN geom IS NOT NULL THEN extensions.ST_AsGeoJSON(geom)::jsonb END AS geometry FROM selected
 ), page AS (
 SELECT id,registry_code,microarea,eligibility,progress->>'etapa1' AS etapa1,progress->>'etapa2' AS etapa2,geometry FROM enriched
 )
 SELECT (SELECT count(*) FROM base),(SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY registry_code NULLS LAST,id),'[]') FROM page) INTO total,items;
 RETURN jsonb_build_object('map_version_id',v,'items',items,'total',total,'offset',p_offset,'limit',p_limit);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) TO authenticated;
CREATE FUNCTION public.health_acs_report_map(p_manage boolean,p_area uuid,p_unit uuid,p_team uuid,p_professional uuid,p_map uuid,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_report_map(p_manage,p_area,p_unit,p_team,p_professional,p_map,p_offset,p_limit) $$;
REVOKE ALL ON FUNCTION public.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_report_map(boolean,uuid,uuid,uuid,uuid,uuid,integer,integer) TO authenticated;

-- Named contextual selection, manager-only. No documents, clinical attributes or
-- values from the previous/current audit payload. Labels are not returned in CSV.
CREATE FUNCTION app_private.health_acs_audit_targets(p_kind text,p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();q text:=lower(btrim(p_query));items jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('PESSOA','FAMILIA','DOMICILIO') OR q IS NULL OR length(q) NOT BETWEEN 3 AND 100 THEN RAISE EXCEPTION 'Informe ao menos três letras ou números.' USING ERRCODE='22023';END IF;
 WITH targets AS (
  SELECT DISTINCT p.id,p.name AS label,p.family_reference AS context FROM app_private.acs_current_people p WHERE p_kind='PESSOA' AND p.municipality_id=m
  UNION ALL SELECT f.id,f.family_reference,f.unit_reference FROM app_private.acs_current_families f WHERE p_kind='FAMILIA' AND f.municipality_id=m
  UNION ALL SELECT h.id,h.unit_reference,h.registry_code FROM app_private.acs_current_households h WHERE p_kind='DOMICILIO' AND h.municipality_id=m
 )
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') INTO items FROM (SELECT * FROM targets WHERE position(q IN lower(coalesce(label,'')||' '||coalesce(context,'')))>0 ORDER BY label,id LIMIT 25)x;
 RETURN items;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_audit_targets(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_audit_targets(text,text) TO authenticated;
CREATE FUNCTION public.health_acs_audit_targets(p_kind text,p_query text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_targets(p_kind,p_query)$$;
REVOKE ALL ON FUNCTION public.health_acs_audit_targets(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_audit_targets(text,text) TO authenticated;
COMMIT;
