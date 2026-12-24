-- Grupo 4: acompanhamento operacional, não diagnóstico/prontuário.
BEGIN;
CREATE TABLE app_private.acs_followup_catalog(
 code text PRIMARY KEY,label text NOT NULL,active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1
);
INSERT INTO app_private.acs_followup_catalog(code,label) VALUES
 ('GESTACAO','Gestação e acesso ao pré-natal'),('CRIANCA','Acompanhamento da criança'),('IDOSO','Acompanhamento da pessoa idosa'),
 ('HIPERTENSAO','Hipertensão relatada / acompanhamento'),('DIABETES','Diabetes relatada / acompanhamento'),
 ('ACESSO_ATENDIMENTO','Acesso a atendimento'),('MEDICAMENTO','Acesso a medicamento'),('RISCO_SOCIAL','Barreira social relatada'),('OUTRO','Outra necessidade de acompanhamento');
CREATE TABLE app_private.acs_barrier_catalog(code text PRIMARY KEY,label text NOT NULL,active boolean NOT NULL DEFAULT true);
INSERT INTO app_private.acs_barrier_catalog(code,label) VALUES
 ('TRANSPORTE','Transporte'),('HORARIO','Horário incompatível'),('MEDICAMENTO','Acesso a medicamentos'),('AGENDAMENTO','Dificuldade para agendar'),
 ('INFORMACAO','Falta de informação'),('RECUSA','Recusa relatada'),('AUSENCIA','Não comparecimento relatado'),('OUTRA','Outra barreira'),('SEM_BARREIRA','Nenhuma barreira relatada'),('NAO_INFORMADA','Não informada');
