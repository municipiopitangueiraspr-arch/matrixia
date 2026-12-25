BEGIN;
CREATE FUNCTION app_private.health_acs_reports_v2(p_manage boolean,p_area uuid,p_from date,p_to date,p_unit uuid,p_team uuid,p_professional uuid,p_mode text,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;c record;area uuid;today date;report jsonb;areas uuid[];restricted boolean;
BEGIN
 IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.relatorio.consultar','acs.relatorio.exportar'); END IF;
 IF p_manage IS TRUE THEN
 m:=public.health_current_municipality_id();
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 tenant:=app_private.current_municipio_id();area:=p_area;
 IF area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE id=area AND municipality_id=m) THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 ELSE
 SELECT * INTO c FROM app_private.health_acs_field_context();m:=c.municipality_id;tenant:=c.municipio_id;area:=c.microarea_id;
 IF p_area IS NOT NULL AND p_area<>area THEN RAISE EXCEPTION 'Microárea indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF p_manage IS NOT TRUE AND (p_unit IS NOT NULL OR p_team IS NOT NULL OR p_professional IS NOT NULL) THEN RAISE EXCEPTION 'Filtro gerencial indisponível.' USING ERRCODE='42501';END IF;
 IF p_unit IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_establishments WHERE municipality_id=m AND id=p_unit) OR
 p_team IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_teams WHERE municipality_id=m AND id=p_team) OR
 p_professional IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_professionals WHERE municipality_id=m AND id=p_professional) THEN RAISE EXCEPTION 'Filtro indisponível.' USING ERRCODE='42501';END IF;
 IF p_mode IS NOT NULL AND p_mode NOT IN ('PRESENCIAL','TELEFONE','COMUNICADO') OR p_outcome IS NOT NULL AND p_outcome NOT IN ('REALIZADA','AUSENTE','RECUSA','SEM_CONTATO') THEN RAISE EXCEPTION 'Filtro inválido.' USING ERRCODE='22023';END IF;
 restricted:=area IS NOT NULL OR p_unit IS NOT NULL OR p_team IS NOT NULL OR p_professional IS NOT NULL;
 SELECT coalesce(array_agg(ma.id),'{}'::uuid[]) INTO areas FROM public.health_microareas ma
 LEFT JOIN public.health_teams t ON t.id=ma.team_id AND t.municipality_id=m WHERE ma.municipality_id=m
 AND (area IS NULL OR ma.id=area) AND (p_unit IS NULL OR t.establishment_id=p_unit) AND (p_team IS NULL OR t.id=p_team)
 AND (p_professional IS NULL OR EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=m AND a.professional_id=p_professional
 AND a.microarea_id=ma.id AND a.role_id='ACS' AND a.active AND a.valid_from<=app_private.health_catalog_today(m) AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(m))));
 today:=app_private.health_catalog_today(m);
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>today OR p_to-p_from>365 THEN RAISE EXCEPTION 'Escolha período de até 366 dias, sem data futura.' USING ERRCODE='22023';END IF;
 WITH lots AS MATERIALIZED(
 SELECT l.id,app_private.acs_lot_progress(m,tenant,l.id) AS stage, territorio_previa.avaliar_uso_acs_lote(tenant,l.id) AS classification
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON l.id=x.municipal_lot_id AND l.municipio_id=x.municipio_id
 WHERE x.municipality_id=m AND x.municipio_id=tenant AND x.microarea_id IS NOT NULL AND(NOT restricted OR x.microarea_id=ANY(areas)) AND l.registration_status<>'INATIVO'
 ), hh AS MATERIALIZED(SELECT * FROM app_private.acs_current_households h WHERE h.municipality_id=m AND(NOT restricted OR h.microarea_id=ANY(areas))),
 ff AS MATERIALIZED(SELECT * FROM app_private.acs_current_families f WHERE f.municipality_id=m AND(NOT restricted OR f.microarea_id=ANY(areas))),
 pp AS MATERIALIZED(SELECT * FROM app_private.acs_current_people p WHERE p.municipality_id=m AND(NOT restricted OR p.microarea_id=ANY(areas))),
 cc AS MATERIALIZED(SELECT * FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND v.contact_date BETWEEN p_from AND p_to AND(p_area IS NULL AND p_manage IS TRUE OR v.microarea_id=area) AND (p_unit IS NULL OR v.establishment_id=p_unit) AND (p_team IS NULL OR v.team_id=p_team) AND (p_professional IS NULL OR v.professional_id=p_professional) AND (p_mode IS NULL OR v.mode=p_mode) AND (p_outcome IS NULL OR v.outcome=p_outcome) AND(p_manage IS TRUE OR v.actor_uid=auth.uid())),
 tt AS MATERIALIZED(SELECT * FROM app_private.acs_field_tasks t WHERE t.municipality_id=m AND t.status='ABERTA' AND(NOT restricted OR app_private.acs_report_subject_area(m,t.subject_type,t.subject_id)=ANY(areas))),
 nn AS MATERIALIZED(SELECT * FROM app_private.health_needs n WHERE n.municipality_id=m AND(NOT restricted OR EXISTS(SELECT 1 FROM pp WHERE pp.id=n.pessoa_id))),
 st AS MATERIALIZED(SELECT t.* FROM app_private.acs_search_tasks t JOIN nn ON nn.id=t.need_id WHERE t.status='ABERTA'),
 dd AS MATERIALIZED(SELECT * FROM app_private.health_demands d WHERE d.municipality_id=m AND CASE WHEN p_manage IS TRUE THEN NOT restricted OR EXISTS(SELECT 1 FROM pp WHERE pp.id=d.pessoa_id) ELSE d.creator_uid=auth.uid() END)
 SELECT jsonb_build_object('from',p_from,'to',p_to,'as_of',today,'area_id',area,
 'scope',CASE WHEN p_manage IS TRUE THEN 'GESTAO' ELSE 'ACS' END,
 'lots',(SELECT count(*) FROM lots),'lot_stages',(SELECT jsonb_build_object('etapa1',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa1'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa1'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa1'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa1'='NAO_RESIDENCIAL')),'etapa2',jsonb_build_object('CONCLUIDO',count(*) FILTER(WHERE stage->>'etapa2'='CONCLUIDO'),'PARCIAL',count(*) FILTER(WHERE stage->>'etapa2'='PARCIAL'),'NAO_AVALIADO',count(*) FILTER(WHERE stage->>'etapa2'='NAO_AVALIADO'),'NAO_RESIDENCIAL',count(*) FILTER(WHERE stage->>'etapa2'='NAO_RESIDENCIAL'))) FROM lots),
 'households',(SELECT count(*) FROM hh),'families',(SELECT count(*) FROM ff),'people',(SELECT count(DISTINCT id) FROM pp),
 'declared_residents',(SELECT coalesce(sum(declared_residents),0) FROM hh),
 'contacts',(SELECT count(*) FROM cc),'contacts_by_mode',(SELECT coalesce(jsonb_object_agg(mode,n),'{}') FROM(SELECT mode,count(*) AS n FROM cc GROUP BY mode)x),
 'contacts_by_outcome',(SELECT coalesce(jsonb_object_agg(outcome,n),'{}') FROM(SELECT outcome,count(*) AS n FROM cc GROUP BY outcome)x),
 'visits_realized',(SELECT count(*) FROM cc WHERE mode='PRESENCIAL' AND outcome='REALIZADA'),
 'returns_open',(SELECT count(*) FROM tt WHERE kind='RETORNO'),'visits_planned',(SELECT count(*) FROM tt WHERE kind='VISITA'),'agenda_overdue',(SELECT count(*) FROM tt WHERE due_date<today),
 'followups_open',(SELECT count(*) FROM app_private.acs_followups f WHERE f.municipality_id=m AND f.status='ABERTO' AND(NOT restricted OR EXISTS(SELECT 1 FROM pp WHERE pp.id=f.pessoa_id))),
 'needs_pending',(SELECT count(*) FROM nn WHERE status='PENDENTE'),'needs_verification',(SELECT count(*) FROM nn WHERE status='VERIFICACAO'),
 'search_open',(SELECT count(*) FROM st),'search_overdue',(SELECT count(*) FROM st WHERE due_date<today),
 'demands_open',(SELECT count(*) FROM dd WHERE status IN('ENVIADA','RECEBIDA','DEVOLVIDA','ACEITA_AGUARDANDO','AGENDADA','NAO_COMPARECEU')),'demands_by_status',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM(SELECT status,count(*) n FROM dd GROUP BY status)x),
 'needs_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM nn WHERE status IN('PENDENTE','VERIFICACAO') AND NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,'PESSOA',pessoa_id))) ELSE NULL END,
 'agenda_unassigned',CASE WHEN p_manage IS TRUE THEN (SELECT count(*) FROM tt WHERE NOT app_private.acs_area_operational(m,app_private.acs_report_subject_area(m,subject_type,subject_id))) ELSE NULL END,
 'unlinked_households',CASE WHEN p_manage IS TRUE AND NOT restricted THEN (SELECT count(*) FROM hh WHERE microarea_id IS NULL) ELSE NULL END,
 'buildings',(SELECT count(DISTINCT b.municipal_building_id) FROM public.municipal_building_lot_links b JOIN lots l ON l.id=b.municipal_lot_id WHERE b.municipio_id=tenant),
 'classified_lots',(SELECT count(*) FROM lots WHERE classification IN ('RESIDENCIAL_POTENCIAL','NAO_RESIDENCIAL','USO_MISTO')),
 'residential_lots',(SELECT count(*) FROM lots WHERE classification='RESIDENCIAL_POTENCIAL'),
 'nonresidential_lots',(SELECT count(*) FROM lots WHERE classification='NAO_RESIDENCIAL'),
 'mixed_lots',(SELECT count(*) FROM lots WHERE classification='USO_MISTO'),
 'lots_pending',(SELECT count(*) FROM lots WHERE coalesce(classification,'REVISAR') NOT IN ('RESIDENCIAL_POTENCIAL','NAO_RESIDENCIAL','USO_MISTO')),
 'visits_unsuccessful',(SELECT count(*) FROM cc WHERE mode='PRESENCIAL' AND outcome<>'REALIZADA'),
 'returns_overdue',(SELECT count(*) FROM tt WHERE kind='RETORNO' AND due_date<today),
 'demands_completed',(SELECT count(*) FROM dd WHERE status='REALIZADA'),
 'death_pending',(SELECT count(*) FROM app_private.acs_member_movements v WHERE v.municipality_id=m AND v.kind='OBITO' AND v.status='PENDENTE' AND (NOT restricted OR EXISTS(SELECT 1 FROM ff WHERE id=v.source_family_id))),
 'identity_pending',(SELECT count(*) FROM app_private.acs_identity_reviews v WHERE v.municipality_id=m AND v.status='PENDENTE' AND (NOT restricted OR EXISTS(SELECT 1 FROM ff WHERE id=v.family_id))),
 'scope_note','Indicadores locais. Unidade/equipe/profissional: cobertura atual das microáreas vinculadas; contatos no vínculo histórico e período, modalidade e resultado. Demais indicadores são posição atual; não equivalem a produção e-SUS.'
 ) INTO report;
 RETURN report;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_reports_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_reports_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text) TO authenticated;
