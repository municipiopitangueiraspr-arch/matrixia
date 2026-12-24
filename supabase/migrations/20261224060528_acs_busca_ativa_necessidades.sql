-- G5: necessidade, busca e atendimento são registros diferentes.
BEGIN;
CREATE TABLE app_private.health_need_categories(code text PRIMARY KEY,label text NOT NULL,question text NOT NULL);
INSERT INTO app_private.health_need_categories VALUES
 ('VACINA','Vacinação pendente de conferência','A família informou se a vacina foi realizada?'),
 ('CONSULTA','Consulta pendente','O que dificultou o comparecimento ou agendamento?'),
 ('EXAME','Exame pendente','O que está dificultando a realização do exame?'),
 ('FALTA','Não comparecimento','A pessoa relatou por que não compareceu?'),
 ('PRE_NATAL','Acesso ao pré-natal','A pessoa relatou se está recebendo acompanhamento?'),
 ('CRONICO','Acompanhamento relatado de condição crônica','A pessoa tem conseguido manter o acompanhamento?'),
 ('OUTRA','Outra necessidade','Qual é a dificuldade relatada?');
CREATE TABLE app_private.health_search_rules(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 code text NOT NULL CHECK(code~'^[A-Z][A-Z0-9_]{1,49}$'),revision integer NOT NULL DEFAULT 1,UNIQUE(municipality_id,code)
);
CREATE TABLE app_private.health_search_rule_revisions(
 rule_id uuid NOT NULL REFERENCES app_private.health_search_rules,revision integer NOT NULL,
 service_id uuid NOT NULL,service_revision integer NOT NULL,category text NOT NULL REFERENCES app_private.health_need_categories,
 FOREIGN KEY(service_id,service_revision) REFERENCES app_private.health_service_revisions,
 source_contract text NOT NULL,return_days integer NOT NULL CHECK(return_days BETWEEN 0 AND 365),active boolean NOT NULL,
 actor_uid uuid NOT NULL REFERENCES auth.users,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(rule_id,revision)
);
CREATE TABLE app_private.health_needs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 pessoa_id uuid NOT NULL REFERENCES public.pessoas,service_id uuid NOT NULL,service_revision integer NOT NULL,
 FOREIGN KEY(service_id,service_revision) REFERENCES app_private.health_service_revisions,
 category text NOT NULL REFERENCES app_private.health_need_categories,origin text NOT NULL CHECK(origin IN('ACS','PROFISSIONAL','SISTEMA')),
 origin_reference text NOT NULL,origin_actor uuid REFERENCES auth.users,rule_id uuid,rule_revision integer,
 FOREIGN KEY(rule_id,rule_revision) REFERENCES app_private.health_search_rule_revisions,
 reason text NOT NULL,status text NOT NULL DEFAULT 'PENDENTE' CHECK(status IN('PENDENTE','VERIFICACAO','RESOLVIDA','NAO_APLICAVEL')),
 version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((origin='SISTEMA')=(rule_id IS NOT NULL AND rule_revision IS NOT NULL))
);
CREATE UNIQUE INDEX health_need_system_dedupe ON app_private.health_needs(rule_id,origin_reference) WHERE origin='SISTEMA';
CREATE UNIQUE INDEX health_need_manual_dedupe ON app_private.health_needs(municipality_id,pessoa_id,service_id,category) WHERE origin='ACS' AND status IN('PENDENTE','VERIFICACAO');
CREATE UNIQUE INDEX health_need_prof_dedupe ON app_private.health_needs(municipality_id,origin_reference,category) WHERE origin='PROFISSIONAL';
CREATE INDEX health_needs_person_idx ON app_private.health_needs(municipality_id,pessoa_id,status);
CREATE TABLE app_private.health_need_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),need_id uuid NOT NULL REFERENCES app_private.health_needs,version integer NOT NULL,
 action text NOT NULL,actor_uid uuid REFERENCES auth.users,operation_id uuid,source_reference text,reason text,
 request_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(need_id,version),UNIQUE(actor_uid,operation_id)
);
CREATE TABLE app_private.acs_search_tasks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),need_id uuid NOT NULL REFERENCES app_private.health_needs,due_date date NOT NULL,
 status text NOT NULL DEFAULT 'ABERTA' CHECK(status IN('ABERTA','ENCERRADA')),version integer NOT NULL DEFAULT 1,
 closed_reason text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX acs_search_open_task ON app_private.acs_search_tasks(need_id) WHERE status='ABERTA';
