-- Seleção contextual de visitas no mapa, sem abrir o diretório/retaguarda.
BEGIN;
CREATE FUNCTION app_private.health_acs_map_visit_subjects(p_lot uuid,p_building uuid,p_map uuid,p_kind text,p_query text DEFAULT '',p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; l jsonb; q text:=lower(btrim(coalesce(p_query,''))); items jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.agendar','acs.visita.registrar','acs.visita.consultar','acs.visita.corrigir');
 IF p_kind IS NULL OR p_kind NOT IN('LOTE','DOMICILIO','FAMILIA','PESSOA') OR p_lot IS NULL OR p_map IS NULL OR length(q)>100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000
 THEN RAISE EXCEPTION 'Seleção indisponível' USING ERRCODE='22023';END IF;
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS DISTINCT FROM p_map THEN RAISE EXCEPTION 'Mapa operacional mudou. Atualize o mapa.' USING ERRCODE='40001';END IF;
 l:=app_private.acs_contact_subject('LOTE',p_lot);
 IF p_building IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.municipal_building_lot_links b WHERE b.municipio_id=c.municipio_id AND b.municipal_lot_id=p_lot AND b.municipal_building_id=p_building)
 THEN RAISE EXCEPTION 'Edificação indisponível neste lote' USING ERRCODE='42501';END IF;
 IF p_kind='LOTE' THEN
  RETURN CASE WHEN p_offset=0 THEN jsonb_build_array(jsonb_build_object('id',p_lot,'label',l->>'label','context',NULL)) ELSE '[]'::jsonb END;
 END IF;
 -- These views include only canonical current operational records, not the
 -- legacy directory or unscoped population. Each item is revalidated.
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') INTO items FROM (
 SELECT s.id,s.label,s.context FROM (
 SELECT h.id,h.unit_reference label,h.registry_code context FROM app_private.acs_current_households h
 WHERE p_kind='DOMICILIO' AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id AND h.lot_id=p_lot AND (p_building IS NULL OR h.building_id=p_building)
 UNION ALL SELECT f.id,f.family_reference,f.unit_reference FROM app_private.acs_current_families f
 WHERE p_kind='FAMILIA' AND f.municipality_id=c.municipality_id AND f.microarea_id=c.microarea_id AND f.lot_id=p_lot AND (p_building IS NULL OR f.building_id=p_building)
 UNION ALL SELECT p.id,p.name,p.family_reference FROM app_private.acs_current_people p
 WHERE p_kind='PESSOA' AND p.municipality_id=c.municipality_id AND p.microarea_id=c.microarea_id AND p.lot_id=p_lot AND (p_building IS NULL OR p.building_id=p_building)
 )s WHERE (q='' OR strpos(lower(s.label),q)>0) AND app_private.acs_contact_try_subject(p_kind,s.id) IS NOT NULL
 ORDER BY s.label,s.id LIMIT 21 OFFSET p_offset)x;
 RETURN items;
END$$;
CREATE FUNCTION public.health_acs_map_visit_subjects(p_lot uuid,p_building uuid,p_map uuid,p_kind text,p_query text DEFAULT '',p_offset int DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.health_acs_map_visit_subjects(p_lot,p_building,p_map,p_kind,p_query,p_offset)
$$;
REVOKE ALL ON FUNCTION app_private.health_acs_map_visit_subjects(uuid,uuid,uuid,text,text,int),public.health_acs_map_visit_subjects(uuid,uuid,uuid,text,text,int) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_map_visit_subjects(uuid,uuid,uuid,text,text,int),public.health_acs_map_visit_subjects(uuid,uuid,uuid,text,text,int) TO authenticated;
COMMIT;