CREATE FUNCTION public.health_acs_reports_v2(p_manage boolean,p_area uuid,p_from date,p_to date,p_unit uuid,p_team uuid,p_professional uuid,p_mode text,p_outcome text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_reports_v2(p_manage,p_area,p_from,p_to,p_unit,p_team,p_professional,p_mode,p_outcome)$$;
REVOKE ALL ON FUNCTION public.health_acs_reports_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_reports_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_reports(p_manage boolean,p_area uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_reports_v2(p_manage,p_area,p_from,p_to,NULL,NULL,NULL,NULL,NULL)$$;
CREATE FUNCTION app_private.health_acs_report_options() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();
BEGIN IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
RETURN jsonb_build_object('units',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name) ORDER BY name),'[]') FROM public.health_establishments WHERE municipality_id=m),
'teams',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'label',name,'unit_id',establishment_id) ORDER BY name),'[]') FROM public.health_teams WHERE municipality_id=m),
'professionals',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'label',u.nome) ORDER BY u.nome),'[]') FROM public.health_professionals p JOIN public.usuarios u ON u.id=p.user_id WHERE p.municipality_id=m AND EXISTS(SELECT 1 FROM public.health_professional_assignments a WHERE a.municipality_id=m AND a.professional_id=p.id AND a.role_id='ACS')));
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_report_options() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_report_options() TO authenticated;
CREATE FUNCTION public.health_acs_report_options() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_report_options()$$;
REVOKE ALL ON FUNCTION public.health_acs_report_options() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_report_options() TO authenticated;
CREATE FUNCTION app_private.health_acs_reports_export_v2(p_manage boolean,p_area uuid,p_from date,p_to date,p_unit uuid,p_team uuid,p_professional uuid,p_mode text,p_outcome text,p_format text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;m uuid;
BEGIN
IF p_format IS NULL OR p_format NOT IN ('CSV','IMPRESSAO') THEN RAISE EXCEPTION 'Formato inválido.' USING ERRCODE='22023';END IF;
IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.relatorio.exportar');END IF;
result:=app_private.health_acs_reports_v2(p_manage,p_area,p_from,p_to,p_unit,p_team,p_professional,p_mode,p_outcome);
IF p_manage IS TRUE THEN m:=public.health_current_municipality_id(); ELSE SELECT municipality_id INTO m FROM app_private.health_acs_field_context();END IF;
INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data) VALUES(m,auth.uid(),'RELATORIO',gen_random_uuid(),'EXPORTAR_'||p_format,jsonb_build_object('from',p_from,'to',p_to,'scope',result->>'scope','area',p_area,'unit',p_unit,'team',p_team,'professional',p_professional,'mode',p_mode,'outcome',p_outcome));
RETURN result;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_reports_export_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_reports_export_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text,text) TO authenticated;
CREATE FUNCTION public.health_acs_reports_export_v2(p_manage boolean,p_area uuid,p_from date,p_to date,p_unit uuid,p_team uuid,p_professional uuid,p_mode text,p_outcome text,p_format text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_reports_export_v2(p_manage,p_area,p_from,p_to,p_unit,p_team,p_professional,p_mode,p_outcome,p_format)$$;
REVOKE ALL ON FUNCTION public.health_acs_reports_export_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_reports_export_v2(boolean,uuid,date,date,uuid,uuid,uuid,text,text,text) TO authenticated;
CREATE FUNCTION app_private.health_acs_audit_v2(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer,p_record uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();tz text;result jsonb;total integer;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>app_private.health_catalog_today(m) OR p_to-p_from>365 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR length(coalesce(p_entity,''))>60 OR length(coalesce(p_action,''))>80 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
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
 UNION ALL SELECT e.decision_operation,e.decided_by,'MOVIMENTACAO',e.member_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_member_movements e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.decision_operation,e.decision_by,'MUDANCA_FAMILIAR',e.family_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_family_moves e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.id,e.actor_uid,'IDENTIDADE',e.family_id,'SOLICITAR_REVISAO',e.created_at FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m
 UNION ALL SELECT e.decision_operation,e.decided_by,'IDENTIDADE',e.family_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.service_id,e.actor_uid,'CATALOGO_SERVICO',e.service_id,'VERSAO_'||e.revision,e.created_at FROM app_private.health_service_revisions e JOIN app_private.health_service_catalog s ON s.id=e.service_id WHERE s.municipality_id=m
 UNION ALL SELECT e.rule_id,e.actor_uid,'REGRA_BUSCA',e.rule_id,'VERSAO_'||e.revision,e.created_at FROM app_private.health_search_rule_revisions e JOIN app_private.health_search_rules r ON r.id=e.rule_id WHERE r.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'COMPLEMENTO_ESUS',c.subject_id,'VERSAO_'||e.version,e.created_at FROM app_private.acs_esus_complement_events e JOIN app_private.acs_esus_complements c ON c.id=e.complement_id WHERE c.municipality_id=m
 ), filtered AS MATERIALIZED(SELECT e.*,u.nome AS actor_name,
 (EXISTS(SELECT 1 FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.id=e.id AND a.old_data IS NOT NULL) OR (e.action ~ '^(VERSAO|REVISAO)_[2-9][0-9]*$|^(VERSAO|REVISAO)_1[0-9]+$')) AS has_before,
 (EXISTS(SELECT 1 FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.id=e.id AND a.new_data IS NOT NULL) OR (e.action ~ '^(VERSAO|REVISAO)_[1-9][0-9]*$')) AS has_after
 FROM events e LEFT JOIN public.usuarios u ON u.uuid=e.actor_uid WHERE e.occurred_at>=(p_from::timestamp AT TIME ZONE tz) AND e.occurred_at<((p_to+1)::timestamp AT TIME ZONE tz) AND(p_actor IS NULL OR e.actor_uid=p_actor) AND(p_entity IS NULL OR e.entity_type=p_entity) AND(p_record IS NULL OR e.entity_id=p_record) AND(p_action IS NULL OR e.action=p_action))
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.occurred_at DESC,x.entity_type,x.id,x.action),'[]') FROM(SELECT * FROM filtered ORDER BY occurred_at DESC,entity_type,id,action LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_audit_v2(date,date,uuid,text,integer,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_audit_v2(date,date,uuid,text,integer,integer,uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_audit_v2(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer,p_record uuid,p_action text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_v2(p_from,p_to,p_actor,p_entity,p_offset,p_limit,p_record,p_action)$$;
REVOKE ALL ON FUNCTION public.health_acs_audit_v2(date,date,uuid,text,integer,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_audit_v2(date,date,uuid,text,integer,integer,uuid,text) TO authenticated;
COMMIT;