CREATE TABLE app_private.acs_search_attempts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),task_id uuid NOT NULL REFERENCES app_private.acs_search_tasks,version integer NOT NULL,
 actor_uid uuid REFERENCES auth.users,assignment_id uuid,operation_id uuid,mode text,action text NOT NULL,reason text NOT NULL,
 next_due date,request_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(task_id,version),UNIQUE(actor_uid,operation_id)
);
ALTER TABLE app_private.health_demands ADD COLUMN need_id uuid REFERENCES app_private.health_needs;
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['health_need_categories','health_search_rules','health_search_rule_revisions','health_needs','health_need_events','acs_search_tasks','acs_search_attempts'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON app_private.%I FROM PUBLIC,anon,authenticated,service_role',t);END LOOP;END$$;
CREATE FUNCTION app_private.health_search_rule_save(p_id uuid,p_expected integer,p_code text,p_service uuid,p_category text,p_contract text,p_days integer,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();r app_private.health_search_rules;s app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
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
CREATE FUNCTION app_private.health_search_catalog(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c record;
BEGIN
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN IF NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 END IF;
 RETURN jsonb_build_object('categories',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.label) FROM app_private.health_need_categories x),
 'rules',CASE WHEN p_manage IS TRUE THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT r.id,r.code,r.revision,v.service_id,v.category,v.source_contract,v.return_days,v.active FROM app_private.health_search_rules r JOIN app_private.health_search_rule_revisions v ON v.rule_id=r.id AND v.revision=r.revision WHERE r.municipality_id=m)x) ELSE '[]'::jsonb END);
END$$;
CREATE FUNCTION app_private.health_new_need(p_m uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_origin text,p_reference text,p_actor uuid,p_rule uuid,p_rule_revision integer,p_reason text,p_due date,p_operation uuid,p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;t app_private.acs_search_tasks;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.pessoas WHERE id=p_person AND municipio_id=p_m AND situacao_cadastral='ativa')
 OR NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog WHERE id=p_service AND municipality_id=p_m)
 OR NOT EXISTS(SELECT 1 FROM app_private.health_need_categories WHERE code=p_category)
 OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 OR length(coalesce(p_reference,'')) NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'Necessidade ou pessoa indisponível.' USING ERRCODE='22023';END IF;
 INSERT INTO app_private.health_needs(municipality_id,pessoa_id,service_id,service_revision,category,origin,origin_reference,origin_actor,rule_id,rule_revision,reason)
 VALUES(p_m,p_person,p_service,p_revision,p_category,p_origin,p_reference,p_actor,p_rule,p_rule_revision,btrim(p_reason)) RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,operation_id,source_reference,reason,request_data)
 VALUES(n.id,1,'ABRIR',p_actor,p_operation,p_reference,n.reason,p_request);
 INSERT INTO app_private.acs_search_tasks(need_id,due_date) VALUES(n.id,p_due) RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,action,reason,next_due,request_data) VALUES(t.id,1,p_actor,'CRIAR','Necessidade registrada',p_due,'{}');
 RETURN jsonb_build_object('id',n.id,'task_id',t.id,'version',n.version,'status',n.status);
