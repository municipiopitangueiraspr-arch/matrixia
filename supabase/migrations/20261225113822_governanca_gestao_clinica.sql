-- Separação de gestão institucional de exercício de autoridade clínica.
-- O gestor da estrutura continua podendo configurar unidades/equipes e
-- concessões. Decisões nominais exigem papel Saúde na mesma atribuição.
BEGIN;
CREATE FUNCTION app_private.governance_health_clinical_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_identity_ready()
 AND app_private.current_municipio_id() IS NOT NULL
 AND app_private.current_municipio_id()=app_private.governance_municipio_for_actor(auth.uid())
 AND EXISTS(SELECT 1 FROM public.municipal_user_assignments a
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id='census'
 JOIN public.municipal_modules m ON m.id=am.module_id
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id AND o.is_active
 WHERE a.user_id=app_private.current_user_id() AND a.active
 AND a.role_id IN ('HEALTH_MANAGER','UNIT_MANAGER')
 -- Estas operações têm alcance municipal, portanto não basta um setor/UBS.
 AND o.id='ssvs' AND o.unit_type='SECRETARIA'
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date))
$$;
REVOKE ALL ON FUNCTION app_private.governance_health_clinical_manager() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION app_private.governance_health_clinical_manager() TO authenticated;
CREATE FUNCTION public.health_governance_can_manage_clinical()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT app_private.governance_health_clinical_manager()
$$;
REVOKE ALL ON FUNCTION public.health_governance_can_manage_clinical() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.health_governance_can_manage_clinical() TO authenticated;
-- As definições a seguir reproduzem as operações já versionadas e só
-- substituem a condição de gestão global por autoridade Saúde explícita.
CREATE OR REPLACE FUNCTION app_private.acs_manager_identity_candidate(r app_private.acs_identity_reviews)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cpf text;cns text;ids uuid[];p public.pessoas;
BEGIN
 IF NOT app_private.governance_health_clinical_manager() OR NOT app_private.health_catalog_scope(r.municipality_id) THEN RAISE EXCEPTION 'Revisão indisponível.' USING ERRCODE='42501';END IF;
 cpf:=app_private.health_acs_normalize_id('CPF',r.submitted->>'cpf');cns:=app_private.health_acs_normalize_id('CNS',r.submitted->>'cns');
 IF cpf IS NULL AND cns IS NULL THEN RETURN NULL;END IF;
 SELECT array_agg(DISTINCT i.pessoa_id) INTO ids FROM public.pessoa_identificadores i WHERE i.situacao='ativo'
 AND((cpf IS NOT NULL AND i.tipo='CPF' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex')) OR(cns IS NOT NULL AND i.tipo='CNS' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex')));
 IF cardinality(ids) IS DISTINCT FROM 1 THEN RETURN NULL;END IF;
 SELECT * INTO p FROM public.pessoas WHERE id=ids[1] AND municipio_id=r.municipality_id AND situacao_cadastral='ativa';
 IF NOT FOUND OR lower(btrim(p.nome_completo))<>lower(btrim(r.submitted->>'nome')) OR p.data_nascimento IS DISTINCT FROM(r.submitted->>'nascimento')::date OR p.sexo_codigo IS DISTINCT FROM r.submitted->>'sexo'
 OR(cpf IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=p.id AND i.tipo='CPF' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex')))
 OR(cns IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=p.id AND i.tipo='CNS' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex'))) THEN RETURN NULL;END IF;
 RETURN p.id;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_audit_list(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();tz text;result jsonb;total integer;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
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

CREATE OR REPLACE FUNCTION app_private.health_acs_decide_death(p_id uuid,p_operation uuid,p_accept boolean,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_member_movements;m public.census_family_members;r public.census_family_members;p public.pessoas;
BEGIN
 hm:=public.health_current_municipality_id();
 IF auth.uid() IS NULL OR NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_member_movements WHERE id=p_id AND municipality_id=hm AND kind='OBITO' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Relato indisponível.' USING ERRCODE='42501';END IF;
 IF e.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Confirmação exige outro responsável.' USING ERRCODE='42501';END IF;
 IF e.status<>'PENDENTE' THEN
  IF e.decision_operation=p_operation AND e.decided_by=auth.uid() AND e.status=(CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END) AND e.decision_reason=btrim(p_reason) THEN RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
  RAISE EXCEPTION 'Relato já decidido.' USING ERRCODE='40001';
 END IF;
 IF p_accept THEN
  SELECT * INTO m FROM public.census_family_members WHERE id=e.member_id AND family_id=e.source_family_id AND canonical_municipality_id=hm AND valid_until IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo alterado; revise o relato.' USING ERRCODE='40001';END IF;
  PERFORM 1 FROM public.census_families WHERE id=m.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='40001';END IF;
  SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=hm AND situacao_cadastral='ativa' FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM public.census_family_members WHERE pessoa_id=m.pessoa_id AND id<>m.id AND valid_until IS NULL) THEN RAISE EXCEPTION 'Pessoa ou vínculos precisam de revisão.' USING ERRCODE='40001';END IF;
  r:=app_private.acs_validate_replacement(m,e.replacement_member_id);
  PERFORM app_private.acs_close_member(m);
  IF r.id IS NOT NULL THEN PERFORM app_private.acs_close_member(r);PERFORM app_private.acs_insert_member(r.family_id,r.pessoa_id,hm,'RESPONSIBLE');END IF;
  INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
  VALUES(hm,auth.uid(),'PESSOA',p.id,'OBITO_CONFIRMADO',to_jsonb(p),jsonb_build_object('situacao_cadastral','falecida','data_relatada',e.reported_date,'motivo',p_reason));
  UPDATE public.pessoas SET situacao_cadastral='falecida',version=version+1,updated_at=now() WHERE id=p.id;
 END IF;
 UPDATE app_private.acs_member_movements SET status=CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END,decided_by=auth.uid(),decision_reason=btrim(p_reason),decision_operation=p_operation,decided_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_decide_family_move(p_id uuid,p_operation uuid,p_accept boolean,p_target uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_family_moves;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR p_accept IS DISTINCT FROM(p_target IS NOT NULL) OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE id=p_id AND municipality_id=hm AND kind='GESTAO' FOR UPDATE;
 IF NOT FOUND OR e.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 IF e.status<>'PENDENTE' THEN
 IF e.decision_operation=p_operation AND e.decision_by=auth.uid() AND e.target_household_id IS NOT DISTINCT FROM p_target AND e.decision_reason=btrim(p_reason) AND e.status=(CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END) THEN RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
 RAISE EXCEPTION 'Solicitação já decidida.' USING ERRCODE='40001';END IF;
 IF p_accept THEN PERFORM app_private.acs_execute_family_move(e,p_target);END IF;
 UPDATE app_private.acs_family_moves SET target_household_id=p_target,status=CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END,decision_by=auth.uid(),decision_operation=p_operation,decision_reason=btrim(p_reason),decided_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_decide_identity(p_id uuid,p_operation uuid,p_accept boolean,p_replacement uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r app_private.acs_identity_reviews;f public.census_families;origin public.census_families;h public.census_households;oldh public.census_households;
 m public.census_family_members;replacement public.census_family_members;p public.pessoas;found_id uuid;new_member uuid;
 rel text;notice_uid uuid;
BEGIN
 hm:=public.health_current_municipality_id();
 IF NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO r FROM app_private.acs_identity_reviews WHERE id=p_id AND municipality_id=hm FOR UPDATE;
 IF NOT FOUND OR r.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Revisão indisponível.' USING ERRCODE='42501';END IF;
 IF r.status<>'PENDENTE' THEN
 IF r.decision_operation=p_operation AND r.decided_by=auth.uid() AND r.decision_reason=btrim(p_reason) AND r.status=(CASE WHEN p_accept THEN 'RESOLVIDA' ELSE 'REJEITADA' END) THEN RETURN jsonb_build_object('id',r.id,'status',r.status);END IF;
 RAISE EXCEPTION 'Revisão já decidida.' USING ERRCODE='40001';END IF;
 IF p_accept THEN
  SELECT * INTO f FROM public.census_families WHERE id=r.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  SELECT * INTO h FROM public.census_households WHERE id=f.household_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  IF f.id IS NULL OR h.id IS NULL OR territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id) IS DISTINCT FROM 'RESIDENCIAL_POTENCIAL' THEN RAISE EXCEPTION 'Destino não está operacional.' USING ERRCODE='42501';END IF;
  rel:=r.submitted->>'parentesco';
  found_id:=app_private.acs_manager_identity_candidate(r);
  IF found_id IS NOT NULL THEN
   SELECT * INTO p FROM public.pessoas WHERE id=found_id AND municipio_id=hm AND situacao_cadastral='ativa' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Identidade alterada.' USING ERRCODE='40001';END IF;
   SELECT * INTO m FROM public.census_family_members WHERE pessoa_id=p.id AND valid_until IS NULL FOR UPDATE;
   IF FOUND AND m.canonical_municipality_id IS DISTINCT FROM hm THEN RAISE EXCEPTION 'Vínculo legado exige reconciliação.' USING ERRCODE='23514';END IF;
  ELSIF r.reason='SEM_DOCUMENTO' THEN
   -- Provisório mediante decisão humana, sem documento inventado. Serializar
   -- candidatos sem documento por identidade nominal, sem expor hash ao cliente.
   PERFORM pg_advisory_xact_lock(hashtextextended(hm::text||lower(btrim(r.submitted->>'nome'))||(r.submitted->>'nascimento'),0));
   IF EXISTS(SELECT 1 FROM public.pessoas person WHERE person.municipio_id=hm AND lower(btrim(person.nome_completo))=lower(btrim(r.submitted->>'nome')) AND person.data_nascimento=(r.submitted->>'nascimento')::date) THEN
    RAISE EXCEPTION 'Possível identidade existente. É necessário identificar a pessoa antes de aprovar.' USING ERRCODE='23514';END IF;
   INSERT INTO public.pessoas(municipio_id,nome_completo,nome_social,data_nascimento,sexo_codigo,nome_mae,origem_cadastro)
   VALUES(hm,r.submitted->>'nome',r.submitted->>'nome_social',(r.submitted->>'nascimento')::date,r.submitted->>'sexo',r.submitted->>'nome_mae','matrixia_acs_provisorio') RETURNING * INTO p;
   INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
   VALUES(hm,auth.uid(),'PESSOA',p.id,'PROVISORIO',to_jsonb(p));
  ELSE RAISE EXCEPTION 'Não há identidade local unívoca confirmada. Rejeite para corrigir a identificação.' USING ERRCODE='23514';END IF;
  IF m.id IS NOT NULL AND m.family_id=f.id THEN
   IF p_replacement IS NOT NULL THEN RAISE EXCEPTION 'Substituição não aplicável.' USING ERRCODE='23514';END IF;
   new_member:=m.id;
  ELSE
   IF (SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL)>=f.declared_members THEN RAISE EXCEPTION 'Destino sem capacidade declarada.' USING ERRCODE='23514';END IF;
   IF rel='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Destino já tem responsável.' USING ERRCODE='23514';END IF;
   IF m.id IS NOT NULL THEN
    SELECT * INTO origin FROM public.census_families WHERE id=m.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
    SELECT * INTO oldh FROM public.census_households WHERE id=origin.household_id AND canonical_municipality_id=hm AND active;
    IF origin.id IS NULL OR oldh.id IS NULL OR EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE member_id=m.id AND kind='OBITO' AND status='PENDENTE') THEN RAISE EXCEPTION 'Vínculo de origem indisponível.' USING ERRCODE='23514';END IF;
    replacement:=app_private.acs_validate_replacement(m,p_replacement);
    PERFORM app_private.acs_close_member(m);
    IF replacement.id IS NOT NULL THEN PERFORM app_private.acs_close_member(replacement);PERFORM app_private.acs_insert_member(replacement.family_id,replacement.pessoa_id,hm,'RESPONSIBLE');END IF;
    -- Notificar os ACS vigentes de origem; sem nome/novo endereço/destino.
    INSERT INTO app_private.acs_field_notifications(municipality_id,actor_uid,kind)
     SELECT DISTINCT hm,u.uuid,'TRANSFERENCIA_ENCERRADA' FROM public.health_microarea_lot_links l
     JOIN public.health_professional_assignments a ON a.municipality_id=l.municipality_id AND a.microarea_id=l.microarea_id
     JOIN public.health_professionals hp ON (hp.municipality_id,hp.id)=(a.municipality_id,a.professional_id)
     JOIN public.usuarios u ON u.id=hp.user_id AND u.ativo
     WHERE l.municipality_id=hm AND l.municipio_id=oldh.canonical_municipio_id AND l.municipal_lot_id=oldh.municipal_lot_id
       AND a.role_id='ACS' AND a.active AND hp.active AND a.valid_from<=app_private.health_catalog_today(hm) AND(a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm));
   ELSIF p_replacement IS NOT NULL THEN RAISE EXCEPTION 'Substituição não aplicável.' USING ERRCODE='23514';END IF;
   new_member:=app_private.acs_insert_member(f.id,p.id,hm,rel);
  END IF;
  INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
  VALUES(hm,auth.uid(),'REVISAO_IDENTIDADE',r.id,'APROVADA',jsonb_build_object('pessoa_id',p.id,'vinculo_id',new_member,'motivo',btrim(p_reason)));
 END IF;
 UPDATE app_private.acs_identity_reviews SET status=CASE WHEN p_accept THEN 'RESOLVIDA' ELSE 'REJEITADA' END,submitted='{}',decided_at=now(),decided_by=auth.uid(),decision_reason=btrim(p_reason),decision_operation=p_operation,result_member_id=new_member WHERE id=r.id RETURNING * INTO r;
 INSERT INTO app_private.acs_field_notifications(municipality_id,actor_uid,kind) VALUES(hm,r.actor_uid,CASE WHEN p_accept THEN 'IDENTIDADE_RESOLVIDA' ELSE 'IDENTIDADE_REJEITADA' END);
 RETURN jsonb_build_object('id',r.id,'status',r.status);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_esus_preparation_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('contract_revision',1,'status','BLOQUEADO_LAYOUT','transmission_enabled',false,'items',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT instrument,local_status,count(*) AS records,count(*) FILTER(WHERE header='{}'::jsonb OR nullif(header->>'cbo','') IS NULL OR nullif(header->>'cnes','') IS NULL OR(nullif(header->>'professional_cpf','') IS NULL AND nullif(header->>'professional_cns','') IS NULL)) AS incomplete_header FROM app_private.acs_esus_preparation WHERE municipality_id=m GROUP BY instrument,local_status)x),
 'historical_contacts_without_snapshot',(SELECT count(*) FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CONTATO' AND p.source_id=v.id AND p.source_version=1)),
 'historical_registrations_without_snapshot',(SELECT count(*) FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.entity_type IN('PESSOA','DOMICILIO','FAMILIA','MEMBRO') AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CADASTRO_AUDIT' AND p.source_id=a.id)));
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_manager_deaths()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF auth.uid() IS NULL OR NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at),'[]') INTO r FROM(
 SELECT e.id,e.reported_date,e.reason,e.created_at,e.status,p.nome_completo AS name FROM app_private.acs_member_movements e
 JOIN public.census_family_members m ON m.id=e.member_id AND m.canonical_municipality_id=hm
 JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=hm
 WHERE e.municipality_id=hm AND e.kind='OBITO' AND e.status='PENDENTE' ORDER BY e.created_at LIMIT 100)x;RETURN r;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_manager_family_moves()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at),'[]') INTO r FROM(
 SELECT e.id,e.reason,e.created_at,f.family_reference AS reference,e.family_version FROM app_private.acs_family_moves e JOIN public.census_families f ON f.id=e.family_id AND f.canonical_municipality_id=hm
 WHERE e.municipality_id=hm AND e.status='PENDENTE' AND e.kind='GESTAO' ORDER BY e.created_at LIMIT 100)x;RETURN r;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_manager_identity_reviews()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r app_private.acs_identity_reviews;found_id uuid;m public.census_family_members;items jsonb:='[]';choices jsonb;approval text;
