-- A01: next eligible task is server-authoritative; history remains read-only.
BEGIN;
CREATE INDEX acs_search_due_open_idx ON app_private.acs_search_tasks(due_date,need_id,id) WHERE status='ABERTA';
CREATE FUNCTION app_private.health_acs_search_next()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); SELECT * INTO c FROM app_private.health_acs_field_context();

 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.open_first DESC,x.overdue DESC,x.priority DESC,x.due_date,x.attempt_count DESC,x.created_at DESC,x.task_id),'[]') INTO result FROM(
 SELECT n.id AS need_id,n.pessoa_id AS person_id,ctx.s->>'label' AS person_name,n.category,cat.label,cat.question,n.origin,n.reason,n.status AS need_status,n.service_id,sr.label AS service,t.id AS task_id,t.status AS task_status,t.version,t.due_date,t.closed_reason,t.created_at,sr.priority,(SELECT count(*)::int FROM app_private.acs_search_attempts a JOIN app_private.acs_search_tasks at ON at.id=a.task_id WHERE at.need_id=n.id AND a.mode IS NOT NULL) AS attempt_count,(t.due_date<app_private.health_catalog_today(c.municipality_id)) AS overdue,(t.status='ABERTA') AS open_first
 FROM app_private.health_needs n JOIN app_private.acs_search_tasks t ON t.need_id=n.id
 JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 CROSS JOIN LATERAL(SELECT app_private.acs_contact_try_subject('PESSOA',n.pessoa_id) s)ctx
 WHERE n.municipality_id=c.municipality_id AND ctx.s IS NOT NULL AND n.status='PENDENTE' AND t.status='ABERTA' AND t.due_date<=app_private.health_catalog_today(c.municipality_id) ORDER BY(t.status='ABERTA') DESC,overdue DESC,sr.priority DESC,t.due_date,attempt_count DESC,t.created_at DESC,t.id LIMIT 1)x;RETURN result->0;
END$$;


CREATE FUNCTION public.health_acs_search_next() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_search_next()$$;
REVOKE ALL ON FUNCTION app_private.health_acs_search_next(),public.health_acs_search_next() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_search_next(),public.health_acs_search_next() TO authenticated;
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
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status);END IF;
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