END$$;
REVOKE ALL ON FUNCTION app_private.health_new_need(uuid,uuid,uuid,integer,text,text,text,uuid,uuid,integer,text,date,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_open_need(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;e app_private.health_need_events;n app_private.health_needs;req jsonb;
BEGIN
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'category',p_category,'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO n FROM app_private.health_needs WHERE id=e.need_id AND municipality_id=m AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ABRIR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments est ON est.id=t.establishment_id WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND t.active AND est.active) THEN RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE='40001';END IF;
 RETURN app_private.health_new_need(m,p_person,p_service,p_revision,p_category,'ACS',p_operation::text,auth.uid(),null,null,p_reason,app_private.acs_due_date(m,null,p_days),p_operation,req);
END$$;
-- Profissional pode abrir busca de uma pessoa que já está numa demanda sob sua competência;
-- não se cria pesquisa populacional irrestrita para o setor.
CREATE FUNCTION app_private.health_professional_open_need(p_operation uuid,p_demand uuid,p_category text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;n app_private.health_needs;e app_private.health_need_events;req jsonb;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_demand;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Demanda indisponível.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('demand',p_demand,'category',p_category,'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO n FROM app_private.health_needs WHERE id=e.need_id AND municipality_id=d.municipality_id AND pessoa_id=d.pessoa_id;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ABRIR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 RETURN app_private.health_new_need(d.municipality_id,d.pessoa_id,d.service_id,d.service_revision,p_category,'PROFISSIONAL',p_demand::text,auth.uid(),null,null,p_reason,app_private.acs_due_date(d.municipality_id,null,p_days),p_operation,req);
END$$;
-- Contrato de ingestão desabilitado até regra ativa aprovada + fonte efetivamente
-- integrada. Não inferir atrasos por idade, data ou informações incompletas.
CREATE FUNCTION app_private.health_ingest_need(p_m uuid,p_rule uuid,p_revision integer,p_contract text,p_event text,p_person uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r app_private.health_search_rules;v app_private.health_search_rule_revisions;n app_private.health_needs;req jsonb;
BEGIN
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT 1 FROM public.municipalities WHERE id=p_m AND active) THEN RAISE EXCEPTION 'Somente integração confiável.' USING ERRCODE='42501';END IF;
 SELECT * INTO r FROM app_private.health_search_rules WHERE id=p_rule AND municipality_id=p_m FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Regra indisponível.' USING ERRCODE='42501';END IF;
 req:=jsonb_build_object('municipality',p_m,'rule',p_rule,'revision',p_revision,'contract',p_contract,'event',p_event,'person',p_person,'reason',btrim(p_reason));
 SELECT * INTO n FROM app_private.health_needs WHERE rule_id=r.id AND origin_reference=p_event AND origin='SISTEMA';
 IF FOUND THEN
 IF NOT EXISTS(SELECT 1 FROM app_private.health_need_events WHERE need_id=n.id AND version=1 AND request_data=req) THEN RAISE EXCEPTION 'Evento já recebido com conteúdo diferente.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 SELECT * INTO v FROM app_private.health_search_rule_revisions WHERE rule_id=r.id AND revision=r.revision AND active AND source_contract=p_contract;
 IF NOT FOUND OR r.revision IS DISTINCT FROM p_revision OR NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions sr ON sr.service_id=c.id AND sr.revision=c.revision WHERE c.id=v.service_id AND c.revision=v.service_revision AND sr.active) THEN RAISE EXCEPTION 'Regra inativa ou versão desatualizada.' USING ERRCODE='40001';END IF;
 RETURN app_private.health_new_need(p_m,p_person,v.service_id,v.service_revision,v.category,'SISTEMA',p_event,null,r.id,r.revision,p_reason,app_private.health_catalog_today(p_m)+v.return_days,null,req);
END$$;
CREATE FUNCTION app_private.health_acs_search_attempt(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_search_tasks;n app_private.health_needs;e app_private.acs_search_attempts;s jsonb;due date;req jsonb;
BEGIN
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
 IF p_operation IS NULL OR p_mode IS NULL OR p_mode NOT IN('PRESENCIAL','TELEFONE','COMUNICADO','OUTRO') OR p_action IS NULL OR p_action NOT IN('RETORNAR','RECUSA','DIVERGENCIA','ORIENTADO') OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe modalidade, resultado e relato.' USING ERRCODE='22023';END IF;
 IF p_action='RETORNAR' THEN due:=app_private.acs_due_date(n.municipality_id,p_date,p_days);
 ELSIF p_date IS NOT NULL OR p_days IS NOT NULL THEN RAISE EXCEPTION 'Prazo só para retorno.' USING ERRCODE='22023';END IF;
 UPDATE app_private.acs_search_tasks SET version=version+1,due_date=coalesce(due,due_date),status=CASE WHEN p_action='RETORNAR' THEN status ELSE 'ENCERRADA' END,closed_reason=CASE WHEN p_action='RETORNAR' THEN null ELSE p_action END,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,assignment_id,operation_id,mode,action,reason,next_due,request_data) VALUES(t.id,t.version,auth.uid(),(s->>'assignment_id')::uuid,p_operation,p_mode,p_action,btrim(p_reason),due,req);
 IF p_action='DIVERGENCIA' THEN
 UPDATE app_private.health_needs SET status='VERIFICACAO',version=version+1,updated_at=now() WHERE id=n.id RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,reason,request_data) VALUES(n.id,n.version,'VERIFICAR',auth.uid(),btrim(p_reason),req);
 END IF;
 RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status,'need_status',n.status);
END$$;
CREATE FUNCTION app_private.health_need_decision(p_need uuid,p_expected integer,p_operation uuid,p_action text,p_reference text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;t app_private.acs_search_tasks;e app_private.health_need_events;req jsonb;due date;status_next text;
BEGIN
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(n.municipality_id,n.service_id,n.service_revision) THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 req:=jsonb_build_object('need',p_need,'expected',p_expected,'action',p_action,'reference',btrim(p_reference),'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',n.id,'status',n.status,'version',n.version);END IF;
 IF n.version IS DISTINCT FROM p_expected OR n.status NOT IN('PENDENTE','VERIFICACAO') THEN RAISE EXCEPTION 'Necessidade alterada.' USING ERRCODE='40001';END IF;
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('RESOLVER','NAO_APLICAVEL','NOVA_BUSCA') OR length(coalesce(btrim(p_reference),'')) NOT BETWEEN 3 AND 200 OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão exige referência do registro da fonte e justificativa.' USING ERRCODE='22023';END IF;
 SELECT * INTO t FROM app_private.acs_search_tasks WHERE need_id=n.id AND status='ABERTA' FOR UPDATE;
 IF p_action='NOVA_BUSCA' THEN
 IF t.id IS NOT NULL THEN RAISE EXCEPTION 'Há busca aberta.' USING ERRCODE='40001';END IF;
 due:=app_private.acs_due_date(n.municipality_id,null,p_days);
 INSERT INTO app_private.acs_search_tasks(need_id,due_date) VALUES(n.id,due) RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,action,reason,next_due,request_data) VALUES(t.id,1,auth.uid(),'CRIAR',btrim(p_reason),due,req);
 status_next:='PENDENTE';
 ELSE
 IF p_days IS NOT NULL THEN RAISE EXCEPTION 'Prazo só para nova busca.' USING ERRCODE='22023';END IF;
 status_next:=CASE WHEN p_action='RESOLVER' THEN 'RESOLVIDA' ELSE 'NAO_APLICAVEL' END;
 IF t.id IS NOT NULL THEN UPDATE app_private.acs_search_tasks SET status='ENCERRADA',closed_reason='DECISAO_FONTE',version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,action,reason,request_data) VALUES(t.id,t.version,auth.uid(),'DECISAO_FONTE','Decisão registrada pelo setor responsável',req);END IF;
 END IF;
 UPDATE app_private.health_needs SET status=status_next,version=version+1,updated_at=now() WHERE id=n.id RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,operation_id,source_reference,reason,request_data) VALUES(n.id,n.version,p_action,auth.uid(),p_operation,btrim(p_reference),btrim(p_reason),req);
 RETURN jsonb_build_object('id',n.id,'status',n.status,'version',n.version);
