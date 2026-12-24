-- Fase 10A: relatórios locais, consultas paginadas e diagnóstico de atribuições.
BEGIN;
-- Projeção privada da população canônica atual. Não confundir cadastro antigo
-- do Censo com vínculo canônico; não materializar outra fonte de verdade.
CREATE VIEW app_private.acs_current_households AS
 SELECT h.id,h.canonical_municipality_id AS municipality_id,h.canonical_municipio_id AS municipio_id,h.municipal_lot_id AS lot_id,
 h.municipal_building_id AS building_id,h.unit_reference,h.address_line,h.address_number,h.address_complement,h.neighborhood,h.declared_residents,
 CASE WHEN EXISTS(SELECT 1 FROM public.municipal_building_lot_links b WHERE b.municipio_id=h.canonical_municipio_id AND b.municipal_lot_id=h.municipal_lot_id AND b.municipal_building_id=h.municipal_building_id) AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL' THEN x.microarea_id END AS microarea_id,l.registry_code
 FROM public.census_households h JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 LEFT JOIN public.health_microarea_lot_links x ON x.municipal_lot_id=l.id AND x.municipio_id=l.municipio_id AND x.municipality_id=h.canonical_municipality_id
 WHERE h.active AND h.canonical_municipality_id IS NOT NULL AND l.registration_status<>'INATIVO';
CREATE VIEW app_private.acs_current_families AS
 SELECT f.id,f.family_reference,f.declared_members,f.household_id,h.municipality_id,h.municipio_id,h.lot_id,h.building_id,h.microarea_id,h.registry_code,h.unit_reference
 FROM public.census_families f JOIN app_private.acs_current_households h ON h.id=f.household_id AND h.municipality_id=f.canonical_municipality_id WHERE f.active;
CREATE VIEW app_private.acs_current_people AS
 SELECT p.id,p.nome_completo AS name,m.id AS member_id,f.id AS family_id,f.household_id,f.municipality_id,f.municipio_id,f.lot_id,f.building_id,f.microarea_id,f.registry_code,f.unit_reference,f.family_reference
 FROM public.census_family_members m JOIN app_private.acs_current_families f ON f.id=m.family_id AND f.municipality_id=m.canonical_municipality_id
 JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=f.municipality_id WHERE m.valid_until IS NULL AND p.situacao_cadastral='ativa';