CREATE TABLE app_private.acs_followups(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,pessoa_id uuid NOT NULL REFERENCES public.pessoas,
 category text NOT NULL REFERENCES app_private.acs_followup_catalog,opened_by uuid NOT NULL REFERENCES auth.users,opening_assignment_id uuid NOT NULL,
 status text NOT NULL DEFAULT 'ABERTO' CHECK(status IN('ABERTO','ENCERRADO')),version integer NOT NULL DEFAULT 1,
 opened_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,
 closing_reason text
);
CREATE UNIQUE INDEX acs_followups_active_uq ON app_private.acs_followups(municipality_id,pessoa_id,category) WHERE status='ABERTO';
CREATE TABLE app_private.acs_followup_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),followup_id uuid NOT NULL REFERENCES app_private.acs_followups,
 actor_uid uuid NOT NULL REFERENCES auth.users,assignment_id uuid NOT NULL,event_date date NOT NULL,operation_id uuid NOT NULL,
 version integer NOT NULL,action text NOT NULL CHECK(action IN('ABRIR','OBSERVAR','ENCERRAR')),
 source text CHECK(source IN('AUTORRELATO','OBSERVACAO')),barrier text REFERENCES app_private.acs_barrier_catalog,
 report text,guidance text,next_action text,closing_reason text,contact_id uuid REFERENCES app_private.acs_field_contacts,
 request_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(actor_uid,operation_id),UNIQUE(followup_id,version)
);
ALTER TABLE app_private.acs_field_tasks ADD COLUMN origin_followup_id uuid REFERENCES app_private.acs_followups;
CREATE UNIQUE INDEX acs_followup_open_task ON app_private.acs_field_tasks(origin_followup_id) WHERE origin_followup_id IS NOT NULL AND status='ABERTA';
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['acs_followup_catalog','acs_barrier_catalog','acs_followups','acs_followup_events'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON app_private.%I FROM PUBLIC,anon,authenticated,service_role',t);END LOOP;END$$;
CREATE FUNCTION app_private.health_acs_followup_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();RETURN jsonb_build_object(
 'categories',(SELECT jsonb_agg(jsonb_build_object('code',code,'label',label) ORDER BY label) FROM app_private.acs_followup_catalog WHERE active),
 'barriers',(SELECT jsonb_agg(jsonb_build_object('code',code,'label',label) ORDER BY label) FROM app_private.acs_barrier_catalog WHERE active));END$$;
CREATE FUNCTION app_private.health_acs_followup_event(p_operation uuid,p_followup uuid,p_expected integer,p_person uuid,p_action text,p_category text,p_source text,p_barrier text,p_report text,p_guidance text,p_next_action text,p_contact uuid,p_date date,p_days integer,p_close_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;f app_private.acs_followups;e app_private.acs_followup_events;t app_private.acs_field_tasks;h uuid;due date;old date;req jsonb;
BEGIN
 s:=app_private.acs_contact_subject('PESSOA',p_person);h:=(s->>'municipality_id')::uuid;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_next_action:=nullif(btrim(p_next_action),'');p_close_reason:=nullif(btrim(p_close_reason),'');
 req:=jsonb_build_object('followup',p_followup,'expected',p_expected,'person',p_person,'action',p_action,'category',p_category,'source',p_source,'barrier',p_barrier,'report',p_report,'guidance',p_guidance,'next_action',p_next_action,'contact',p_contact,'date',p_date,'days',p_days,'close_reason',p_close_reason);
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('ABRIR','OBSERVAR','ENCERRAR') THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_followup_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 SELECT * INTO f FROM app_private.acs_followups WHERE id=e.followup_id AND municipality_id=h AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',f.id,'version',f.version,'status',f.status);END IF;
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
CREATE FUNCTION app_private.health_acs_followups(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL,p_category text DEFAULT NULL,p_search text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;s jsonb;r jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();IF p_person IS NOT NULL THEN s:=app_private.acs_contact_subject('PESSOA',p_person);END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO r FROM(
 SELECT f.id,f.pessoa_id AS person_id,ctx.s->>'label' AS name,f.category,f.status,f.version,f.opened_at,f.updated_at,
 (SELECT t.due_date FROM app_private.acs_field_tasks t WHERE t.origin_followup_id=f.id AND t.status='ABERTA' LIMIT 1) AS next_due,
 (SELECT e.barrier FROM app_private.acs_followup_events e WHERE e.followup_id=f.id AND e.action<>'ENCERRAR' ORDER BY e.version DESC LIMIT 1) AS barrier
 FROM app_private.acs_followups f CROSS JOIN LATERAL (SELECT app_private.acs_contact_try_subject('PESSOA',f.pessoa_id) AS s) ctx
 WHERE f.municipality_id=c.municipality_id AND(p_person IS NULL OR f.pessoa_id=p_person) AND ctx.s IS NOT NULL  AND (p_filter IS NULL OR f.status=p_filter) AND (p_category IS NULL OR f.category=p_category) AND (p_search IS NULL OR strpos(lower(ctx.s->>'label'),lower(p_search))>0) ORDER BY f.updated_at DESC,f.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_followup_history(p_id uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f app_private.acs_followups;s jsonb;r jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  SELECT * INTO f FROM app_private.acs_followups WHERE id=p_id;IF NOT FOUND THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',f.pessoa_id);IF f.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO r FROM(
 SELECT id,version,action,event_date,source,barrier,report,guidance,next_action,closing_reason,contact_id,created_at FROM app_private.acs_followup_events WHERE followup_id=f.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE FUNCTION public.health_acs_followup_catalog() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_followup_catalog()$$;
REVOKE ALL ON FUNCTION public.health_acs_followup_catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_followup_catalog() TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_followup_catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_followup_catalog() TO authenticated;
CREATE FUNCTION public.health_acs_followup_event(p_operation uuid,p_followup uuid,p_expected integer,p_person uuid,p_action text,p_category text,p_source text,p_barrier text,p_report text,p_guidance text,p_next_action text,p_contact uuid,p_date date,p_days integer,p_close_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_followup_event(p_operation,p_followup,p_expected,p_person,p_action,p_category,p_source,p_barrier,p_report,p_guidance,p_next_action,p_contact,p_date,p_days,p_close_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_followup_event(uuid,uuid,integer,uuid,text,text,text,text,text,text,text,uuid,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_followup_event(uuid,uuid,integer,uuid,text,text,text,text,text,text,text,uuid,date,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_followup_event(uuid,uuid,integer,uuid,text,text,text,text,text,text,text,uuid,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_followup_event(uuid,uuid,integer,uuid,text,text,text,text,text,text,text,uuid,date,integer,text) TO authenticated;
CREATE FUNCTION public.health_acs_followups(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL,p_category text DEFAULT NULL,p_search text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_followups(p_person,p_offset,p_filter,p_category,p_search)$$;
REVOKE ALL ON FUNCTION public.health_acs_followups(uuid,integer,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_followups(uuid,integer,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_followups(uuid,integer,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_followups(uuid,integer,text,text,text) TO authenticated;
CREATE FUNCTION public.health_acs_followup_history(p_id uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_followup_history(p_id,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_acs_followup_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_followup_history(uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_followup_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_followup_history(uuid,integer) TO authenticated;
COMMIT;
