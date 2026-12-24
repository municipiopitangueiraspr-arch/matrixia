-- Amplia somente os metadados auditáveis. Não exibe conteúdo sensível.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.health_acs_audit_list(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer)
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
 UNION ALL SELECT e.decision_operation,e.decided_by,'MOVIMENTACAO',e.member_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_member_movements e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.decision_operation,e.decision_by,'MUDANCA_FAMILIAR',e.family_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_family_moves e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.id,e.actor_uid,'IDENTIDADE',e.family_id,'SOLICITAR_REVISAO',e.created_at FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m
 UNION ALL SELECT e.decision_operation,e.decided_by,'IDENTIDADE',e.family_id,'DECISAO_'||e.status,e.decided_at FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.service_id,e.actor_uid,'CATALOGO_SERVICO',e.service_id,'VERSAO_'||e.revision,e.created_at FROM app_private.health_service_revisions e JOIN app_private.health_service_catalog s ON s.id=e.service_id WHERE s.municipality_id=m
 UNION ALL SELECT e.rule_id,e.actor_uid,'REGRA_BUSCA',e.rule_id,'VERSAO_'||e.revision,e.created_at FROM app_private.health_search_rule_revisions e JOIN app_private.health_search_rules r ON r.id=e.rule_id WHERE r.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'COMPLEMENTO_ESUS',c.subject_id,'VERSAO_'||e.version,e.created_at FROM app_private.acs_esus_complement_events e JOIN app_private.acs_esus_complements c ON c.id=e.complement_id WHERE c.municipality_id=m
 ), filtered AS MATERIALIZED(SELECT e.*,u.nome AS actor_name FROM events e LEFT JOIN public.usuarios u ON u.uuid=e.actor_uid WHERE e.occurred_at>=(p_from::timestamp AT TIME ZONE tz) AND e.occurred_at<((p_to+1)::timestamp AT TIME ZONE tz) AND(p_actor IS NULL OR e.actor_uid=p_actor) AND(p_entity IS NULL OR e.entity_type=p_entity))
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.occurred_at DESC,x.entity_type,x.id,x.action),'[]') FROM(SELECT * FROM filtered ORDER BY occurred_at DESC,entity_type,id,action LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;
COMMIT;