REVOKE ALL ON app_private.acs_current_households,app_private.acs_current_families,app_private.acs_current_people FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_report_subject_area(p_m uuid,p_kind text,p_id uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_kind
 WHEN 'PESSOA' THEN (SELECT microarea_id FROM app_private.acs_current_people WHERE municipality_id=p_m AND id=p_id)
 WHEN 'FAMILIA' THEN (SELECT microarea_id FROM app_private.acs_current_families WHERE municipality_id=p_m AND id=p_id)
 WHEN 'DOMICILIO' THEN (SELECT microarea_id FROM app_private.acs_current_households WHERE municipality_id=p_m AND id=p_id)
 WHEN 'LOTE' THEN (SELECT x.microarea_id FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id WHERE x.municipality_id=p_m AND x.municipal_lot_id=p_id AND l.registration_status<>'INATIVO') END
$$;
REVOKE ALL ON FUNCTION app_private.acs_report_subject_area(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_area_operational(p_m uuid,p_area uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.health_microareas ma JOIN public.health_teams t ON t.id=ma.team_id AND t.municipality_id=ma.municipality_id
 JOIN public.health_establishments e ON e.id=t.establishment_id AND e.municipality_id=t.municipality_id
 JOIN public.health_professional_assignments a ON a.microarea_id=ma.id AND a.team_id=t.id AND a.establishment_id=e.id AND a.municipality_id=ma.municipality_id
 JOIN public.health_professionals p ON p.id=a.professional_id AND p.municipality_id=a.municipality_id
 JOIN public.usuarios u ON u.id=p.user_id JOIN public.municipalities mu ON mu.id=ma.municipality_id
 WHERE ma.id=p_area AND ma.municipality_id=p_m AND ma.active AND t.active AND e.active AND a.active AND p.active AND u.ativo
 AND a.role_id='ACS' AND EXISTS(SELECT 1 FROM public.municipal_roles r WHERE r.id=a.role_id AND r.is_active) AND a.valid_from<=app_private.health_catalog_today(p_m) AND(a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(p_m))
 AND EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v WHERE v.user_id=u.id AND v.municipio_id=mu.tenant_municipio_id AND v.ativo))
$$;
REVOKE ALL ON FUNCTION app_private.acs_area_operational(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_reports(p_manage boolean,p_area uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;c record;area uuid;today date;report jsonb;
BEGIN
 IF p_manage IS TRUE THEN
 m:=public.health_current_municipality_id();
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 tenant:=app_private.current_municipio_id();area:=p_area;
 IF area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE id=area AND municipality_id=m) THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 ELSE
 SELECT * INTO c FROM app_private.health_acs_field_context();m:=c.municipality_id;tenant:=c.municipio_id;area:=c.microarea_id;
 IF p_area IS NOT NULL AND p_area<>area THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 today:=app_private.health_catalog_today(m);
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>today OR p_to-p_from>365 THEN RAISE EXCEPTION 'Escolha período de até 366 dias, sem data futura.' USING ERRCODE='22023';END IF;
 WITH lots AS MATERIALIZED(
 SELECT l.id,app_private.acs_lot_progress(m,tenant,l.id) AS stage
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
 WHERE x.municipality_id=m AND x.municipio_id=tenant AND x.microarea_id IS NOT NULL AND(area IS NULL OR x.microarea_id=area) AND l.registration_status<>'INATIVO'
 ), hh AS MATERIALIZED(SELECT * FROM app_private.acs_current_households h WHERE h.municipality_id=m AND(area IS NULL OR h.microarea_id=area)),
 ff AS MATERIALIZED(SELECT * FROM app_private.acs_current_families f WHERE f.municipality_id=m AND(area IS NULL OR f.microarea_id=area)),
 pp AS MATERIALIZED(SELECT * FROM app_private.acs_current_people p WHERE p.municipality_id=m AND(area IS NULL OR p.microarea_id=area)),
 cc AS MATERIALIZED(SELECT * FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND v.contact_date BETWEEN p_from AND p_to AND(area IS NULL OR v.microarea_id=area) AND(p_manage IS TRUE OR v.actor_uid=auth.uid())),
 tt AS MATERIALIZED(SELECT * FROM app_private.acs_field_tasks t WHERE t.municipality_id=m AND t.status='ABERTA' AND(area IS NULL OR app_private.acs_report_subject_area(m,t.subject_type,t.subject_id)=area)),
 nn AS MATERIALIZED(SELECT * FROM app_private.health_needs n WHERE n.municipality_id=m AND(area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=n.pessoa_id))),
 st AS MATERIALIZED(SELECT t.* FROM app_private.acs_search_tasks t JOIN nn ON nn.id=t.need_id WHERE t.status='ABERTA'),
 dd AS MATERIALIZED(SELECT * FROM app_private.health_demands d WHERE d.municipality_id=m AND CASE WHEN p_manage IS TRUE THEN area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=d.pessoa_id) ELSE d.creator_uid=auth.uid() END AND d.status IN('ENVIADA','ACEITA_AGUARDANDO','AGENDADA','NAO_COMPARECEU'))
 SELECT jsonb_build_object('from',p_from,'to',p_to,'as_of',today,'area_id',area,
 'scope',CASE WHEN p_manage IS TRUE THEN 'GESTAO' ELSE 'ACS' END,
 'lots',(SELECT count(*) FROM lots),'lot_stages',(SELECT jsonb_build_object('etapa1',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa1'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa1'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa1'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa1'='NAO_RESIDENCIAL')),'etapa2',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa2'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa2'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa2'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa2'='NAO_RESIDENCIAL'))) FROM lots),
 'households',(SELECT count(*) FROM hh),'families',(SELECT count(*) FROM ff),'people',(SELECT count(DISTINCT id) FROM pp),
 'declared_residents',(SELECT coalesce(sum(declared_residents),0) FROM hh),
 'contacts',(SELECT count(*) FROM cc),'contacts_by_mode',(SELECT coalesce(jsonb_object_agg(mode,n),'{}') FROM(SELECT mode,count(*) AS n FROM cc GROUP BY mode)x),
 'contacts_by_outcome',(SELECT coalesce(jsonb_object_agg(outcome,n),'{}') FROM(SELECT outcome,count(*) AS n FROM cc GROUP BY outcome)x),
 'visits_realized',(SELECT count(*) FROM cc WHERE mode='PRESENCIAL' AND outcome='REALIZADA'),
 'returns_open',(SELECT count(*) FROM tt WHERE kind='RETORNO'),'visits_planned',(SELECT count(*) FROM tt WHERE kind='VISITA'),'agenda_overdue',(SELECT count(*) FROM tt WHERE due_date<today),
 'followups_open',(SELECT count(*) FROM app_private.acs_followups f WHERE f.municipality_id=m AND f.status='ABERTO' AND(area IS NULL OR EXISTS(SELECT 1 FROM pp WHERE pp.id=f.pessoa_id))),
 'needs_pending',(SELECT count(*) FROM nn WHERE status='PENDENTE'),'needs_verification',(SELECT count(*) FROM nn WHERE status='VERIFICACAO'),
 'search_open',(SELECT count(*) FROM st),'search_overdue',(SELECT count(*) FROM st WHERE due_date<today),
 'demands_open',(SELECT count(*) FROM dd),'demands_by_status',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM(SELECT status,count(*) n FROM dd GROUP BY status)x),
 'needs_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM nn WHERE status IN('PENDENTE','VERIFICACAO') AND NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,'PESSOA',pessoa_id))) ELSE NULL END,
 'agenda_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM tt WHERE NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,subject_type,subject_id))) ELSE NULL END,
 'unlinked_households',CASE WHEN p_manage IS TRUE AND area IS NULL THEN (SELECT count(*) FROM hh WHERE microarea_id IS NULL) ELSE NULL END,
 'scope_note','Indicadores operacionais locais; não equivalem a produção e-SUS ou indicadores nacionais.'
 ) INTO report;
 RETURN report;
