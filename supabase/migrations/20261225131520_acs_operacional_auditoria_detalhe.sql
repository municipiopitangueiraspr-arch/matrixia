-- Read-only, metadata-only drill-down. Historical nominal audit payload stays private.
BEGIN;
-- A legacy/direct request may already have used a UUID. Require proof of an
-- actual write in this transaction before minting a new offline receipt. A
-- previous offline receipt is read idempotently without a second write.
ALTER TABLE app_private.acs_replay_context ADD COLUMN write_proven boolean NOT NULL DEFAULT false;
CREATE FUNCTION app_private.acs_prove_replay_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE app_private.acs_replay_context SET write_proven=true WHERE tx=txid_current() AND actor_uid=auth.uid() AND operation_id=NEW.operation_id;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_prove_replay_write() FROM PUBLIC,anon,authenticated,service_role;
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['acs_field_draft_events','acs_building_inventories','health_demand_events','health_need_events','acs_search_attempts','acs_followup_events','acs_contact_revisions','acs_task_events','acs_member_movements','acs_family_moves','acs_esus_complement_events','acs_territory_observations'] LOOP
 EXECUTE format('CREATE TRIGGER acs_prove_replay_write AFTER INSERT ON app_private.%I FOR EACH ROW EXECUTE FUNCTION app_private.acs_prove_replay_write()',n);
 END LOOP;END$$;
CREATE FUNCTION app_private.acs_require_replay_proof() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM app_private.acs_replay_context WHERE tx=txid_current() AND actor_uid=NEW.actor_uid AND operation_id=NEW.operation_id AND write_proven) THEN
  RAISE EXCEPTION 'Operação anterior sem confirmação de fila. Revise o resultado no servidor.' USING ERRCODE='40001';
 END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_require_replay_proof() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER acs_require_replay_proof BEFORE INSERT ON app_private.acs_replay_receipts FOR EACH ROW EXECUTE FUNCTION app_private.acs_require_replay_proof();

CREATE FUNCTION app_private.acs_audit_safe_projection(p_value jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT coalesce(jsonb_object_agg(k,v),'{}') FROM jsonb_each(CASE WHEN jsonb_typeof(p_value)='object' THEN p_value ELSE '{}'::jsonb END) e(k,v)
 WHERE (
  k IN ('version','revision','declared_residents','declared_members','declared_units','members_count','quantity')
  AND jsonb_typeof(v)='number' AND v::text ~ '^[0-9]{1,8}$'
 ) OR (
  k IN ('active','header_review') AND jsonb_typeof(v)='boolean'
 ) OR (
  k IN ('status','registration_status','situacao_cadastral','kind','operation','etapa1','etapa2','mode','outcome','local_status','scope')
  AND jsonb_typeof(v)='string' AND v#>>'{}' IN (
   'ABERTA','ABERTO','CUMPRIDA','CANCELADA','ENCERRADA','ENCERRADO','PENDENTE','EFETIVADO','REJEITADO','RESOLVIDA','REJEITADA',
   'RASCUNHO','ABANDONADO','REVISAO_PENDENTE','ENVIADA','RECEBIDA','DEVOLVIDA','ACEITA_AGUARDANDO','REPROVADA','AGENDADA','NAO_COMPARECEU','REALIZADA',
   'VERIFICACAO','INATIVO','INATIVA','CONFIRMADO','CONFIRMADA','ATIVO','ATIVA','ativa','inativa','obito','APLICADA',
   'NAO_AVALIADO','PARCIAL','CONCLUIDO','NAO_RESIDENCIAL','PRESENCIAL','TELEFONE','COMUNICADO','AUSENTE','RECUSA','SEM_CONTATO',
   'BLOQUEADO_LAYOUT','SOMENTE_LOCAL','NAO_HOMOLOGADO','GESTAO','ACS','VISITA','RETORNO','TRANSFERENCIA','SAIDA','OBITO','LOCAL'
  )
 )
