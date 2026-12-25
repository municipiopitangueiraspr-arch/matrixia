BEGIN;
-- Retentativas online devolvem o ACK original, sem revelar o estado mutável posterior.
CREATE OR REPLACE FUNCTION app_private.health_acs_plan_visit(p_operation uuid,p_kind text,p_subject uuid,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;t app_private.acs_field_tasks;e app_private.acs_task_events;d date;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.agendar');
 s:=app_private.acs_contact_subject(p_kind,p_subject);
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação incompleta.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('acs-plan:'||auth.uid()::text||':'||p_operation::text,0));
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE created_by=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 SELECT * INTO e FROM app_private.acs_task_events WHERE task_id=t.id AND version=1 AND action='CRIADA' AND operation_id=p_operation AND actor_uid=auth.uid();
 IF NOT FOUND OR (t.subject_type,t.subject_id,t.kind,e.reason,t.municipality_id) IS DISTINCT FROM(p_kind,p_subject,'VISITA',btrim(p_reason),(s->>'municipality_id')::uuid) OR t.plan_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',t.id,'status','ABERTA','due_date',e.new_due,'version',e.version);END IF;
 d:=app_private.acs_due_date((s->>'municipality_id')::uuid,p_date,p_days);
 t:=app_private.acs_new_task(p_operation,(s->>'municipality_id')::uuid,p_kind,p_subject,'VISITA',d,p_reason);
 UPDATE app_private.acs_field_tasks SET plan_input=jsonb_build_object('date',p_date,'days',p_days) WHERE id=t.id;
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_change_task(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_field_tasks;e app_private.acs_task_events;s jsonb;old date;d date;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.reprogramar');
 IF p_operation IS NULL OR p_expected IS NULL OR p_expected<1 OR p_action IS NULL OR p_action NOT IN('REPROGRAMADA','CANCELADA') OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Alteração inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE id=p_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject(t.subject_type,t.subject_id);
 IF t.municipality_id IS DISTINCT FROM(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM app_private.acs_task_events WHERE task_id=t.id AND operation_id=p_operation;
 IF FOUND THEN IF e.action<>p_action OR e.actor_uid<>auth.uid() OR e.reason<>btrim(p_reason) OR e.version<>p_expected+1 OR e.change_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',t.id,'status',CASE WHEN e.action='CANCELADA' THEN 'CANCELADA' ELSE 'ABERTA' END,'due_date',e.new_due,'version',e.version);END IF;
 IF t.status<>'ABERTA' OR t.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Tarefa alterada.' USING ERRCODE='40001';END IF;
 old:=t.due_date;IF p_action='REPROGRAMADA' THEN d:=app_private.acs_due_date(t.municipality_id,p_date,p_days);ELSE d:=old;END IF;
 UPDATE app_private.acs_field_tasks SET due_date=d,status=CASE WHEN p_action='CANCELADA' THEN 'CANCELADA' ELSE status END,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,change_input) VALUES(t.id,t.version,p_operation,auth.uid(),p_action,old,d,btrim(p_reason),jsonb_build_object('date',p_date,'days',p_days));
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_followup_event(p_operation uuid,p_followup uuid,p_expected integer,p_person uuid,p_action text,p_category text,p_source text,p_barrier text,p_report text,p_guidance text,p_next_action text,p_contact uuid,p_date date,p_days integer,p_close_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;f app_private.acs_followups;e app_private.acs_followup_events;t app_private.acs_field_tasks;h uuid;due date;old date;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.acompanhamento.registrar');
 s:=app_private.acs_contact_subject('PESSOA',p_person);h:=(s->>'municipality_id')::uuid;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_next_action:=nullif(btrim(p_next_action),'');p_close_reason:=nullif(btrim(p_close_reason),'');
 req:=jsonb_build_object('followup',p_followup,'expected',p_expected,'person',p_person,'action',p_action,'category',p_category,'source',p_source,'barrier',p_barrier,'report',p_report,'guidance',p_guidance,'next_action',p_next_action,'contact',p_contact,'date',p_date,'days',p_days,'close_reason',p_close_reason);
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('ABRIR','OBSERVAR','ENCERRAR') THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('acs-followup:'||auth.uid()::text||':'||p_operation::text,0));
 SELECT * INTO e FROM app_private.acs_followup_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 SELECT * INTO f FROM app_private.acs_followups WHERE id=e.followup_id AND municipality_id=h AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',f.id,'version',e.version,'status',CASE WHEN e.action='ENCERRAR' THEN 'ENCERRADO' ELSE 'ABERTO' END);END IF;
 IF p_action='ABRIR' THEN
  IF p_followup IS NOT NULL OR p_expected IS NOT NULL OR NOT EXISTS(SELECT 1 FROM app_private.acs_followup_catalog WHERE code=p_category AND active) THEN RAISE EXCEPTION 'Categoria inválida.' USING ERRCODE='22023';END IF;
  INSERT INTO app_private.acs_followups(municipality_id,pessoa_id,category,opened_by,opening_assignment_id)
  VALUES(h,p_person,p_category,auth.uid(),(s->>'assignment_id')::uuid) RETURNING * INTO f;
 ELSE
  SELECT * INTO f FROM app_private.acs_followups WHERE id=p_followup AND municipality_id=h AND pessoa_id=p_person FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
  IF f.version IS DISTINCT FROM p_expected OR f.status<>'ABERTO' OR p_category IS DISTINCT FROM f.category THEN RAISE EXCEPTION 'Acompanhamento alterado.' USING ERRCODE='40001';END IF;
 END IF;
 IF p_action='ENCERRAR' THEN
  IF length(coalesce(p_close_reason,'')) NOT BETWEEN 3 AND 1000 OR p_date IS NOT NULL OR p_days IS NOT NULL OR p_source IS NOT NULL OR p_barrier IS NOT NULL OR p_report IS NOT NULL OR p_guidance IS NOT NULL OR p_next_action IS NOT NULL OR p_contact IS NOT NULL THEN RAISE EXCEPTION 'Encerramento operacional exige justificativa.' USING ERRCODE='22023';END IF;
 ELSE
  IF p_close_reason IS NOT NULL OR p_source IS NULL OR p_source NOT IN('AUTORRELATO','OBSERVACAO') OR NOT EXISTS(SELECT 1 FROM app_private.acs_barrier_catalog WHERE code=p_barrier AND active)
  OR length(coalesce(p_report,'')) NOT BETWEEN 3 AND 2000 OR length(coalesce(p_guidance,''))>2000 OR length(coalesce(p_next_action,''))>1000 THEN RAISE EXCEPTION 'Informe fonte, barreira e relato.' USING ERRCODE='22023';END IF;
  IF p_contact IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_field_contacts v WHERE v.id=p_contact AND v.municipality_id=h AND v.actor_uid=auth.uid() AND v.outcome='REALIZADA'
    AND (v.pessoa_id=p_person OR(v.subject_type='FAMILIA' AND v.family_id=(s->>'family_id')::uuid) OR(v.subject_type='DOMICILIO' AND v.household_id=(s->>'household_id')::uuid)))
  THEN RAISE EXCEPTION 'Contato não pertence a este acompanhamento.' USING ERRCODE='42501';END IF;
  IF p_date IS NOT NULL OR p_days IS NOT NULL THEN due:=app_private.acs_due_date(h,p_date,p_days);IF length(coalesce(p_next_action,''))<3 THEN RAISE EXCEPTION 'Informe o próximo passo.' USING ERRCODE='22023';END IF;END IF;
 END IF;
 IF p_action<>'ABRIR' THEN UPDATE app_private.acs_followups SET version=version+1,updated_at=now(),status=CASE WHEN p_action='ENCERRAR' THEN 'ENCERRADO' ELSE status END,closing_reason=p_close_reason,closed_at=CASE WHEN p_action='ENCERRAR' THEN now() ELSE NULL END WHERE id=f.id RETURNING * INTO f;END IF;
 INSERT INTO app_private.acs_followup_events(followup_id,actor_uid,assignment_id,event_date,operation_id,version,action,source,barrier,report,guidance,next_action,closing_reason,contact_id,request_data)
 VALUES(f.id,auth.uid(),(s->>'assignment_id')::uuid,app_private.health_catalog_today(h),p_operation,f.version,p_action,p_source,p_barrier,p_report,p_guidance,p_next_action,p_close_reason,p_contact,req);
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE origin_followup_id=f.id AND status='ABERTA' FOR UPDATE;
 IF p_action='ENCERRAR' AND t.id IS NOT NULL THEN
 UPDATE app_private.acs_field_tasks SET status='CANCELADA',version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason) VALUES(t.id,t.version,p_operation,auth.uid(),'CANCELADA',t.due_date,t.due_date,p_close_reason);
 ELSIF due IS NOT NULL THEN
  IF t.id IS NULL THEN t:=app_private.acs_new_task(gen_random_uuid(),h,'PESSOA',p_person,'RETORNO',due,p_next_action,p_contact);UPDATE app_private.acs_field_tasks SET origin_followup_id=f.id WHERE id=t.id;
  ELSE old:=t.due_date;UPDATE app_private.acs_field_tasks SET due_date=due,reason=p_next_action,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
  INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason) VALUES(t.id,t.version,p_operation,auth.uid(),'REPROGRAMADA',old,due,p_next_action);END IF;
 END IF;
 RETURN jsonb_build_object('id',f.id,'version',f.version,'status',f.status);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_search_attempt(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_search_tasks;n app_private.health_needs;e app_private.acs_search_attempts;s jsonb;due date;req jsonb;c record;next_task jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar');
 -- Serialize all execution/deferral by municipal microarea before locking
 -- domain records; a concurrent retry sees the latest ranking.
 SELECT * INTO c FROM app_private.health_acs_field_context();
 PERFORM pg_advisory_xact_lock(hashtextextended('acs-search:'||c.municipality_id::text||':'||c.microarea_id::text,0));
 SELECT * INTO t FROM app_private.acs_search_tasks WHERE id=p_task;
 IF NOT FOUND THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 -- same lock order for all source/operator/ACS mutations
 SELECT * INTO n FROM app_private.health_needs WHERE id=t.need_id FOR UPDATE;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO t FROM app_private.acs_search_tasks WHERE id=p_task FOR UPDATE;
 req:=jsonb_build_object('task',p_task,'expected',p_expected,'mode',p_mode,'action',p_action,'reason',btrim(p_reason),'date',p_date,'days',p_days);
 SELECT * INTO e FROM app_private.acs_search_attempts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',t.id,'version',e.version,'status',CASE WHEN e.action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','ADIAR_SEM_CONTATO') THEN 'ABERTA' ELSE 'ENCERRADA' END,'need_status',CASE WHEN e.action='DIVERGENCIA' THEN 'VERIFICACAO' ELSE 'PENDENTE' END);END IF;
 IF t.version IS DISTINCT FROM p_expected OR t.status<>'ABERTA' OR n.status<>'PENDENTE' THEN RAISE EXCEPTION 'Busca alterada.' USING ERRCODE='40001';END IF;
 next_task:=app_private.health_acs_search_next();
 IF (next_task->>'task_id')::uuid IS DISTINCT FROM p_task THEN RAISE EXCEPTION 'A próxima busca mudou ou ainda não está no prazo. Atualize a jornada.' USING ERRCODE='40001';END IF;
 IF p_operation IS NULL OR (p_action='ADIAR_SEM_CONTATO' AND p_mode IS NOT NULL) OR (p_action IS DISTINCT FROM 'ADIAR_SEM_CONTATO' AND (p_mode IS NULL OR p_mode NOT IN('PRESENCIAL','TELEFONE','COMUNICADO','OUTRO'))) OR p_action IS NULL OR p_action NOT IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','ADIAR_SEM_CONTATO','RECUSA','DIVERGENCIA','ORIENTADO') OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe modalidade, resultado e relato.' USING ERRCODE='22023';END IF;
 IF p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','ADIAR_SEM_CONTATO') THEN due:=app_private.acs_due_date(n.municipality_id,p_date,p_days);
 IF p_action='ADIAR_SEM_CONTATO' AND due<=app_private.health_catalog_today(n.municipality_id) THEN RAISE EXCEPTION 'Escolha um dia futuro para adiar sem contato.' USING ERRCODE='22023';END IF;
 ELSIF p_date IS NOT NULL OR p_days IS NOT NULL THEN RAISE EXCEPTION 'Prazo só para retorno.' USING ERRCODE='22023';END IF;
 UPDATE app_private.acs_search_tasks SET version=version+1,due_date=coalesce(due,due_date),status=CASE WHEN p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','ADIAR_SEM_CONTATO') THEN status ELSE 'ENCERRADA' END,closed_reason=CASE WHEN p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','ADIAR_SEM_CONTATO') THEN null ELSE p_action END,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,assignment_id,operation_id,mode,action,reason,next_due,request_data) VALUES(t.id,t.version,auth.uid(),(s->>'assignment_id')::uuid,p_operation,p_mode,p_action,btrim(p_reason),due,req);
 IF p_action='DIVERGENCIA' THEN
 UPDATE app_private.health_needs SET status='VERIFICACAO',version=version+1,updated_at=now() WHERE id=n.id RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,reason,request_data) VALUES(n.id,n.version,'VERIFICAR',auth.uid(),btrim(p_reason),req);
 END IF;
 RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status,'need_status',n.status);
END$$;
COMMIT;
