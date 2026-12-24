-- Grupo 3: eventos de campo locais, agenda e retorno; NÃO emissão de FVD.
BEGIN;
CREATE TABLE app_private.acs_contact_reasons(
 code text PRIMARY KEY,label text NOT NULL,subjects text[] NOT NULL,active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1
);
INSERT INTO app_private.acs_contact_reasons(code,label,subjects) VALUES
 ('ROTINA','Visita periódica',ARRAY['DOMICILIO','FAMILIA','PESSOA']),
 ('CADASTRO','Atualização de cadastro',ARRAY['DOMICILIO','FAMILIA','PESSOA']),
 ('ACOMPANHAMENTO','Acompanhamento individual',ARRAY['PESSOA']),
 ('BUSCA_ATIVA','Busca ativa individual',ARRAY['PESSOA']),
 ('ORIENTACAO','Orientação em saúde',ARRAY['DOMICILIO','FAMILIA','PESSOA']),
 ('TERRITORIO','Reconhecimento ou ocorrência territorial',ARRAY['LOTE']);
CREATE TABLE app_private.acs_field_contacts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,municipio_id uuid NOT NULL REFERENCES public.municipios,
 microarea_id uuid NOT NULL,assignment_id uuid NOT NULL,professional_id uuid NOT NULL,team_id uuid NOT NULL,establishment_id uuid NOT NULL,
 subject_type text NOT NULL CHECK(subject_type IN('LOTE','DOMICILIO','FAMILIA','PESSOA')),subject_id uuid NOT NULL,
 lot_id uuid NOT NULL,building_id uuid,household_id uuid,family_id uuid,pessoa_id uuid,member_id uuid,
 contact_date date NOT NULL,contact_time time,
 mode text NOT NULL CHECK(mode IN('PRESENCIAL','TELEFONE','COMUNICADO')),
 outcome text NOT NULL CHECK(outcome IN('REALIZADA','AUSENTE','RECUSA','SEM_CONTATO')),
 reason_codes text[] NOT NULL,reason_revision integer NOT NULL DEFAULT 1,
 report_source text,report text,guidance text,notes text,
 version integer NOT NULL DEFAULT 1,initial_request jsonb NOT NULL,
 export_status text NOT NULL DEFAULT 'NAO_HOMOLOGADO' CHECK(export_status IN('NAO_HOMOLOGADO','SOMENTE_LOCAL')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(actor_uid,operation_id)
);
CREATE INDEX acs_contacts_subject_idx ON app_private.acs_field_contacts(municipality_id,subject_type,subject_id,contact_date DESC);
CREATE TABLE app_private.acs_contact_revisions(
 contact_id uuid NOT NULL REFERENCES app_private.acs_field_contacts,version integer NOT NULL,operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 reason text NOT NULL,content jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(contact_id,version),UNIQUE(contact_id,operation_id)
);
CREATE TABLE app_private.acs_field_tasks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),operation_id uuid NOT NULL,created_by uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,subject_type text NOT NULL CHECK(subject_type IN('LOTE','DOMICILIO','FAMILIA','PESSOA')),subject_id uuid NOT NULL,
 origin_contact_id uuid REFERENCES app_private.acs_field_contacts,plan_input jsonb,
 kind text NOT NULL CHECK(kind IN('VISITA','RETORNO')),due_date date NOT NULL,reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 status text NOT NULL DEFAULT 'ABERTA' CHECK(status IN('ABERTA','CUMPRIDA','CANCELADA')),version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(created_by,operation_id)
);
CREATE INDEX acs_field_tasks_due_idx ON app_private.acs_field_tasks(municipality_id,status,due_date);
CREATE TABLE app_private.acs_task_events(
 task_id uuid NOT NULL REFERENCES app_private.acs_field_tasks,version integer NOT NULL,operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 action text NOT NULL CHECK(action IN('CRIADA','REPROGRAMADA','CUMPRIDA','CANCELADA')),old_due date,new_due date,reason text NOT NULL,change_input jsonb,contact_id uuid REFERENCES app_private.acs_field_contacts,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(task_id,version),UNIQUE(task_id,operation_id)
);
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['acs_contact_reasons','acs_field_contacts','acs_contact_revisions','acs_field_tasks','acs_task_events'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON app_private.%I FROM PUBLIC,anon,authenticated,service_role',t);
 END LOOP;END$$;
-- Não há fallback ao endpoint antigo da FVD, que exigia pessoa mesmo
-- para visita territorial. A trilha oficial será homologada separadamente.
DO $$DECLARE r record;BEGIN
 FOR r IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='census_register_fvd' LOOP
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,anon,authenticated',r.signature);END LOOP;
 IF to_regclass('public.census_visits') IS NOT NULL THEN
  ALTER TABLE public.census_visits ENABLE ROW LEVEL SECURITY;
  CREATE POLICY acs_visits_legacy_field_block ON public.census_visits AS RESTRICTIVE FOR ALL TO authenticated USING(NOT app_private.health_acs_field_profile()) WITH CHECK(NOT app_private.health_acs_field_profile());
 END IF;
END$$;

-- Projeção atual: pessoa mantém ID; família mantém ID em mudança.
-- Consulta sujeito atual, não confia em IDs de contexto enviados pelo cliente.
CREATE FUNCTION app_private.acs_contact_subject(p_kind text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;h public.census_households;f public.census_families;m public.census_family_members;p public.pessoas;l public.municipal_lots;label text;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_subject IS NULL OR p_kind IS NULL OR p_kind NOT IN('LOTE','DOMICILIO','FAMILIA','PESSOA') OR c.map_version_id IS NULL THEN RAISE EXCEPTION 'Sujeito indisponível.' USING ERRCODE='42501';END IF;
 IF p_kind='PESSOA' THEN
 SELECT * INTO p FROM public.pessoas WHERE id=p_subject AND municipio_id=c.municipality_id AND situacao_cadastral='ativa';
 IF NOT FOUND THEN RAISE EXCEPTION 'Sujeito indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO m FROM public.census_family_members WHERE pessoa_id=p.id AND canonical_municipality_id=c.municipality_id AND valid_until IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sujeito indisponível.' USING ERRCODE='42501';END IF;
 f:=app_private.health_acs_family_context(m.family_id,false);h:=app_private.health_acs_household_context(f.household_id,false);label:=p.nome_completo;
 ELSIF p_kind='FAMILIA' THEN f:=app_private.health_acs_family_context(p_subject,false);h:=app_private.health_acs_household_context(f.household_id,false);label:=f.family_reference;
 ELSIF p_kind='DOMICILIO' THEN h:=app_private.health_acs_household_context(p_subject,false);label:=h.unit_reference;
 END IF;
 SELECT ll.* INTO l FROM public.municipal_lots ll JOIN public.health_microarea_lot_links x ON (x.municipio_id,x.municipal_lot_id)=(ll.municipio_id,ll.id)
 WHERE ll.id=CASE WHEN p_kind='LOTE' THEN p_subject ELSE h.municipal_lot_id END AND ll.municipio_id=c.municipio_id
 AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND ll.registration_status<>'INATIVO';
 IF NOT FOUND THEN RAISE EXCEPTION 'Sujeito indisponível.' USING ERRCODE='42501';END IF;
 IF p_kind='LOTE' THEN label:=coalesce(l.registry_code,'Lote sem inscrição');END IF;
 RETURN jsonb_build_object('municipality_id',c.municipality_id,'municipio_id',c.municipio_id,'microarea_id',c.microarea_id,'assignment_id',c.assignment_id,'lot_id',l.id,'building_id',h.municipal_building_id,'household_id',h.id,'family_id',f.id,'person_id',p.id,'member_id',m.id,'label',label);
END$$;
REVOKE ALL ON FUNCTION app_private.acs_contact_subject(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_contact_try_subject(p_kind text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN RETURN app_private.acs_contact_subject(p_kind,p_subject);EXCEPTION WHEN insufficient_privilege THEN RETURN NULL;END$$;
REVOKE ALL ON FUNCTION app_private.acs_contact_try_subject(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_due_date(p_municipality uuid,p_date date,p_days integer)
RETURNS date LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE today date:=app_private.health_catalog_today(p_municipality);d date;
BEGIN IF(p_date IS NULL)=(p_days IS NULL) OR (p_days IS NOT NULL AND p_days NOT BETWEEN 0 AND 365) THEN RAISE EXCEPTION 'Escolha uma data ou intervalo de 0 a 365 dias.' USING ERRCODE='22023';END IF;
 d:=coalesce(p_date,today+p_days);IF d<today OR d>today+365 THEN RAISE EXCEPTION 'Prazo inválido.' USING ERRCODE='22023';END IF;RETURN d;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_due_date(uuid,date,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_validate_contact(p_kind text,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 IF p_mode IS NULL OR p_mode NOT IN('PRESENCIAL','TELEFONE','COMUNICADO') OR p_outcome IS NULL OR p_outcome NOT IN('REALIZADA','AUSENTE','RECUSA','SEM_CONTATO')
 OR (p_mode='PRESENCIAL' AND p_outcome='SEM_CONTATO') OR(p_mode<>'PRESENCIAL' AND p_outcome='AUSENTE') THEN RAISE EXCEPTION 'Modalidade e desfecho incompatíveis.' USING ERRCODE='22023';END IF;
 IF p_reasons IS NULL OR cardinality(p_reasons) NOT BETWEEN 1 AND 6 OR cardinality(p_reasons)<>(SELECT count(DISTINCT r) FROM unnest(p_reasons) r)
 OR EXISTS(SELECT 1 FROM unnest(p_reasons) x WHERE NOT EXISTS(SELECT 1 FROM app_private.acs_contact_reasons r WHERE r.code=x AND r.active AND p_kind=ANY(r.subjects))) THEN RAISE EXCEPTION 'Motivo incompatível com o sujeito.' USING ERRCODE='22023';END IF;
 IF length(coalesce(p_report,''))>2000 OR length(coalesce(p_guidance,''))>2000 OR length(coalesce(p_notes,''))>2000 OR
 ((p_report IS NOT NULL) IS DISTINCT FROM(p_source IS NOT NULL)) OR(p_source IS NOT NULL AND p_source NOT IN('AUTORRELATO','OBSERVACAO')) THEN RAISE EXCEPTION 'Relato inválido ou sem fonte.' USING ERRCODE='22023';END IF;
 IF p_outcome<>'REALIZADA' AND (p_report IS NOT NULL OR p_guidance IS NOT NULL) THEN RAISE EXCEPTION 'Tentativa sem contato não comprova relato ou orientação.' USING ERRCODE='23514';END IF;
 IF p_outcome='RECUSA' AND length(btrim(coalesce(p_notes,'')))<3 THEN RAISE EXCEPTION 'Registre a justificativa da recusa.' USING ERRCODE='23514';END IF;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_validate_contact(text,text,text,text[],text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_new_task(p_operation uuid,p_hm uuid,p_subject_type text,p_subject uuid,p_kind text,p_date date,p_reason text,p_contact uuid DEFAULT NULL)
RETURNS app_private.acs_field_tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_field_tasks;
BEGIN
 IF p_operation IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Motivo obrigatório.' USING ERRCODE='22023';END IF;
 INSERT INTO app_private.acs_field_tasks(operation_id,created_by,municipality_id,subject_type,subject_id,kind,due_date,reason,origin_contact_id)
 VALUES(p_operation,auth.uid(),p_hm,p_subject_type,p_subject,p_kind,p_date,btrim(p_reason),p_contact) RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,new_due,reason,contact_id) VALUES(t.id,1,p_operation,auth.uid(),'CRIADA',p_date,t.reason,p_contact);
 RETURN t;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_new_task(uuid,uuid,text,uuid,text,date,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_plan_visit(p_operation uuid,p_kind text,p_subject uuid,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;t app_private.acs_field_tasks;d date;
BEGIN
 s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE created_by=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF(t.subject_type,t.subject_id,t.kind,t.reason,t.municipality_id) IS DISTINCT FROM(p_kind,p_subject,'VISITA',btrim(p_reason),(s->>'municipality_id')::uuid) OR t.plan_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);END IF;
 d:=app_private.acs_due_date((s->>'municipality_id')::uuid,p_date,p_days);
 t:=app_private.acs_new_task(p_operation,(s->>'municipality_id')::uuid,p_kind,p_subject,'VISITA',d,p_reason);
 UPDATE app_private.acs_field_tasks SET plan_input=jsonb_build_object('date',p_date,'days',p_days) WHERE id=t.id;
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;
CREATE FUNCTION app_private.health_acs_change_task(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_date date,p_days integer,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_field_tasks;e app_private.acs_task_events;s jsonb;old date;d date;
BEGIN
 IF p_operation IS NULL OR p_action IS NULL OR p_action NOT IN('REPROGRAMADA','CANCELADA') OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Alteração inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE id=p_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject(t.subject_type,t.subject_id);
 IF t.municipality_id IS DISTINCT FROM(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Tarefa indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM app_private.acs_task_events WHERE task_id=t.id AND operation_id=p_operation;
 IF FOUND THEN IF e.action<>p_action OR e.actor_uid<>auth.uid() OR e.reason<>btrim(p_reason) OR e.version<>p_expected+1 OR e.change_input IS DISTINCT FROM jsonb_build_object('date',p_date,'days',p_days) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);END IF;
 IF t.status<>'ABERTA' OR t.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Tarefa alterada.' USING ERRCODE='40001';END IF;
 old:=t.due_date;IF p_action='REPROGRAMADA' THEN d:=app_private.acs_due_date(t.municipality_id,p_date,p_days);ELSE d:=old;END IF;
 UPDATE app_private.acs_field_tasks SET due_date=d,status=CASE WHEN p_action='CANCELADA' THEN 'CANCELADA' ELSE status END,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,change_input) VALUES(t.id,t.version,p_operation,auth.uid(),p_action,old,d,btrim(p_reason),jsonb_build_object('date',p_date,'days',p_days));
 RETURN jsonb_build_object('id',t.id,'status',t.status,'due_date',t.due_date,'version',t.version);
END$$;

CREATE FUNCTION app_private.health_acs_record_contact(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;hm uuid;a public.health_professional_assignments;e app_private.acs_field_contacts;t app_private.acs_field_tasks;due date;req jsonb;old date;
BEGIN
 s:=app_private.acs_contact_subject(p_kind,p_subject);hm:=(s->>'municipality_id')::uuid;
 IF p_operation IS NULL OR (p_task IS NULL)<>(p_task_version IS NULL) THEN RAISE EXCEPTION 'Operação incompleta.' USING ERRCODE='22023';END IF;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_notes:=nullif(btrim(p_notes),'');p_return_reason:=nullif(btrim(p_return_reason),'');
 req:=jsonb_build_object('kind',p_kind,'subject',p_subject,'task',p_task,'task_version',p_task_version,'date',p_date,'time',p_time,'mode',p_mode,'outcome',p_outcome,'reasons',p_reasons,'source',p_source,'report',p_report,'guidance',p_guidance,'notes',p_notes,'return_date',p_return_date,'return_days',p_return_days,'return_reason',p_return_reason);
 SELECT * INTO e FROM app_private.acs_field_contacts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 IF e.initial_request IS DISTINCT FROM req OR e.municipality_id<>hm THEN RAISE EXCEPTION 'Operação reutilizada com dados diferentes.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);END IF;
 SELECT * INTO a FROM public.health_professional_assignments WHERE id=(s->>'assignment_id')::uuid;
 IF p_date IS NULL OR p_date>app_private.health_catalog_today(hm) OR p_date<a.valid_from OR(a.valid_until IS NOT NULL AND p_date>a.valid_until) THEN RAISE EXCEPTION 'Data fora da atribuição vigente.' USING ERRCODE='22023';END IF;
 PERFORM app_private.acs_validate_contact(p_kind,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes);
 IF p_return_date IS NOT NULL OR p_return_days IS NOT NULL THEN
 due:=app_private.acs_due_date(hm,p_return_date,p_return_days);IF length(coalesce(p_return_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe o motivo do retorno.' USING ERRCODE='22023';END IF;
 ELSIF p_return_reason IS NOT NULL THEN RAISE EXCEPTION 'Informe o prazo do retorno.' USING ERRCODE='22023';END IF;
 IF p_task IS NOT NULL THEN
 SELECT * INTO t FROM app_private.acs_field_tasks WHERE id=p_task AND municipality_id=hm AND subject_type=p_kind AND subject_id=p_subject FOR UPDATE;
 IF NOT FOUND OR t.status<>'ABERTA' OR t.version IS DISTINCT FROM p_task_version THEN RAISE EXCEPTION 'Tarefa indisponível ou alterada.' USING ERRCODE='40001';END IF;END IF;
 INSERT INTO app_private.acs_field_contacts(operation_id,actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,professional_id,team_id,establishment_id,subject_type,subject_id,lot_id,building_id,household_id,family_id,pessoa_id,member_id,contact_date,contact_time,mode,outcome,reason_codes,report_source,report,guidance,notes,initial_request,export_status)
 VALUES(p_operation,auth.uid(),hm,(s->>'municipio_id')::uuid,(s->>'microarea_id')::uuid,a.id,a.professional_id,a.team_id,a.establishment_id,p_kind,p_subject,(s->>'lot_id')::uuid,(s->>'building_id')::uuid,(s->>'household_id')::uuid,(s->>'family_id')::uuid,(s->>'person_id')::uuid,(s->>'member_id')::uuid,p_date,p_time,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes,req,CASE WHEN p_mode='PRESENCIAL' THEN 'NAO_HOMOLOGADO' ELSE 'SOMENTE_LOCAL' END) RETURNING * INTO e;
 INSERT INTO app_private.acs_contact_revisions(contact_id,version,operation_id,actor_uid,reason,content) VALUES(e.id,1,p_operation,auth.uid(),'Registro original',req);
 IF t.id IS NOT NULL AND p_outcome='REALIZADA' THEN
 UPDATE app_private.acs_field_tasks SET status='CUMPRIDA',version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,contact_id) VALUES(t.id,t.version,p_operation,auth.uid(),'CUMPRIDA',t.due_date,t.due_date,'Contato registrado',e.id);
 ELSIF t.id IS NOT NULL AND due IS NOT NULL THEN
 old:=t.due_date;UPDATE app_private.acs_field_tasks SET due_date=due,version=version+1,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_task_events(task_id,version,operation_id,actor_uid,action,old_due,new_due,reason,contact_id) VALUES(t.id,t.version,p_operation,auth.uid(),'REPROGRAMADA',old,due,p_return_reason,e.id);
 END IF;
 IF due IS NOT NULL AND(t.id IS NULL OR p_outcome='REALIZADA') THEN PERFORM app_private.acs_new_task(gen_random_uuid(),hm,p_kind,p_subject,'RETORNO',due,p_return_reason,e.id);END IF;
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);
END$$;

CREATE FUNCTION app_private.health_acs_correct_contact(p_id uuid,p_expected integer,p_operation uuid,p_reason text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e app_private.acs_field_contacts;s jsonb;r app_private.acs_contact_revisions;payload jsonb;
BEGIN
 IF p_operation IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Justificativa obrigatória.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_field_contacts WHERE id=p_id AND actor_uid=auth.uid() FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Contato indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject(e.subject_type,e.subject_id);IF e.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Contato indisponível.' USING ERRCODE='42501';END IF;
 p_report:=nullif(btrim(p_report),'');p_guidance:=nullif(btrim(p_guidance),'');p_notes:=nullif(btrim(p_notes),'');
 payload:=jsonb_build_object('reasons',p_reasons,'source',p_source,'report',p_report,'guidance',p_guidance,'notes',p_notes);
 SELECT * INTO r FROM app_private.acs_contact_revisions WHERE contact_id=e.id AND operation_id=p_operation;
 IF FOUND THEN IF r.version<>p_expected+1 OR r.reason<>btrim(p_reason) OR r.content<>payload THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);END IF;
 IF e.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Contato alterado.' USING ERRCODE='40001';END IF;
 PERFORM app_private.acs_validate_contact(e.subject_type,e.mode,e.outcome,p_reasons,p_source,p_report,p_guidance,p_notes);
 UPDATE app_private.acs_field_contacts SET reason_codes=p_reasons,report_source=p_source,report=p_report,guidance=p_guidance,notes=p_notes,version=version+1,updated_at=now() WHERE id=e.id RETURNING * INTO e;
 INSERT INTO app_private.acs_contact_revisions(contact_id,version,operation_id,actor_uid,reason,content) VALUES(e.id,e.version,p_operation,auth.uid(),btrim(p_reason),payload);
 RETURN jsonb_build_object('id',e.id,'version',e.version,'export_status',e.export_status);
END$$;

CREATE FUNCTION app_private.health_acs_contact_catalog(p_kind text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();SELECT coalesce(jsonb_agg(jsonb_build_object('code',x.code,'label',x.label) ORDER BY x.code),'[]') INTO r FROM app_private.acs_contact_reasons x WHERE x.active AND p_kind=ANY(x.subjects);RETURN r;END$$;
CREATE FUNCTION app_private.health_acs_agenda(p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due_date,x.id),'[]') INTO r FROM(
 SELECT t.id,t.kind,t.subject_type,t.subject_id,t.due_date,t.reason,t.status,t.version,sc.s->>'label' AS label,
 CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END AS urgency
 FROM app_private.acs_field_tasks t CROSS JOIN LATERAL (SELECT app_private.acs_contact_try_subject(t.subject_type,t.subject_id) AS s) sc
 WHERE t.municipality_id=c.municipality_id AND t.status='ABERTA' AND sc.s IS NOT NULL  AND (p_filter IS NULL OR p_filter=CASE WHEN t.due_date<app_private.health_catalog_today(c.municipality_id) THEN 'ATRASADO' WHEN t.due_date=app_private.health_catalog_today(c.municipality_id) THEN 'HOJE' ELSE 'PROXIMO' END) ORDER BY t.due_date,t.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_contact_history(p_kind text,p_subject uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;r jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.contact_date DESC,x.created_at DESC,x.id),'[]') INTO r FROM(
 SELECT e.id,e.contact_date,e.contact_time,e.mode,e.outcome,e.reason_codes,e.report_source,e.report,e.guidance,e.notes,e.version,e.export_status,e.created_at,e.actor_uid=auth.uid() AS can_correct
 FROM app_private.acs_field_contacts e WHERE e.municipality_id=(s->>'municipality_id')::uuid AND e.subject_type=p_kind AND e.subject_id=p_subject ORDER BY e.contact_date DESC,e.created_at DESC,e.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
CREATE FUNCTION public.health_acs_plan_visit(p_operation uuid,p_kind text,p_subject uuid,p_date date,p_days integer,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_plan_visit(p_operation,p_kind,p_subject,p_date,p_days,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_plan_visit(uuid,text,uuid,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_plan_visit(uuid,text,uuid,date,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_plan_visit(uuid,text,uuid,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_plan_visit(uuid,text,uuid,date,integer,text) TO authenticated;
CREATE FUNCTION public.health_acs_change_task(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_date date,p_days integer,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_change_task(p_id,p_expected,p_operation,p_action,p_date,p_days,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_change_task(uuid,integer,uuid,text,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_change_task(uuid,integer,uuid,text,date,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_change_task(uuid,integer,uuid,text,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_change_task(uuid,integer,uuid,text,date,integer,text) TO authenticated;
CREATE FUNCTION public.health_acs_record_contact(p_operation uuid,p_kind text,p_subject uuid,p_task uuid,p_task_version integer,p_date date,p_time time,p_mode text,p_outcome text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text,p_return_date date,p_return_days integer,p_return_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_record_contact(p_operation,p_kind,p_subject,p_task,p_task_version,p_date,p_time,p_mode,p_outcome,p_reasons,p_source,p_report,p_guidance,p_notes,p_return_date,p_return_days,p_return_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_record_contact(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_record_contact(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_record_contact(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_record_contact(uuid,text,uuid,uuid,integer,date,time,text,text,text[],text,text,text,text,date,integer,text) TO authenticated;
CREATE FUNCTION public.health_acs_correct_contact(p_id uuid,p_expected integer,p_operation uuid,p_reason text,p_reasons text[],p_source text,p_report text,p_guidance text,p_notes text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_correct_contact(p_id,p_expected,p_operation,p_reason,p_reasons,p_source,p_report,p_guidance,p_notes)$$;
REVOKE ALL ON FUNCTION public.health_acs_correct_contact(uuid,integer,uuid,text,text[],text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_correct_contact(uuid,integer,uuid,text,text[],text,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_correct_contact(uuid,integer,uuid,text,text[],text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_correct_contact(uuid,integer,uuid,text,text[],text,text,text,text) TO authenticated;
CREATE FUNCTION public.health_acs_contact_catalog(p_kind text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_contact_catalog(p_kind)$$;
REVOKE ALL ON FUNCTION public.health_acs_contact_catalog(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_contact_catalog(text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_contact_catalog(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_contact_catalog(text) TO authenticated;
CREATE FUNCTION public.health_acs_agenda(p_offset integer DEFAULT 0,p_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_agenda(p_offset,p_filter)$$;
REVOKE ALL ON FUNCTION public.health_acs_agenda(integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_agenda(integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_agenda(integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_agenda(integer,text) TO authenticated;
CREATE FUNCTION public.health_acs_contact_history(p_kind text,p_subject uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_contact_history(p_kind,p_subject,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_acs_contact_history(text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_contact_history(text,uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_contact_history(text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_contact_history(text,uuid,integer) TO authenticated;
COMMIT;
