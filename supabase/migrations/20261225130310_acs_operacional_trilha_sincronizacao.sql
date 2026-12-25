-- Replay adapter: static typed dispatch, no client-selected SQL, source
-- metadata set only inside a successfully committed operation.
BEGIN;
CREATE TABLE app_private.acs_replay_receipts(
 actor_uid uuid NOT NULL REFERENCES auth.users,
 operation_id uuid NOT NULL,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,
 assignment_id uuid NOT NULL,
 microarea_id uuid NOT NULL,
 rpc_name text NOT NULL,task_id text NOT NULL,
 request_hash bytea NOT NULL,
 receipt jsonb NOT NULL,
 synced_at timestamptz NOT NULL,
 PRIMARY KEY(actor_uid,operation_id)
);
ALTER TABLE app_private.acs_replay_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_replay_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Transaction-scoped marker. Not a GUC or client-supplied flag.
CREATE TABLE app_private.acs_replay_context(tx bigint PRIMARY KEY,actor_uid uuid NOT NULL,operation_id uuid NOT NULL,synced_at timestamptz NOT NULL);
ALTER TABLE app_private.acs_replay_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_replay_context FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_mark_event_origin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE marked timestamptz;
BEGIN
 SELECT synced_at INTO marked FROM app_private.acs_replay_context WHERE tx=txid_current() AND actor_uid=auth.uid();
 NEW.audit_origin:=CASE WHEN marked IS NOT NULL THEN 'FILA_OFFLINE' WHEN auth.uid() IS NOT NULL THEN 'ONLINE' ELSE 'SISTEMA' END;
 NEW.audit_sync_at:=marked;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_mark_event_origin() FROM PUBLIC,anon,authenticated,service_role;
