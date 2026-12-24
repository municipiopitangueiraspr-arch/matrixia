-- Grupo 1: leitura de mapa da microárea explicitamente atribuída.
BEGIN;
CREATE FUNCTION app_private.health_acs_field_context()
RETURNS TABLE(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; n integer;
BEGIN
 IF auth.uid() IS NULL OR current_setting('role',true) IS DISTINCT FROM 'authenticated' THEN
   RAISE EXCEPTION 'Sessão ACS autenticada necessária.' USING ERRCODE='42501'; END IF;
 hm:=public.health_current_municipality_id();t:=app_private.current_municipio_id();
 IF hm IS NULL OR t IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Município de atuação indefinido.' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO n FROM public.health_professional_assignments a JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
 WHERE a.municipality_id=hm AND p.user_id=app_private.current_user_id() AND p.active AND a.role_id='ACS' AND a.active
 AND a.microarea_id IS NOT NULL AND a.valid_from<=app_private.health_catalog_today(hm)
 AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm));
 IF n<>1 THEN RAISE EXCEPTION 'É necessária uma única atribuição ACS vigente de microárea.' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT hm,t,ma.id,ma.code,ma.name,te.name,e.name,a.id,
 (SELECT v.id FROM territorio_previa.versoes_cartograficas v WHERE v.municipio_id=t AND v.estado='PUBLICADA')
 FROM public.health_professional_assignments a JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
 JOIN public.health_microareas ma ON (ma.municipality_id,ma.id)=(a.municipality_id,a.microarea_id)
 JOIN public.health_teams te ON (te.municipality_id,te.id)=(a.municipality_id,a.team_id)
 JOIN public.health_establishments e ON (e.municipality_id,e.id)=(a.municipality_id,a.establishment_id)
 WHERE a.municipality_id=hm AND p.user_id=app_private.current_user_id() AND p.active AND a.role_id='ACS' AND a.active
 AND a.valid_from<=app_private.health_catalog_today(hm) AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm))
 AND app_private.health_acs_can_access_microarea(hm,ma.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'A atribuição ACS não está operacional.' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_context() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_context() TO authenticated;
CREATE FUNCTION public.health_acs_field_context()
RETURNS TABLE(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT * FROM app_private.health_acs_field_context()$$;
REVOKE ALL ON FUNCTION public.health_acs_field_context() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_field_context() TO authenticated;

CREATE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; v_count integer; v_items jsonb;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id
   OR p_versao IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Contexto ou versão cartográfica mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Não existe versão cartográfica operacional publicada.' USING ERRCODE='55000'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO v_count FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO';
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO v_items FROM (
 SELECT l.id,l.registry_code,coalesce(l.property_type_code,'NAO_CLASSIFICADO') AS tipo,
 territorio_previa.avaliar_uso_acs_lote(l.municipio_id,l.id) AS elegibilidade,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometria,
 x.version AS vinculo_version,
 -- Apenas contexto de edificação e situação explícita, sem dados pessoais ou números inventados.
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'uso',territorio_previa.avaliar_uso_acs_edificacao(b.municipio_id,b.id),
   'geometria',CASE WHEN bf.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(bf.geometria_wgs84)::jsonb END) ORDER BY b.id)
   FROM public.municipal_building_lot_links bl JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(bl.municipio_id,bl.municipal_building_id)
   LEFT JOIN territorio_previa.versao_cartografica_feicoes bf ON bf.municipio_id=b.municipio_id AND bf.versao_id=c.map_version_id AND bf.municipal_building_id=b.id AND bf.decisao='INCLUIR'
   WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id AND b.registration_status<>'INATIVA'),'[]') AS edificacoes,
 -- Não derivar conclusão pela geometria ou classificação. O Grupo 2
 -- introduzirá o estado cadastral canônico e sua projeção de progresso.
 'NAO_AVALIADO'::text AS etapa1,'NAO_AVALIADO'::text AS etapa2
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=l.municipio_id AND f.versao_id=c.map_version_id AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset) q;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit,'microarea_id',c.microarea_id,'map_version_id',c.map_version_id);
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) TO authenticated;
CREATE FUNCTION public.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_field_map(p_area,p_assignment,p_versao,p_offset,p_limit)$$;
REVOKE ALL ON FUNCTION public.health_acs_field_map(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_field_map(uuid,uuid,uuid,integer,integer) TO authenticated;
COMMIT;