END$$;
-- Lista nominal somente ACS em microárea vigente; filtros e paginação no servidor.
CREATE FUNCTION app_private.health_acs_directory(p_kind text,p_query text,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;total integer;q text:=lower(btrim(coalesce(p_query,'')));
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Mapa operacional indisponível.' USING ERRCODE='42501';END IF;
 IF p_kind IS NULL OR p_kind NOT IN('DOMICILIO','FAMILIA','PESSOA') OR length(q)>100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 WITH records AS MATERIALIZED(
 SELECT h.id,h.id AS household_id,h.lot_id,h.building_id,h.registry_code,h.unit_reference AS label,h.address_line AS context,NULL::uuid AS family_id,NULL::uuid AS member_id FROM app_private.acs_current_households h WHERE p_kind='DOMICILIO' AND h.municipality_id=c.municipality_id AND h.microarea_id=c.microarea_id
 UNION ALL SELECT f.id,f.household_id,f.lot_id,f.building_id,f.registry_code,f.family_reference,f.unit_reference,f.id,NULL::uuid FROM app_private.acs_current_families f WHERE p_kind='FAMILIA' AND f.municipality_id=c.municipality_id AND f.microarea_id=c.microarea_id
 UNION ALL SELECT p.id,p.household_id,p.lot_id,p.building_id,p.registry_code,p.name,p.family_reference,p.family_id,p.member_id FROM app_private.acs_current_people p WHERE p_kind='PESSOA' AND p.municipality_id=c.municipality_id AND p.microarea_id=c.microarea_id
 ), filtered AS MATERIALIZED(SELECT * FROM records WHERE q='' OR strpos(lower(label),q)>0 OR strpos(lower(coalesce(registry_code,'')),q)>0 OR strpos(lower(coalesce(context,'')),q)>0)
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.id),'[]') FROM(SELECT * FROM filtered ORDER BY label,id LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('items',result,'total',total,'offset',p_offset,'limit',p_limit,'map_version_id',c.map_version_id);
END$$;
-- Gestor recebe apenas metadados de auditoria, não os snapshots de PII.
CREATE FUNCTION app_private.health_acs_audit_list(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();tz text;result jsonb;total integer;
BEGIN
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>app_private.health_catalog_today(m) OR p_to-p_from>365 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR length(coalesce(p_entity,''))>60 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 SELECT timezone INTO tz FROM public.municipalities WHERE id=m;
 WITH events AS MATERIALIZED(
 SELECT id,actor_uid,entity_type,entity_id,action,occurred_at FROM app_private.acs_registration_audit WHERE municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'DEMANDA',e.demand_id,e.action,e.created_at FROM app_private.health_demand_events e JOIN app_private.health_demands d ON d.id=e.demand_id WHERE d.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'NECESSIDADE',e.need_id,e.action,e.created_at FROM app_private.health_need_events e JOIN app_private.health_needs n ON n.id=e.need_id WHERE n.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'BUSCA_ATIVA',e.task_id,e.action,e.created_at FROM app_private.acs_search_attempts e JOIN app_private.acs_search_tasks t ON t.id=e.task_id JOIN app_private.health_needs n ON n.id=t.need_id WHERE n.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'ACOMPANHAMENTO',e.followup_id,e.action,e.created_at FROM app_private.acs_followup_events e JOIN app_private.acs_followups f ON f.id=e.followup_id WHERE f.municipality_id=m
 UNION ALL SELECT e.operation_id,e.actor_uid,'CONTATO',e.contact_id,'REVISAO_'||e.version,e.created_at FROM app_private.acs_contact_revisions e JOIN app_private.acs_field_contacts v ON v.id=e.contact_id WHERE v.municipality_id=m
 UNION ALL SELECT e.operation_id,e.actor_uid,'AGENDA',e.task_id,e.action,e.created_at FROM app_private.acs_task_events e JOIN app_private.acs_field_tasks t ON t.id=e.task_id WHERE t.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'MOVIMENTACAO',e.member_id,e.kind,e.created_at FROM app_private.acs_member_movements e WHERE e.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'MUDANCA_FAMILIAR',e.family_id,e.kind,e.created_at FROM app_private.acs_family_moves e WHERE e.municipality_id=m
 ), filtered AS MATERIALIZED(SELECT e.*,u.nome AS actor_name FROM events e LEFT JOIN public.usuarios u ON u.uuid=e.actor_uid WHERE e.occurred_at>=(p_from::timestamp AT TIME ZONE tz) AND e.occurred_at<((p_to+1)::timestamp AT TIME ZONE tz) AND(p_actor IS NULL OR e.actor_uid=p_actor) AND(p_entity IS NULL OR e.entity_type=p_entity))
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.occurred_at DESC,x.entity_type,x.id),'[]') FROM(SELECT * FROM filtered ORDER BY occurred_at DESC,entity_type,id LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;
-- Lista de pendências sem agente não contém nome, CPF, motivo clínico nem endereço.
CREATE FUNCTION app_private.health_acs_unassigned(p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();total integer;result jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 WITH rows AS MATERIALIZED(
 SELECT n.id,'NECESSIDADE'::text AS kind,n.status,n.updated_at,app_private.acs_report_subject_area(m,'PESSOA',n.pessoa_id) AS area_id FROM app_private.health_needs n WHERE n.municipality_id=m AND n.status IN('PENDENTE','VERIFICACAO')
 UNION ALL SELECT t.id,'AGENDA',t.status,t.updated_at,app_private.acs_report_subject_area(m,t.subject_type,t.subject_id) FROM app_private.acs_field_tasks t WHERE t.municipality_id=m AND t.status='ABERTA'
 ), filtered AS MATERIALIZED(SELECT r.*,ma.code AS area_code,CASE WHEN r.area_id IS NULL THEN 'SEM_VINCULO_TERRITORIAL_ATUAL' ELSE 'SEM_ATRIBUICAO_OPERACIONAL' END AS issue FROM rows r LEFT JOIN public.health_microareas ma ON ma.id=r.area_id AND ma.municipality_id=m WHERE NOT app_private.acs_area_operational(m,r.area_id))
 SELECT(SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.kind,x.id),'[]') FROM(SELECT * FROM filtered ORDER BY updated_at DESC,kind,id LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;
CREATE FUNCTION public.health_acs_reports(p_manage boolean,p_area uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_reports(p_manage,p_area,p_from,p_to)$$;
REVOKE ALL ON FUNCTION public.health_acs_reports(boolean,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_reports(boolean,uuid,date,date) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_reports(boolean,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_reports(boolean,uuid,date,date) TO authenticated;
CREATE FUNCTION public.health_acs_directory(p_kind text,p_query text,p_offset integer,p_limit integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_directory(p_kind,p_query,p_offset,p_limit)$$;
REVOKE ALL ON FUNCTION public.health_acs_directory(text,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_directory(text,text,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_directory(text,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_directory(text,text,integer,integer) TO authenticated;
CREATE FUNCTION public.health_acs_audit_list(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_list(p_from,p_to,p_actor,p_entity,p_offset,p_limit)$$;
REVOKE ALL ON FUNCTION public.health_acs_audit_list(date,date,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_audit_list(date,date,uuid,text,integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_audit_list(date,date,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_audit_list(date,date,uuid,text,integer,integer) TO authenticated;
CREATE FUNCTION public.health_acs_unassigned(p_offset integer,p_limit integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_unassigned(p_offset,p_limit)$$;
REVOKE ALL ON FUNCTION public.health_acs_unassigned(integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_unassigned(integer,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_unassigned(integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_unassigned(integer,integer) TO authenticated;
COMMIT;