DO $$DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['acs_registration_audit','health_demand_events','health_need_events','acs_search_attempts','acs_followup_events','acs_contact_revisions','acs_task_events','acs_member_movements','acs_family_moves','acs_identity_reviews','health_service_revisions','health_search_rule_revisions','acs_esus_complement_events','acs_territory_observations'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ADD COLUMN audit_origin text CHECK(audit_origin IN (''FILA_OFFLINE'',''ONLINE'',''SISTEMA'')), ADD COLUMN audit_sync_at timestamptz',n);
 EXECUTE format('CREATE TRIGGER acs_mark_event_origin BEFORE INSERT ON app_private.%I FOR EACH ROW EXECUTE FUNCTION app_private.acs_mark_event_origin()',n);
 END LOOP;
END$$;
CREATE FUNCTION app_private.acs_mark_decision_origin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.decision_operation IS DISTINCT FROM OLD.decision_operation AND NEW.decision_operation IS NOT NULL THEN
  NEW.audit_decision_origin:=CASE WHEN auth.uid() IS NULL THEN 'SISTEMA' ELSE 'ONLINE' END;
 END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_mark_decision_origin() FROM PUBLIC,anon,authenticated,service_role;
DO $$DECLARE n text;BEGIN FOREACH n IN ARRAY ARRAY['acs_member_movements','acs_family_moves','acs_identity_reviews'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ADD COLUMN audit_decision_origin text CHECK(audit_decision_origin IN (''ONLINE'',''SISTEMA''))',n);
 EXECUTE format('CREATE TRIGGER acs_mark_decision_origin BEFORE UPDATE ON app_private.%I FOR EACH ROW EXECUTE FUNCTION app_private.acs_mark_decision_origin()',n);
 END LOOP;END$$;
CREATE FUNCTION app_private.health_acs_offline_replay(p_task text,p_rpc text,p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;op uuid;fingerprint bytea;stored app_private.acs_replay_receipts;payload jsonb;receipt jsonb;server_time timestamptz;allowed text[];
BEGIN
 IF p_rpc IS NULL OR p_task IS NULL OR p_args IS NULL OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR octet_length(p_args::text)>100000 OR jsonb_typeof(p_args->'p_operation') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Atividade inválida.' USING ERRCODE='22023';END IF;
 op:=(p_args->>'p_operation')::uuid;
 CASE p_rpc
 WHEN 'health_acs_start_draft' THEN
  IF p_task NOT IN ('acs.cadastro.domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_lot','p_building','p_map'];
 WHEN 'health_acs_offline_start_update' THEN
  IF p_task NOT IN ('acs.cadastro.atualizar_domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_household','p_map','p_snapshot_version'];
 WHEN 'health_acs_offline_open_family' THEN
  IF p_task NOT IN ('acs.cadastro.familia_pessoa') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_household','p_family','p_flow','p_map','p_household_version','p_family_version'];
 WHEN 'health_acs_start_household_update' THEN
  IF p_task NOT IN ('acs.cadastro.atualizar_domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_household','p_map'];
 WHEN 'health_acs_open_family_person' THEN
  IF p_task NOT IN ('acs.cadastro.familia_pessoa') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_household','p_family','p_member','p_flow','p_map'];
 WHEN 'health_acs_answer_draft' THEN
  IF p_task NOT IN ('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation','p_key','p_answer'];
 WHEN 'health_acs_offline_commit_household' THEN
  IF p_task NOT IN ('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation'];
 WHEN 'health_acs_offline_commit_family_person' THEN
  IF p_task NOT IN ('acs.cadastro.familia_pessoa') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation'];
 WHEN 'health_acs_save_observation' THEN
  IF p_task NOT IN ('acs.territorio.reconhecer') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_lot','p_map','p_revision','p_use','p_discrepancy','p_note'];
 WHEN 'health_acs_record_contact_v2' THEN
  IF p_task NOT IN ('acs.visita.registrar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_kind','p_subject','p_task','p_task_version','p_date','p_time','p_mode','p_outcome','p_reasons','p_source','p_report','p_guidance','p_notes','p_return_date','p_return_days','p_return_reason','p_present'];
 WHEN 'health_acs_commit_household' THEN
  IF p_task NOT IN ('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation'];
 WHEN 'health_acs_commit_family_person' THEN
  IF p_task NOT IN ('acs.cadastro.familia_pessoa') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation'];
 WHEN 'health_acs_plan_visit' THEN
  IF p_task NOT IN ('acs.visita.agendar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_kind','p_subject','p_date','p_days','p_reason'];
 WHEN 'health_acs_change_task' THEN
  IF p_task NOT IN ('acs.visita.reprogramar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_id','p_expected','p_operation','p_action','p_date','p_days','p_reason'];
 WHEN 'health_acs_record_contact' THEN
  IF p_task NOT IN ('acs.visita.registrar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_kind','p_subject','p_task','p_task_version','p_date','p_time','p_mode','p_outcome','p_reasons','p_source','p_report','p_guidance','p_notes','p_return_date','p_return_days','p_return_reason'];
 WHEN 'health_acs_followup_event' THEN
  IF p_task NOT IN ('acs.acompanhamento.registrar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_followup','p_expected','p_person','p_action','p_category','p_source','p_barrier','p_report','p_guidance','p_next_action','p_contact','p_date','p_days','p_close_reason'];
 WHEN 'health_acs_open_need' THEN
  IF p_task NOT IN ('acs.busca.registrar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_person','p_service','p_revision','p_category','p_reason','p_days'];
 WHEN 'health_acs_search_attempt' THEN
  IF p_task NOT IN ('acs.busca.registrar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_task','p_expected','p_operation','p_mode','p_action','p_reason','p_date','p_days'];
 WHEN 'health_acs_create_demand' THEN
  IF p_task NOT IN ('acs.demanda.criar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_person','p_service','p_revision','p_reason','p_contact','p_followup'];
 WHEN 'health_acs_demand_from_need' THEN
  IF p_task NOT IN ('acs.demanda.criar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_need','p_operation','p_revision','p_reason'];
 WHEN 'health_acs_record_movement' THEN
  IF p_task NOT IN ('acs.cadastro.obito') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_member','p_kind','p_target','p_relationship','p_replacement','p_date','p_reason'];
 WHEN 'health_acs_record_family_move' THEN
  IF p_task NOT IN ('acs.cadastro.movimentar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_family','p_kind','p_target','p_reason'];
 WHEN 'health_acs_confirm_inventory' THEN
  IF p_task NOT IN ('acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_lot','p_building','p_map','p_units'];
 WHEN 'health_acs_esus_save' THEN
  IF p_task NOT IN ('acs.esus.complementar') THEN RAISE EXCEPTION 'Atividade não autorizada.' USING ERRCODE='42501';END IF;
  allowed:=ARRAY['p_operation','p_subject_type','p_subject','p_block','p_revision','p_expected','p_answers','p_reason'];
 ELSE RAISE EXCEPTION 'Atividade indisponível para sincronização.' USING ERRCODE='42501';
 END CASE;
 IF p_args-allowed<>'{}'::jsonb OR NOT (p_args ?& allowed) THEN RAISE EXCEPTION 'Campos de atividade não previstos.' USING ERRCODE='22023';END IF;
 IF p_rpc='health_acs_record_movement' AND (p_args->>'p_kind' IS DISTINCT FROM 'OBITO' OR p_args->>'p_target' IS NOT NULL OR p_args->>'p_relationship' IS NOT NULL)
 OR p_rpc='health_acs_record_family_move' AND (p_args->>'p_kind' IS DISTINCT FROM 'GESTAO' OR p_args->>'p_target' IS NOT NULL)
 THEN RAISE EXCEPTION 'Movimentação requer confirmação online.' USING ERRCODE='42501';END IF;
 PERFORM app_private.governance_acs_require(p_task);
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_args->>'p_map' IS NOT NULL AND (p_args->>'p_map')::uuid IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Mapa atualizado. Revise a atividade.' USING ERRCODE='40001';END IF;
 fingerprint:=sha256(convert_to(p_args::text,'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended('acs-replay:'||auth.uid()::text||':'||op::text,0));
 SELECT * INTO stored FROM app_private.acs_replay_receipts r WHERE r.actor_uid=auth.uid() AND r.operation_id=op;
 IF FOUND THEN
  IF (stored.municipality_id,stored.assignment_id,stored.microarea_id) IS DISTINCT FROM (c.municipality_id,c.assignment_id,c.microarea_id) THEN RAISE EXCEPTION 'Lotação alterada.' USING ERRCODE='42501';END IF;
  IF (stored.rpc_name,stored.task_id,stored.request_hash) IS DISTINCT FROM (p_rpc,p_task,fingerprint) THEN RAISE EXCEPTION 'Operação já utilizada com outros dados.' USING ERRCODE='40001';END IF;
  RETURN stored.receipt;
 END IF;
 server_time:=clock_timestamp();
 INSERT INTO app_private.acs_replay_context(tx,actor_uid,operation_id,synced_at) VALUES(txid_current(),auth.uid(),op,server_time);
 -- Underlying RPCs still enforce their own scope, version, idempotency and
 -- business rules. Failed writes roll back both metadata and receipt.
 CASE p_rpc
 WHEN 'health_acs_start_draft' THEN SELECT public.health_acs_start_draft(a.p_operation,a.p_lot,a.p_building,a.p_map) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid);
 WHEN 'health_acs_offline_start_update' THEN SELECT public.health_acs_offline_start_update(a.p_operation,a.p_household,a.p_map,a.p_snapshot_version) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_household uuid,p_map uuid,p_snapshot_version integer);
 WHEN 'health_acs_offline_open_family' THEN SELECT public.health_acs_offline_open_family(a.p_operation,a.p_household,a.p_family,a.p_flow,a.p_map,a.p_household_version,a.p_family_version) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_household uuid,p_family uuid,p_flow text,p_map uuid,p_household_version integer,p_family_version integer);
 WHEN 'health_acs_start_household_update' THEN SELECT public.health_acs_start_household_update(a.p_operation,a.p_household,a.p_map) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_household uuid,p_map uuid);
 WHEN 'health_acs_open_family_person' THEN SELECT public.health_acs_open_family_person(a.p_operation,a.p_household,a.p_family,a.p_member,a.p_flow,a.p_map) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_household uuid,p_family uuid,p_member uuid,p_flow text,p_map uuid);
 WHEN 'health_acs_answer_draft' THEN SELECT public.health_acs_answer_draft(a.p_id,a.p_expected,a.p_operation,a.p_key,a.p_answer) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid,p_key text,p_answer jsonb);
 WHEN 'health_acs_offline_commit_household' THEN SELECT public.health_acs_offline_commit_household(a.p_id,a.p_expected,a.p_operation) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid);
 WHEN 'health_acs_offline_commit_family_person' THEN SELECT public.health_acs_offline_commit_family_person(a.p_id,a.p_expected,a.p_operation) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid);
 WHEN 'health_acs_save_observation' THEN SELECT public.health_acs_save_observation(a.p_operation,a.p_lot,a.p_map,a.p_revision,a.p_use,a.p_discrepancy,a.p_note) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_lot uuid,p_map uuid,p_revision integer,p_use text,p_discrepancy text,p_note text);
 WHEN 'health_acs_record_contact_v2' THEN SELECT public.health_acs_record_contact_v2(a.p_operation,a.p_kind,a.p_subject,a.p_task,a.p_task_version,a.p_date,a.p_time,a.p_mode,a.p_outcome,a.p_reasons,a.p_source,a.p_report,a.p_guidance,a.p_notes,a.p_return_date,a.p_return_days,a.p_return_reason,a.p_present) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text,p_present uuid[]);
 WHEN 'health_acs_commit_household' THEN SELECT public.health_acs_commit_household(a.p_id,a.p_expected,a.p_operation) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid);
 WHEN 'health_acs_commit_family_person' THEN SELECT public.health_acs_commit_family_person(a.p_id,a.p_expected,a.p_operation) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid);
 WHEN 'health_acs_plan_visit' THEN SELECT public.health_acs_plan_visit(a.p_operation,a.p_kind,a.p_subject,a.p_date,a.p_days,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_kind text,p_subject uuid,p_date date,p_days integer,p_reason text);
 WHEN 'health_acs_change_task' THEN SELECT public.health_acs_change_task(a.p_id,a.p_expected,a.p_operation,a.p_action,a.p_date,a.p_days,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_date date,p_days integer,p_reason text);
 WHEN 'health_acs_record_contact' THEN SELECT public.health_acs_record_contact(a.p_operation,a.p_kind,a.p_subject,a.p_task,a.p_task_version,a.p_date,a.p_time,a.p_mode,a.p_outcome,a.p_reasons,a.p_source,a.p_report,a.p_guidance,a.p_notes,a.p_return_date,a.p_return_days,a.p_return_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text);
 WHEN 'health_acs_followup_event' THEN SELECT public.health_acs_followup_event(a.p_operation,a.p_followup,a.p_expected,a.p_person,a.p_action,a.p_category,a.p_source,a.p_barrier,a.p_report,a.p_guidance,a.p_next_action,a.p_contact,a.p_date,a.p_days,a.p_close_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_followup uuid,p_expected integer,p_person uuid,p_action text,p_category text,p_source text,p_barrier text,p_report text,p_guidance text,p_next_action text,p_contact uuid,p_date date,p_days integer,p_close_reason text);
 WHEN 'health_acs_open_need' THEN SELECT public.health_acs_open_need(a.p_operation,a.p_person,a.p_service,a.p_revision,a.p_category,a.p_reason,a.p_days) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_reason text,p_days integer);
 WHEN 'health_acs_search_attempt' THEN SELECT public.health_acs_search_attempt(a.p_task,a.p_expected,a.p_operation,a.p_mode,a.p_action,a.p_reason,a.p_date,a.p_days) INTO payload FROM jsonb_to_record(p_args) AS a(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer);
 WHEN 'health_acs_create_demand' THEN SELECT public.health_acs_create_demand(a.p_operation,a.p_person,a.p_service,a.p_revision,a.p_reason,a.p_contact,a.p_followup) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid);
 WHEN 'health_acs_demand_from_need' THEN SELECT public.health_acs_demand_from_need(a.p_need,a.p_operation,a.p_revision,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_need uuid,p_operation uuid,p_revision integer,p_reason text);
 WHEN 'health_acs_record_movement' THEN SELECT public.health_acs_record_movement(a.p_operation,a.p_member,a.p_kind,a.p_target,a.p_relationship,a.p_replacement,a.p_date,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_member uuid,p_kind text,p_target uuid,p_relationship text,p_replacement uuid,p_date date,p_reason text);
 WHEN 'health_acs_record_family_move' THEN SELECT public.health_acs_record_family_move(a.p_operation,a.p_family,a.p_kind,a.p_target,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_family uuid,p_kind text,p_target uuid,p_reason text);
 WHEN 'health_acs_confirm_inventory' THEN SELECT public.health_acs_confirm_inventory(a.p_operation,a.p_lot,a.p_building,a.p_map,a.p_units) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid,p_units integer);
 WHEN 'health_acs_esus_save' THEN SELECT public.health_acs_esus_save(a.p_operation,a.p_subject_type,a.p_subject,a.p_block,a.p_revision,a.p_expected,a.p_answers,a.p_reason) INTO payload FROM jsonb_to_record(p_args) AS a(p_operation uuid,p_subject_type text,p_subject uuid,p_block text,p_revision integer,p_expected integer,p_answers jsonb,p_reason text);
 ELSE RAISE EXCEPTION 'Atividade indisponível para sincronização.' USING ERRCODE='42501';
 END CASE;
 IF payload IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Resultado de atividade inesperado.' USING ERRCODE='22023';END IF;
 -- The offline queue uses only these original response properties. Do not
 -- duplicate names, answers, documents, reports or other nominal payload.
 receipt:=jsonb_strip_nulls(jsonb_build_object('id',payload->'id','version',payload->'version','revision',payload->'revision','status',payload->'status','member_id',payload->'member_id','person_id',payload->'person_id','due_date',payload->'due_date','export_status',payload->'export_status','synced_at',server_time));
 INSERT INTO app_private.acs_replay_receipts(actor_uid,operation_id,municipality_id,assignment_id,microarea_id,rpc_name,task_id,request_hash,receipt,synced_at)
 VALUES(auth.uid(),op,c.municipality_id,c.assignment_id,c.microarea_id,p_rpc,p_task,fingerprint,receipt,server_time);
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
 VALUES(c.municipality_id,auth.uid(),'SINCRONIZACAO',op,'REPLAY_'||p_rpc,jsonb_build_object('task',p_task,'rpc',p_rpc,'sync_at',server_time,'status','APLICADA'));
 DELETE FROM app_private.acs_replay_context WHERE tx=txid_current();
 RETURN receipt;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_offline_replay(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_offline_replay(text,text,jsonb) TO authenticated;
CREATE FUNCTION public.health_acs_offline_replay(p_task text,p_rpc text,p_args jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_offline_replay(p_task,p_rpc,p_args)$$;
REVOKE ALL ON FUNCTION public.health_acs_offline_replay(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_offline_replay(text,text,jsonb) TO authenticated;
CREATE FUNCTION app_private.health_acs_audit_v3(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer,p_record uuid,p_action text,p_origin text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();tz text;result jsonb;total integer;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>app_private.health_catalog_today(m) OR p_to-p_from>365 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR length(coalesce(p_entity,''))>60 OR length(coalesce(p_action,''))>80 OR (p_origin IS NOT NULL AND p_origin NOT IN ('ONLINE','FILA_OFFLINE','SISTEMA','NAO_REGISTRADA')) THEN RAISE EXCEPTION 'Consulta inválida.' USING ERRCODE='22023';END IF;
 SELECT timezone INTO tz FROM public.municipalities WHERE id=m;
 WITH events AS MATERIALIZED(
 SELECT id,actor_uid,entity_type,entity_id,action,occurred_at,audit_origin,audit_sync_at FROM app_private.acs_registration_audit WHERE municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'DEMANDA',e.demand_id,e.action,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.health_demand_events e JOIN app_private.health_demands d ON d.id=e.demand_id WHERE d.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'NECESSIDADE',e.need_id,e.action,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.health_need_events e JOIN app_private.health_needs n ON n.id=e.need_id WHERE n.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'BUSCA_ATIVA',e.task_id,e.action,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_search_attempts e JOIN app_private.acs_search_tasks t ON t.id=e.task_id JOIN app_private.health_needs n ON n.id=t.need_id WHERE n.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'ACOMPANHAMENTO',e.followup_id,e.action,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_followup_events e JOIN app_private.acs_followups f ON f.id=e.followup_id WHERE f.municipality_id=m
 UNION ALL SELECT e.operation_id,e.actor_uid,'CONTATO',e.contact_id,'REVISAO_'||e.version,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_contact_revisions e JOIN app_private.acs_field_contacts v ON v.id=e.contact_id WHERE v.municipality_id=m
 UNION ALL SELECT e.operation_id,e.actor_uid,'AGENDA',e.task_id,e.action,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_task_events e JOIN app_private.acs_field_tasks t ON t.id=e.task_id WHERE t.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'MOVIMENTACAO',e.member_id,e.kind,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_member_movements e WHERE e.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'MUDANCA_FAMILIAR',e.family_id,e.kind,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_family_moves e WHERE e.municipality_id=m
 UNION ALL SELECT e.decision_operation,e.decided_by,'MOVIMENTACAO',e.member_id,'DECISAO_'||e.status,e.decided_at,e.audit_decision_origin,NULL::timestamptz FROM app_private.acs_member_movements e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.decision_operation,e.decision_by,'MUDANCA_FAMILIAR',e.family_id,'DECISAO_'||e.status,e.decided_at,e.audit_decision_origin,NULL::timestamptz FROM app_private.acs_family_moves e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.id,e.actor_uid,'IDENTIDADE',e.family_id,'SOLICITAR_REVISAO',e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m
 UNION ALL SELECT e.decision_operation,e.decided_by,'IDENTIDADE',e.family_id,'DECISAO_'||e.status,e.decided_at,e.audit_decision_origin,NULL::timestamptz FROM app_private.acs_identity_reviews e WHERE e.municipality_id=m AND e.decided_at IS NOT NULL
 UNION ALL SELECT e.service_id,e.actor_uid,'CATALOGO_SERVICO',e.service_id,'VERSAO_'||e.revision,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.health_service_revisions e JOIN app_private.health_service_catalog s ON s.id=e.service_id WHERE s.municipality_id=m
 UNION ALL SELECT e.rule_id,e.actor_uid,'REGRA_BUSCA',e.rule_id,'VERSAO_'||e.revision,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.health_search_rule_revisions e JOIN app_private.health_search_rules r ON r.id=e.rule_id WHERE r.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'TERRITORIO',e.lot_id,'REVISAO_'||e.revision,e.recorded_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_territory_observations e WHERE e.municipality_id=m
 UNION ALL SELECT e.id,e.actor_uid,'COMPLEMENTO_ESUS',c.subject_id,'VERSAO_'||e.version,e.created_at,e.audit_origin,e.audit_sync_at FROM app_private.acs_esus_complement_events e JOIN app_private.acs_esus_complements c ON c.id=e.complement_id WHERE c.municipality_id=m
 ), filtered AS MATERIALIZED(SELECT e.*,u.nome AS actor_name,
 (EXISTS(SELECT 1 FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.id=e.id AND a.old_data IS NOT NULL) OR (e.action ~ '^(VERSAO|REVISAO)_[2-9][0-9]*$|^(VERSAO|REVISAO)_1[0-9]+$')) AS has_before,
 (EXISTS(SELECT 1 FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.id=e.id AND a.new_data IS NOT NULL) OR (e.action ~ '^(VERSAO|REVISAO)_[1-9][0-9]*$')) AS has_after
 FROM events e LEFT JOIN public.usuarios u ON u.uuid=e.actor_uid WHERE e.occurred_at>=(p_from::timestamp AT TIME ZONE tz) AND e.occurred_at<((p_to+1)::timestamp AT TIME ZONE tz) AND(p_actor IS NULL OR e.actor_uid=p_actor) AND(p_entity IS NULL OR e.entity_type=p_entity) AND(p_record IS NULL OR e.entity_id=p_record) AND(p_action IS NULL OR e.action=p_action) AND(p_origin IS NULL OR coalesce(e.audit_origin,'NAO_REGISTRADA')=p_origin))
 SELECT (SELECT count(*) FROM filtered),(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.occurred_at DESC,x.entity_type,x.id,x.action),'[]') FROM(SELECT * FROM filtered ORDER BY occurred_at DESC,entity_type,id,action LIMIT p_limit OFFSET p_offset)x) INTO total,result;
 RETURN jsonb_build_object('total',total,'items',result,'offset',p_offset,'limit',p_limit);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_audit_v3(date,date,uuid,text,integer,integer,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_audit_v3(date,date,uuid,text,integer,integer,uuid,text,text) TO authenticated;
CREATE FUNCTION public.health_acs_audit_v3(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer,p_record uuid,p_action text,p_origin text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_v3(p_from,p_to,p_actor,p_entity,p_offset,p_limit,p_record,p_action,p_origin)$$;
REVOKE ALL ON FUNCTION public.health_acs_audit_v3(date,date,uuid,text,integer,integer,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_audit_v3(date,date,uuid,text,integer,integer,uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_audit_v2(p_from date,p_to date,p_actor uuid,p_entity text,p_offset integer,p_limit integer,p_record uuid,p_action text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_audit_v3(p_from,p_to,p_actor,p_entity,p_offset,p_limit,p_record,p_action,NULL)$$;
COMMIT;
