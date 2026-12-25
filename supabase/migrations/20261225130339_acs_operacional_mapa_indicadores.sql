-- Projeção efêmera, sem dados nominais, de fatos operacionais por lote.
BEGIN;
CREATE FUNCTION app_private.health_acs_map_indicators(p_area uuid,p_assignment uuid,p_map uuid,p_lots uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; cad boolean; visits boolean; agenda boolean; followup boolean; search boolean; today date; result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL OR p_map IS DISTINCT FROM c.map_version_id OR p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id THEN RAISE EXCEPTION 'Contexto ou mapa alterado.' USING ERRCODE='40001';END IF;
 IF p_lots IS NULL OR cardinality(p_lots) NOT BETWEEN 1 AND 100 OR cardinality(p_lots)<>(SELECT count(DISTINCT a) FROM unnest(p_lots)a) THEN RAISE EXCEPTION 'Seleção de lotes inválida.' USING ERRCODE='23514';END IF;
 IF cardinality(p_lots)<>(SELECT count(*) FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO' AND l.id=ANY(p_lots)) THEN RAISE EXCEPTION 'Lote fora da área autorizada.' USING ERRCODE='42501';END IF;
 cad:=app_private.governance_acs_has_any('acs.cadastro.consultar','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa');
 visits:=app_private.governance_acs_has_any('acs.visita.consultar','acs.visita.corrigir');
 agenda:=app_private.governance_acs_has_any('acs.visita.consultar','acs.visita.registrar','acs.visita.reprogramar');
 followup:=app_private.governance_acs_has_any('acs.acompanhamento.registrar','acs.acompanhamento.consultar');
 search:=app_private.governance_acs_has_any('acs.busca.registrar','acs.busca.consultar');
 today:=app_private.health_catalog_today(c.municipality_id);
 WITH subjects AS MATERIALIZED(
 SELECT 'LOTE'::text AS kind,l AS id,l AS lot_id FROM unnest(p_lots)l
 UNION ALL SELECT 'DOMICILIO',h.id,h.lot_id FROM app_private.acs_current_households h WHERE h.municipality_id=c.municipality_id AND h.municipio_id=c.municipio_id AND h.microarea_id=c.microarea_id AND h.lot_id=ANY(p_lots)
 UNION ALL SELECT 'FAMILIA',f.id,f.lot_id FROM app_private.acs_current_families f WHERE f.municipality_id=c.municipality_id AND f.municipio_id=c.municipio_id AND f.microarea_id=c.microarea_id AND f.lot_id=ANY(p_lots)
 UNION ALL SELECT 'PESSOA',p.id,p.lot_id FROM app_private.acs_current_people p WHERE p.municipality_id=c.municipality_id AND p.municipio_id=c.municipio_id AND p.microarea_id=c.microarea_id AND p.lot_id=ANY(p_lots)
 UNION ALL SELECT 'MEMBRO',p.member_id,p.lot_id FROM app_private.acs_current_people p WHERE cad AND p.municipality_id=c.municipality_id AND p.municipio_id=c.municipio_id AND p.microarea_id=c.microarea_id AND p.lot_id=ANY(p_lots)
 ), update_facts AS (
 SELECT s.lot_id,count(*)::integer AS updates,max(a.occurred_at) AS last_update
 FROM subjects s JOIN app_private.acs_registration_audit a ON a.entity_type=s.kind AND a.entity_id=s.id AND a.municipality_id=c.municipality_id
 WHERE cad AND a.action='UPDATE' GROUP BY s.lot_id
 ), contact_facts AS (
 SELECT s.lot_id,count(*) FILTER(WHERE e.outcome='REALIZADA')::integer AS realized,count(*) FILTER(WHERE e.outcome<>'REALIZADA')::integer AS attempted,max(e.contact_date) AS last_contact,
 max(e.contact_date) FILTER(WHERE e.outcome='REALIZADA') AS last_realized
 FROM subjects s JOIN app_private.acs_field_contacts e ON e.subject_type=s.kind AND e.subject_id=s.id AND e.lot_id=s.lot_id
 WHERE visits AND e.municipality_id=c.municipality_id AND e.municipio_id=c.municipio_id AND e.microarea_id=c.microarea_id GROUP BY s.lot_id
 ), task_facts AS (
 SELECT s.lot_id,count(*) FILTER(WHERE t.kind='VISITA' AND t.status='ABERTA')::integer planned,
 count(*) FILTER(WHERE t.kind='VISITA' AND t.status='ABERTA' AND t.due_date<today)::integer planned_overdue,
 count(*) FILTER(WHERE t.kind='RETORNO' AND t.status='ABERTA')::integer returns_open,
 count(*) FILTER(WHERE t.kind='RETORNO' AND t.status='ABERTA' AND t.due_date<today)::integer returns_overdue,
 count(*) FILTER(WHERE t.kind='RETORNO' AND t.status='CUMPRIDA')::integer returns_done,
 min(t.due_date) FILTER(WHERE t.kind='RETORNO' AND t.status='ABERTA') next_return
 FROM subjects s JOIN app_private.acs_field_tasks t ON t.subject_id=s.id AND t.subject_type=s.kind WHERE agenda AND t.municipality_id=c.municipality_id GROUP BY s.lot_id
 ), follow_facts AS (
 SELECT s.lot_id,count(*) FILTER(WHERE f.status='ABERTO')::integer open_count,count(*) FILTER(WHERE f.status='ENCERRADO')::integer done_count
 FROM subjects s JOIN app_private.acs_followups f ON f.pessoa_id=s.id WHERE followup AND s.kind='PESSOA' AND f.municipality_id=c.municipality_id GROUP BY s.lot_id
 ), search_facts AS (
 SELECT s.lot_id,count(*) FILTER(WHERE t.status='ABERTA')::integer open_count,count(*) FILTER(WHERE t.status='ABERTA' AND t.due_date<today)::integer overdue,count(*) FILTER(WHERE t.status='ENCERRADA')::integer done_count
 FROM subjects s JOIN app_private.health_needs n ON n.pessoa_id=s.id JOIN app_private.acs_search_tasks t ON t.need_id=n.id
 WHERE search AND s.kind='PESSOA' AND n.municipality_id=c.municipality_id GROUP BY s.lot_id
 )
 SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('lot_id',l,
 'cadastro',CASE WHEN cad THEN jsonb_build_object('updates',coalesce(u.updates,0),'last_update',u.last_update) END,
 'visitas',CASE WHEN visits OR agenda THEN jsonb_build_object('realized',CASE WHEN visits THEN coalesce(v.realized,0) END,'attempted',CASE WHEN visits THEN coalesce(v.attempted,0) END,'last_contact',v.last_contact,'last_realized',v.last_realized,'planned',CASE WHEN agenda THEN coalesce(t.planned,0) END,'overdue',CASE WHEN agenda THEN coalesce(t.planned_overdue,0) END) END,
 'retornos',CASE WHEN agenda THEN jsonb_build_object('open',coalesce(t.returns_open,0),'overdue',coalesce(t.returns_overdue,0),'done',coalesce(t.returns_done,0),'next_return',t.next_return) END,
 'acompanhamentos',CASE WHEN followup THEN jsonb_build_object('open',coalesce(f.open_count,0),'done',coalesce(f.done_count,0)) END,
 'buscas',CASE WHEN search THEN jsonb_build_object('open',coalesce(b.open_count,0),'overdue',coalesce(b.overdue,0),'done',coalesce(b.done_count,0)) END))), '[]') INTO result
 FROM unnest(p_lots)l LEFT JOIN update_facts u ON u.lot_id=l LEFT JOIN contact_facts v ON v.lot_id=l LEFT JOIN task_facts t ON t.lot_id=l LEFT JOIN follow_facts f ON f.lot_id=l LEFT JOIN search_facts b ON b.lot_id=l;
 RETURN jsonb_build_object('map_version_id',c.map_version_id,'microarea_id',c.microarea_id,'assignment_id',c.assignment_id,'items',result);
END$$;
CREATE FUNCTION public.health_acs_map_indicators(p_area uuid,p_assignment uuid,p_map uuid,p_lots uuid[]) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_map_indicators(p_area,p_assignment,p_map,p_lots) $$;
REVOKE ALL ON FUNCTION app_private.health_acs_map_indicators(uuid,uuid,uuid,uuid[]),public.health_acs_map_indicators(uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_map_indicators(uuid,uuid,uuid,uuid[]),public.health_acs_map_indicators(uuid,uuid,uuid,uuid[]) TO authenticated;
COMMIT;
