BEGIN;
CREATE OR REPLACE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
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
 stage.progress->>'etapa1' AS etapa1,stage.progress->>'etapa2' AS etapa2
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 CROSS JOIN LATERAL (SELECT app_private.acs_lot_progress(c.municipality_id,c.municipio_id,l.id) AS progress) stage
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=l.municipio_id AND f.versao_id=c.map_version_id AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset) q;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit,'microarea_id',c.microarea_id,'map_version_id',c.map_version_id);
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) TO authenticated;
COMMIT;