BEGIN
 hm:=public.health_current_municipality_id();
 IF NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 FOR r IN SELECT * FROM app_private.acs_identity_reviews WHERE municipality_id=hm AND status='PENDENTE' ORDER BY created_at LIMIT 100 LOOP
  found_id:=app_private.acs_manager_identity_candidate(r);choices:='[]';approval:='REJEITAR_OU_CORRIGIR';
  IF r.reason='SEM_DOCUMENTO' THEN approval:='PROVISORIO';
  ELSIF found_id IS NOT NULL THEN
   approval:='VINCULAR';
   SELECT * INTO m FROM public.census_family_members WHERE pessoa_id=found_id AND valid_until IS NULL AND canonical_municipality_id=hm;
   IF FOUND AND m.family_id<>r.family_id THEN
    approval:='TRANSFERIR';
    IF m.is_responsible THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',p.nome_completo) ORDER BY p.nome_completo),'[]') INTO choices
     FROM public.census_family_members o JOIN public.pessoas p ON p.id=o.pessoa_id AND p.municipio_id=hm WHERE o.family_id=m.family_id AND o.id<>m.id AND o.canonical_municipality_id=hm AND o.valid_until IS NULL; END IF;
   END IF;
  END IF;
  items:=items||jsonb_build_array(jsonb_build_object('id',r.id,'name',r.submitted->>'nome','birth',r.submitted->>'nascimento','reason',r.reason,'created_at',r.created_at,'approval',approval,'replacement_options',choices));
 END LOOP;
 RETURN items;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_manager_move_destinations(p_id uuid,p_query text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_family_moves;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.governance_health_clinical_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE id=p_id AND municipality_id=hm AND status='PENDENTE';
 IF NOT FOUND OR length(btrim(coalesce(p_query,''))) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Solicitação ou consulta inválida.' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.unit_reference,x.id),'[]') INTO r FROM(
 SELECT h.id,h.unit_reference,h.address_line,h.address_number,l.registry_code AS lot FROM public.census_households h JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE h.canonical_municipality_id=hm AND h.active AND h.id<>e.source_household_id AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL'
 AND EXISTS(SELECT 1 FROM public.health_microarea_lot_links a WHERE a.municipality_id=hm AND a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id)
 AND (position(lower(btrim(p_query)) in lower(coalesce(h.unit_reference,'')))>0 OR position(lower(btrim(p_query)) in lower(coalesce(h.address_line,'')))>0 OR position(lower(btrim(p_query)) in lower(coalesce(l.registry_code,'')))>0)
 ORDER BY h.unit_reference,h.id LIMIT 50)x;RETURN r;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_reports(p_manage boolean,p_area uuid,p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid;tenant uuid;c record;area uuid;today date;report jsonb;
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

CREATE OR REPLACE FUNCTION app_private.health_acs_unassigned(p_offset integer,p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();total integer;result jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 WITH rows AS MATERIALIZED(
 SELECT n.id,'NECESSIDADE'::text AS kind,n.status,n.updated_at,app_private.acs_report_subject_area(m,'PESSOA',n.pessoa_id) AS area_id FROM app_private.health_needs n WHERE n.municipality_id=m AND n.status IN('PENDENTE','VERIFICACAO')
 UNION ALL SELECT t.id,'AGENDA',t.status,t.updated_at,app_private.acs_report_subject_area(m,t.subject_type,t.subject_id) FROM app_private.acs_field_tasks t WHERE t.municipality_id=m AND t.status='ABERTA'
 ), filtered AS MATERIALIZED(SELECT r.*,ma.code AS area_code,CASE WHEN r.area_id IS NULL THEN 'SEM_VINCULO_TERRITORIAL_ATUAL' ELSE 'SEM_ATRIBUICAO_OPERACIONAL' END AS issue FROM rows r LEFT JOIN public.health_microareas ma ON ma.id=r.area_id AND ma.municipality_id=m WHERE NOT app_private.acs_area_operational(m,r.area_id))
 SELECT(SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.kind,x.id),'[]') FROM(SELECT * FROM filtered ORDER BY updated_at DESC,kind,id LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_search_catalog(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c record;
BEGIN
 IF p_manage IS NOT TRUE AND app_private.health_acs_field_profile() THEN PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN IF NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 END IF;
 RETURN jsonb_build_object('categories',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.label) FROM app_private.health_need_categories x),
 'rules',CASE WHEN p_manage IS TRUE THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT r.id,r.code,r.revision,v.service_id,v.category,v.source_contract,v.return_days,v.active FROM app_private.health_search_rules r JOIN app_private.health_search_rule_revisions v ON v.rule_id=r.id AND v.revision=r.revision WHERE r.municipality_id=m)x) ELSE '[]'::jsonb END);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_search_rule_save(p_id uuid,p_expected integer,p_code text,p_service uuid,p_category text,p_contract text,p_days integer,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();r app_private.health_search_rules;s app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM app_private.health_service_catalog WHERE id=p_service AND municipality_id=m;
 IF NOT FOUND OR (p_active IS TRUE AND NOT EXISTS(SELECT 1 FROM app_private.health_service_revisions WHERE service_id=s.id AND revision=s.revision AND active))
 OR p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR NOT EXISTS(SELECT 1 FROM app_private.health_need_categories WHERE code=p_category)
 OR length(coalesce(btrim(p_contract),'')) NOT BETWEEN 3 AND 200 OR p_days IS NULL OR p_days NOT BETWEEN 0 AND 365 OR p_active IS NULL
 THEN RAISE EXCEPTION 'Regra inválida.' USING ERRCODE='22023';END IF;
 IF p_id IS NULL THEN
 IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Revisão inválida.' USING ERRCODE='22023';END IF;
 INSERT INTO app_private.health_search_rules(municipality_id,code) VALUES(m,p_code) RETURNING * INTO r;
 ELSE
 SELECT * INTO r FROM app_private.health_search_rules WHERE id=p_id AND municipality_id=m FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Regra indisponível.' USING ERRCODE='42501';END IF;
 IF r.revision IS DISTINCT FROM p_expected OR r.code IS DISTINCT FROM p_code THEN RAISE EXCEPTION 'Regra alterada ou código imutável.' USING ERRCODE='40001';END IF;
 UPDATE app_private.health_search_rules SET revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 END IF;
 INSERT INTO app_private.health_search_rule_revisions VALUES(r.id,r.revision,s.id,s.revision,p_category,btrim(p_contract),p_days,p_active,auth.uid(),now());
 RETURN jsonb_build_object('id',r.id,'revision',r.revision);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_service_save(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR length(coalesce(btrim(p_label),'')) NOT BETWEEN 3 AND 120
 OR length(coalesce(btrim(p_description),'')) NOT BETWEEN 3 AND 1000 OR p_active IS NULL OR p_role IS NULL
 OR p_role NOT IN('NURSE','PHYSICIAN','HEALTH_PROFESSIONAL','HEALTH_SUPERVISOR','HEALTH_MANAGER') OR NOT EXISTS(SELECT 1 FROM public.municipal_roles WHERE id=p_role AND is_active)
 OR NOT EXISTS(SELECT 1 FROM public.health_teams t JOIN public.health_establishments e ON e.id=t.establishment_id WHERE t.id=p_team AND t.municipality_id=m AND t.active AND e.active)
 THEN RAISE EXCEPTION 'Catálogo ou destino inválido.' USING ERRCODE='22023';END IF;
 IF p_id IS NULL THEN
 IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Revisão inválida.' USING ERRCODE='22023';END IF;
 INSERT INTO app_private.health_service_catalog(municipality_id,code) VALUES(m,p_code) RETURNING * INTO c;
 ELSE
 SELECT * INTO c FROM app_private.health_service_catalog WHERE id=p_id AND municipality_id=m FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE='42501';END IF;
 IF c.revision IS DISTINCT FROM p_expected OR c.code IS DISTINCT FROM p_code THEN RAISE EXCEPTION 'Revisão alterada ou código imutável.' USING ERRCODE='40001';END IF;
 UPDATE app_private.health_service_catalog SET revision=revision+1 WHERE id=c.id RETURNING * INTO c;
 END IF;
 INSERT INTO app_private.health_service_revisions VALUES(c.id,c.revision,btrim(p_label),btrim(p_description),p_team,p_role,p_active,auth.uid(),now());
 RETURN jsonb_build_object('id',c.id,'revision',c.revision);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_services(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;c record;
BEGIN
 IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.criar','acs.busca.registrar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN
 IF NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 ELSE SELECT * INTO c FROM app_private.health_acs_field_context();END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN p_manage IS TRUE THEN to_jsonb(x) ELSE to_jsonb(x)-'team_id'-'recipient_role' END ORDER BY x.label),'[]') INTO result FROM(
 SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
 JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments e ON e.id=t.establishment_id
 WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND t.active AND e.active)))x;
 RETURN result;
END$$;

COMMIT;