$$;
REVOKE ALL ON FUNCTION app_private.acs_audit_safe_projection(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_audit_detail(p_entity text,p_event uuid,p_record uuid,p_action text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();a app_private.acs_registration_audit;before_data jsonb;after_data jsonb;changes jsonb;masked boolean;found_record boolean:=false;v integer;previous_version integer;origin text;sync_at timestamptz;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_event IS NULL OR p_record IS NULL OR p_entity IS NULL OR p_action IS NULL OR length(p_entity)>60 OR length(p_action)>80 THEN RAISE EXCEPTION 'Registro de auditoria inválido.' USING ERRCODE='22023';END IF;
 SELECT * INTO a FROM app_private.acs_registration_audit
 WHERE municipality_id=m AND id=p_event AND entity_type=p_entity AND entity_id=p_record AND action=p_action;
 IF FOUND THEN
  found_record:=true;
  before_data:=app_private.acs_audit_safe_projection(a.old_data);
  after_data:=app_private.acs_audit_safe_projection(a.new_data);
  origin:=a.audit_origin;sync_at:=a.audit_sync_at;
  -- Compare omitted content only inside the private function; no key/value
  -- from an uncontrolled JSON object is emitted.
  masked:=coalesce(a.old_data,'{}'::jsonb) IS DISTINCT FROM before_data OR coalesce(a.new_data,'{}'::jsonb) IS DISTINCT FROM after_data;
 ELSE
  -- Domain rows expose only version and approved state values. Previous
  -- snapshots are used where genuinely recorded; never infer missing values.
  WITH domain AS (
   SELECT e.id event_id,'DEMANDA'::text entity,d.id record_id,e.action,e.version,
    (SELECT version FROM app_private.health_demand_events p WHERE p.demand_id=d.id AND p.version<e.version ORDER BY version DESC LIMIT 1) previous_version,
    jsonb_build_object('status',(SELECT status FROM app_private.health_demand_events p WHERE p.demand_id=d.id AND p.version<e.version ORDER BY version DESC LIMIT 1)) b,
    jsonb_build_object('status',e.status) n,e.audit_origin,e.audit_sync_at
   FROM app_private.health_demand_events e JOIN app_private.health_demands d ON d.id=e.demand_id WHERE d.municipality_id=m AND p_entity='DEMANDA' AND e.id=p_event
   UNION ALL SELECT e.id,'NECESSIDADE',d.id,e.action,e.version,
    (SELECT max(version) FROM app_private.health_need_events p WHERE p.need_id=d.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.health_need_events e JOIN app_private.health_needs d ON d.id=e.need_id WHERE d.municipality_id=m AND p_entity='NECESSIDADE' AND e.id=p_event
   UNION ALL SELECT e.id,'BUSCA_ATIVA',t.id,e.action,e.version,
    (SELECT max(version) FROM app_private.acs_search_attempts p WHERE p.task_id=t.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_search_attempts e JOIN app_private.acs_search_tasks t ON t.id=e.task_id JOIN app_private.health_needs d ON d.id=t.need_id WHERE d.municipality_id=m AND p_entity='BUSCA_ATIVA' AND e.id=p_event
   UNION ALL SELECT e.id,'ACOMPANHAMENTO',f.id,e.action,e.version,
    (SELECT max(version) FROM app_private.acs_followup_events p WHERE p.followup_id=f.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_followup_events e JOIN app_private.acs_followups f ON f.id=e.followup_id WHERE f.municipality_id=m AND p_entity='ACOMPANHAMENTO' AND e.id=p_event
   UNION ALL SELECT e.operation_id,'CONTATO',v.id,'REVISAO_'||e.version,e.version,
    (SELECT max(version) FROM app_private.acs_contact_revisions p WHERE p.contact_id=v.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_contact_revisions e JOIN app_private.acs_field_contacts v ON v.id=e.contact_id WHERE v.municipality_id=m AND p_entity='CONTATO' AND e.operation_id=p_event
   UNION ALL SELECT e.operation_id,'AGENDA',t.id,e.action,e.version,
    (SELECT max(version) FROM app_private.acs_task_events p WHERE p.task_id=t.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_task_events e JOIN app_private.acs_field_tasks t ON t.id=e.task_id WHERE t.municipality_id=m AND p_entity='AGENDA' AND e.operation_id=p_event
   UNION ALL SELECT e.id,'MOVIMENTACAO',e.member_id,e.kind,NULL,NULL,'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_member_movements e WHERE e.municipality_id=m AND p_entity='MOVIMENTACAO' AND e.id=p_event
   UNION ALL SELECT e.decision_operation,'MOVIMENTACAO',e.member_id,'DECISAO_'||e.status,NULL,NULL,'{}',jsonb_build_object('status',e.status),e.audit_decision_origin,NULL
   FROM app_private.acs_member_movements e WHERE e.municipality_id=m AND p_entity='MOVIMENTACAO' AND e.decision_operation=p_event AND e.decided_at IS NOT NULL
   UNION ALL SELECT e.id,'MUDANCA_FAMILIAR',e.family_id,e.kind,NULL,NULL,'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_family_moves e WHERE e.municipality_id=m AND p_entity='MUDANCA_FAMILIAR' AND e.id=p_event
   UNION ALL SELECT e.decision_operation,'MUDANCA_FAMILIAR',e.family_id,'DECISAO_'||e.status,NULL,NULL,'{}',jsonb_build_object('status',e.status),e.audit_decision_origin,NULL
   FROM app_private.acs_family_moves e WHERE e.municipality_id=m AND p_entity='MUDANCA_FAMILIAR' AND e.decision_operation=p_event AND e.decided_at IS NOT NULL
   UNION ALL SELECT e.id,'IDENTIDADE',e.family_id,'SOLICITAR_REVISAO',NULL,NULL,'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m AND p_entity='IDENTIDADE' AND e.id=p_event
   UNION ALL SELECT e.decision_operation,'IDENTIDADE',e.family_id,'DECISAO_'||e.status,NULL,NULL,'{}',jsonb_build_object('status',e.status),e.audit_decision_origin,NULL
   FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m AND p_entity='IDENTIDADE' AND e.decision_operation=p_event AND e.decided_at IS NOT NULL
   UNION ALL SELECT e.service_id,'CATALOGO_SERVICO',s.id,'VERSAO_'||e.revision,e.revision,
    (SELECT max(revision) FROM app_private.health_service_revisions p WHERE p.service_id=s.id AND p.revision<e.revision),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.health_service_revisions e JOIN app_private.health_service_catalog s ON s.id=e.service_id WHERE s.municipality_id=m AND p_entity='CATALOGO_SERVICO' AND e.service_id=p_event
   UNION ALL SELECT e.rule_id,'REGRA_BUSCA',s.id,'VERSAO_'||e.revision,e.revision,
    (SELECT max(revision) FROM app_private.health_search_rule_revisions p WHERE p.rule_id=s.id AND p.revision<e.revision),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.health_search_rule_revisions e JOIN app_private.health_search_rules s ON s.id=e.rule_id WHERE s.municipality_id=m AND p_entity='REGRA_BUSCA' AND e.rule_id=p_event
   UNION ALL SELECT e.id,'COMPLEMENTO_ESUS',c.subject_id,'VERSAO_'||e.version,e.version,
    (SELECT max(version) FROM app_private.acs_esus_complement_events p WHERE p.complement_id=c.id AND p.version<e.version),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_esus_complement_events e JOIN app_private.acs_esus_complements c ON c.id=e.complement_id WHERE c.municipality_id=m AND p_entity='COMPLEMENTO_ESUS' AND e.id=p_event
   UNION ALL SELECT e.id,'TERRITORIO',e.lot_id,'REVISAO_'||e.revision,e.revision,
    (SELECT max(revision) FROM app_private.acs_territory_observations p WHERE p.municipality_id=m AND p.microarea_id=e.microarea_id AND p.lot_id=e.lot_id AND p.revision<e.revision),'{}','{}',e.audit_origin,e.audit_sync_at
   FROM app_private.acs_territory_observations e WHERE e.municipality_id=m AND p_entity='TERRITORIO' AND e.id=p_event
  )
  SELECT d.version,d.previous_version,d.b,d.n,d.audit_origin,d.audit_sync_at INTO v,previous_version,before_data,after_data,origin,sync_at FROM domain d
  WHERE d.entity=p_entity AND d.event_id=p_event AND d.record_id=p_record AND d.action=p_action;
  found_record:=FOUND;
  before_data:=app_private.acs_audit_safe_projection(coalesce(before_data,'{}')||jsonb_build_object('version',previous_version));
  after_data:=app_private.acs_audit_safe_projection(coalesce(after_data,'{}')||jsonb_build_object('version',v));
  masked:=true;
 END IF;
 IF NOT found_record THEN RAISE EXCEPTION 'Registro indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(k ORDER BY k),'[]') INTO changes FROM (
 SELECT DISTINCT k FROM jsonb_object_keys(before_data||after_data) k WHERE before_data->k IS DISTINCT FROM after_data->k
 ) x;
 RETURN jsonb_build_object('before',before_data,'after',after_data,'changed_keys',changes,'protected_content',masked,'origin',origin,'synchronized_at',sync_at);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_audit_detail(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_audit_detail(text,uuid,uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_audit_detail(p_entity text,p_event uuid,p_record uuid,p_action text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_detail(p_entity,p_event,p_record,p_action)$$;
REVOKE ALL ON FUNCTION public.health_acs_audit_detail(text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_audit_detail(text,uuid,uuid,text) TO authenticated;
COMMIT;