END$$;
CREATE FUNCTION app_private.health_acs_search_list(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_person IS NOT NULL THEN PERFORM app_private.acs_contact_subject('PESSOA',p_person);END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.open_first DESC,x.due_date,x.created_at DESC,x.task_id),'[]') INTO result FROM(
 SELECT n.id AS need_id,n.pessoa_id AS person_id,ctx.s->>'label' AS person_name,n.category,cat.label,cat.question,n.origin,n.reason,n.status AS need_status,n.service_id,sr.label AS service,t.id AS task_id,t.status AS task_status,t.version,t.due_date,t.closed_reason,t.created_at,(t.status='ABERTA') AS open_first
 FROM app_private.health_needs n JOIN app_private.acs_search_tasks t ON t.need_id=n.id
 JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 CROSS JOIN LATERAL(SELECT app_private.acs_contact_try_subject('PESSOA',n.pessoa_id) s)ctx
 WHERE n.municipality_id=c.municipality_id AND ctx.s IS NOT NULL AND(p_person IS NULL OR n.pessoa_id=p_person)
  AND (p_filter IS NULL OR t.status=p_filter) ORDER BY(t.status='ABERTA') DESC,t.due_date,t.created_at DESC,t.id LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;
CREATE FUNCTION app_private.health_search_attempt_history(p_task uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;s jsonb;result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  SELECT hn.* INTO n FROM app_private.health_needs hn JOIN app_private.acs_search_tasks t ON t.need_id=hn.id WHERE t.id=p_task;
 IF NOT FOUND THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Busca indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(SELECT version,action,mode,reason,next_due,created_at FROM app_private.acs_search_attempts WHERE task_id=p_task ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;
CREATE FUNCTION app_private.health_sector_needs(p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY CASE WHEN x.status IN ('PENDENTE','VERIFICACAO') THEN 0 ELSE 1 END,x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT n.id,n.status,n.version,p.nome_completo AS person_name,cat.label,n.reason,n.origin,n.updated_at,sr.label AS service,
 EXISTS(SELECT 1 FROM app_private.acs_search_tasks t WHERE t.need_id=n.id AND t.status='ABERTA') AS open_task,
 (SELECT e.reason FROM app_private.health_need_events e WHERE e.need_id=n.id AND e.action='VERIFICAR' ORDER BY e.version DESC LIMIT 1) AS verification,
 (SELECT t.closed_reason FROM app_private.acs_search_tasks t WHERE t.need_id=n.id ORDER BY t.updated_at DESC LIMIT 1) AS last_task_result
 FROM app_private.health_needs n JOIN public.pessoas p ON p.id=n.pessoa_id JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 WHERE n.municipality_id=m AND app_private.health_service_operator(m,n.service_id,n.service_revision) ORDER BY CASE WHEN n.status IN ('PENDENTE','VERIFICACAO') THEN 0 ELSE 1 END,n.updated_at DESC,n.id LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;
CREATE FUNCTION app_private.health_acs_demand_from_need(p_need uuid,p_operation uuid,p_revision integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;s jsonb;d app_private.health_demands;result jsonb;
BEGIN
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',n.pessoa_id);
 IF n.municipality_id<>(s->>'municipality_id')::uuid OR n.status NOT IN('PENDENTE','VERIFICACAO') THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 result:=app_private.health_acs_create_demand(p_operation,n.pessoa_id,n.service_id,p_revision,p_reason,null,null);
 SELECT * INTO d FROM app_private.health_demands WHERE id=(result->>'id')::uuid FOR UPDATE;
 IF d.need_id IS NOT NULL AND d.need_id<>n.id THEN RAISE EXCEPTION 'Solicitação já vinculada.' USING ERRCODE='40001';END IF;
 IF d.need_id IS NULL THEN UPDATE app_private.health_demands SET need_id=n.id WHERE id=d.id;END IF;
 RETURN result;
END$$;
CREATE FUNCTION app_private.health_sector_need_history(p_need uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need;
 IF NOT FOUND OR NOT app_private.health_service_operator(n.municipality_id,n.service_id,n.service_revision) THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(
 SELECT version,action,source_reference,reason,created_at FROM app_private.health_need_events WHERE need_id=n.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
CREATE FUNCTION public.health_sector_need_history(p_need uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_sector_need_history(p_need,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_sector_need_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_sector_need_history(uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_sector_need_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_sector_need_history(uuid,integer) TO authenticated;
CREATE FUNCTION public.health_search_rule_save(p_id uuid,p_expected integer,p_code text,p_service uuid,p_category text,p_contract text,p_days integer,p_active boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_search_rule_save(p_id,p_expected,p_code,p_service,p_category,p_contract,p_days,p_active)$$;
REVOKE ALL ON FUNCTION public.health_search_rule_save(uuid,integer,text,uuid,text,text,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_search_rule_save(uuid,integer,text,uuid,text,text,integer,boolean) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_search_rule_save(uuid,integer,text,uuid,text,text,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_search_rule_save(uuid,integer,text,uuid,text,text,integer,boolean) TO authenticated;
CREATE FUNCTION public.health_search_catalog(p_manage boolean DEFAULT false) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_search_catalog(p_manage)$$;
REVOKE ALL ON FUNCTION public.health_search_catalog(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_search_catalog(boolean) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_search_catalog(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_search_catalog(boolean) TO authenticated;
CREATE FUNCTION public.health_acs_open_need(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_reason text,p_days integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_open_need(p_operation,p_person,p_service,p_revision,p_category,p_reason,p_days)$$;
REVOKE ALL ON FUNCTION public.health_acs_open_need(uuid,uuid,uuid,integer,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_open_need(uuid,uuid,uuid,integer,text,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_open_need(uuid,uuid,uuid,integer,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_open_need(uuid,uuid,uuid,integer,text,text,integer) TO authenticated;
CREATE FUNCTION public.health_professional_open_need(p_operation uuid,p_demand uuid,p_category text,p_reason text,p_days integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_professional_open_need(p_operation,p_demand,p_category,p_reason,p_days)$$;
REVOKE ALL ON FUNCTION public.health_professional_open_need(uuid,uuid,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_professional_open_need(uuid,uuid,text,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_professional_open_need(uuid,uuid,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_professional_open_need(uuid,uuid,text,text,integer) TO authenticated;
CREATE FUNCTION public.health_ingest_need(p_m uuid,p_rule uuid,p_revision integer,p_contract text,p_event text,p_person uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT app_private.health_ingest_need(p_m,p_rule,p_revision,p_contract,p_event,p_person,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_ingest_need(uuid,uuid,integer,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_ingest_need(uuid,uuid,integer,text,text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION app_private.health_ingest_need(uuid,uuid,integer,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.health_acs_search_attempt(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_search_attempt(p_task,p_expected,p_operation,p_mode,p_action,p_reason,p_date,p_days)$$;
REVOKE ALL ON FUNCTION public.health_acs_search_attempt(uuid,integer,uuid,text,text,text,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_search_attempt(uuid,integer,uuid,text,text,text,date,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_search_attempt(uuid,integer,uuid,text,text,text,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_search_attempt(uuid,integer,uuid,text,text,text,date,integer) TO authenticated;
CREATE FUNCTION public.health_need_decision(p_need uuid,p_expected integer,p_operation uuid,p_action text,p_reference text,p_reason text,p_days integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_need_decision(p_need,p_expected,p_operation,p_action,p_reference,p_reason,p_days)$$;
REVOKE ALL ON FUNCTION public.health_need_decision(uuid,integer,uuid,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_need_decision(uuid,integer,uuid,text,text,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_need_decision(uuid,integer,uuid,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_need_decision(uuid,integer,uuid,text,text,text,integer) TO authenticated;
CREATE FUNCTION public.health_acs_search_list(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_search_list(p_person,p_offset,p_filter)$$;
REVOKE ALL ON FUNCTION public.health_acs_search_list(uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_search_list(uuid,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_search_list(uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_search_list(uuid,integer,text) TO authenticated;
CREATE FUNCTION public.health_search_attempt_history(p_task uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_search_attempt_history(p_task,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_search_attempt_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_search_attempt_history(uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_search_attempt_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_search_attempt_history(uuid,integer) TO authenticated;
CREATE FUNCTION public.health_sector_needs(p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_sector_needs(p_offset)$$;
REVOKE ALL ON FUNCTION public.health_sector_needs(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_sector_needs(integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_sector_needs(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_sector_needs(integer) TO authenticated;
CREATE FUNCTION public.health_acs_demand_from_need(p_need uuid,p_operation uuid,p_revision integer,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_demand_from_need(p_need,p_operation,p_revision,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_demand_from_need(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_demand_from_need(uuid,uuid,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_demand_from_need(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_demand_from_need(uuid,uuid,integer,text) TO authenticated;
COMMIT;
