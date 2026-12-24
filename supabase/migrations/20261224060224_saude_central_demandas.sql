-- Central interna da Saúde: versões de catálogo, encaminhamentos e devolutivas.
BEGIN;
CREATE TABLE app_private.health_service_catalog(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 code text NOT NULL CHECK(code~'^[A-Z][A-Z0-9_]{1,49}$'),revision integer NOT NULL DEFAULT 1,UNIQUE(municipality_id,code)
);
CREATE TABLE app_private.health_service_revisions(
 service_id uuid NOT NULL REFERENCES app_private.health_service_catalog,revision integer NOT NULL,
 label text NOT NULL,description text NOT NULL,team_id uuid NOT NULL REFERENCES public.health_teams,
 recipient_role text NOT NULL REFERENCES public.municipal_roles,active boolean NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(service_id,revision)
);
CREATE TABLE app_private.health_demands(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 pessoa_id uuid NOT NULL REFERENCES public.pessoas,service_id uuid NOT NULL,service_revision integer NOT NULL,
 FOREIGN KEY(service_id,service_revision) REFERENCES app_private.health_service_revisions,
 creator_uid uuid NOT NULL REFERENCES auth.users,creator_assignment_id uuid NOT NULL,
 contact_id uuid REFERENCES app_private.acs_field_contacts,followup_id uuid REFERENCES app_private.acs_followups,
 reason text NOT NULL,status text NOT NULL DEFAULT 'ENVIADA' CHECK(status IN('ENVIADA','ACEITA_AGUARDANDO','REPROVADA','AGENDADA','NAO_COMPARECEU','REALIZADA')),
 appointment timestamptz,version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX health_demands_creator_idx ON app_private.health_demands(municipality_id,creator_uid,updated_at DESC);
CREATE INDEX health_demands_recipient_idx ON app_private.health_demands(municipality_id,service_id,service_revision,status);
CREATE TABLE app_private.health_demand_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),demand_id uuid NOT NULL REFERENCES app_private.health_demands,version integer NOT NULL,
 actor_uid uuid NOT NULL REFERENCES auth.users,operation_id uuid NOT NULL,action text NOT NULL,
 status text NOT NULL,appointment timestamptz,reason text,request_data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(actor_uid,operation_id),UNIQUE(demand_id,version)
);
CREATE TABLE app_private.health_demand_notifications(
 event_id uuid PRIMARY KEY REFERENCES app_private.health_demand_events,recipient_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz
);
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['health_service_catalog','health_service_revisions','health_demands','health_demand_events','health_demand_notifications'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON app_private.%I FROM PUBLIC,anon,authenticated,service_role',t);END LOOP;END$$;
CREATE FUNCTION app_private.health_service_operator(p_m uuid,p_service uuid,p_rev integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_catalog_scope(p_m) AND EXISTS(
 SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id
 JOIN public.health_professional_assignments a ON a.municipality_id=c.municipality_id AND a.team_id=r.team_id AND a.role_id=r.recipient_role
 JOIN public.health_teams t ON t.id=a.team_id AND t.municipality_id=a.municipality_id
 JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=t.municipality_id
 JOIN public.municipal_roles mr ON mr.id=a.role_id
 WHERE c.municipality_id=p_m AND c.id=p_service AND r.revision=p_rev AND a.active AND t.active AND es.active AND mr.is_active
 AND a.establishment_id=t.establishment_id AND a.valid_from<=app_private.health_catalog_today(p_m)
 AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(p_m))
 AND app_private.health_professional_self(p_m,a.professional_id))
$$;
REVOKE ALL ON FUNCTION app_private.health_service_operator(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_service_save(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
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
CREATE FUNCTION app_private.health_services(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;c record;
BEGIN
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN
 IF NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 ELSE SELECT * INTO c FROM app_private.health_acs_field_context();END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN p_manage IS TRUE THEN to_jsonb(x) ELSE to_jsonb(x)-'team_id'-'recipient_role' END ORDER BY x.label),'[]') INTO result FROM(
 SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
 JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments e ON e.id=t.establishment_id
 WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND t.active AND e.active)))x;
 RETURN result;
END$$;
CREATE FUNCTION app_private.health_acs_create_demand(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;d app_private.health_demands;e app_private.health_demand_events;req jsonb;
BEGIN
 p_reason:=btrim(p_reason);
 IF p_operation IS NULL OR length(coalesce(p_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe a necessidade de atendimento.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'reason',p_reason,'contact',p_contact,'followup',p_followup);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO d FROM app_private.health_demands WHERE id=e.demand_id AND municipality_id=m AND creator_uid=auth.uid();
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ENVIAR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision JOIN public.health_teams t ON t.id=r.team_id JOIN public.health_establishments es ON es.id=t.establishment_id
 WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND t.active AND es.active)
 THEN RAISE EXCEPTION 'Serviço alterado ou indisponível.' USING ERRCODE='40001';END IF;
 IF p_contact IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_field_contacts v WHERE v.id=p_contact AND v.municipality_id=m AND v.actor_uid=auth.uid() AND v.outcome='REALIZADA'
 AND(v.pessoa_id=p_person OR(v.subject_type='FAMILIA' AND v.family_id=(s->>'family_id')::uuid) OR(v.subject_type='DOMICILIO' AND v.household_id=(s->>'household_id')::uuid))) THEN RAISE EXCEPTION 'Contato não pertence à pessoa.' USING ERRCODE='42501';END IF;
 IF p_followup IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_followups f WHERE f.id=p_followup AND f.municipality_id=m AND f.pessoa_id=p_person) THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
 INSERT INTO app_private.health_demands(municipality_id,pessoa_id,service_id,service_revision,creator_uid,creator_assignment_id,reason,contact_id,followup_id)
 VALUES(m,p_person,p_service,p_revision,auth.uid(),(s->>'assignment_id')::uuid,p_reason,p_contact,p_followup) RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,'ENVIAR',d.status,req);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE FUNCTION app_private.health_demand_transition(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_appointment timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;next_status text;req jsonb;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 p_reason:=nullif(btrim(p_reason),'');req:=jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'appointment',p_appointment,'reason',p_reason);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 next_status:=CASE
 WHEN d.status='ENVIADA' AND p_action='ACEITAR' THEN 'ACEITA_AGUARDANDO'
 WHEN d.status IN('ENVIADA','ACEITA_AGUARDANDO') AND p_action='REPROVAR' THEN 'REPROVADA'
 WHEN d.status='ACEITA_AGUARDANDO' AND p_action='AGENDAR' THEN 'AGENDADA'
 WHEN d.status IN('AGENDADA','NAO_COMPARECEU') AND p_action='REAGENDAR' THEN 'AGENDADA'
 WHEN d.status='AGENDADA' AND p_action='FALTA' THEN 'NAO_COMPARECEU'
 WHEN d.status='AGENDADA' AND p_action='REALIZAR' THEN 'REALIZADA' END;
 IF p_operation IS NULL OR next_status IS NULL OR length(coalesce(p_reason,''))>500
 OR(p_action='REPROVAR' AND length(coalesce(p_reason,''))<3)
 OR(p_action<>'REPROVAR' AND p_reason IS NOT NULL)
 OR(p_action IN('AGENDAR','REAGENDAR') AND(p_appointment IS NULL OR p_appointment<now()))
 OR(p_action NOT IN('AGENDAR','REAGENDAR') AND p_appointment IS NOT NULL)
 OR(p_action IN('FALTA','REALIZAR') AND(d.appointment IS NULL OR d.appointment>now()))
 THEN RAISE EXCEPTION 'Transição ou dados inválidos.' USING ERRCODE='22023';END IF;
 UPDATE app_private.health_demands SET status=next_status,version=version+1,updated_at=now(),appointment=coalesce(p_appointment,appointment) WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,appointment,reason,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,p_action,d.status,d.appointment,p_reason,req) RETURNING * INTO e;
 INSERT INTO app_private.health_demand_notifications(event_id,recipient_uid,municipality_id) VALUES(e.id,d.creator_uid,d.municipality_id);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,
 CASE WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
 CASE WHEN p_inbox IS TRUE THEN d.reason ELSE NULL END AS reason,
 EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
 FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision JOIN public.pessoas p ON p.id=d.pessoa_id
 WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
  AND (p_filter IS NULL OR (d.status IN ('REALIZADA','REPROVADA'))=(p_filter='FINALIZADAS')) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;
CREATE FUNCTION app_private.health_demand_history(p_id uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id;
 IF NOT FOUND OR NOT app_private.health_catalog_scope(d.municipality_id) OR(d.creator_uid<>auth.uid() AND NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision)) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(
 SELECT e.version,e.action,e.status,e.appointment,e.reason,e.created_at FROM app_private.health_demand_events e WHERE demand_id=d.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;
 UPDATE app_private.health_demand_notifications n SET read_at=now() FROM app_private.health_demand_events e WHERE e.id=n.event_id AND e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL;
 RETURN result;
END$$;
CREATE FUNCTION public.health_service_save(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_service_save(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active)$$;
REVOKE ALL ON FUNCTION public.health_service_save(uuid,integer,text,text,text,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_service_save(uuid,integer,text,text,text,uuid,text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_service_save(uuid,integer,text,text,text,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_service_save(uuid,integer,text,text,text,uuid,text,boolean) TO authenticated;
CREATE FUNCTION public.health_services(p_manage boolean DEFAULT false) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_services(p_manage)$$;
REVOKE ALL ON FUNCTION public.health_services(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_services(boolean) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_services(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_services(boolean) TO authenticated;
CREATE FUNCTION public.health_acs_create_demand(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_create_demand(p_operation,p_person,p_service,p_revision,p_reason,p_contact,p_followup)$$;
REVOKE ALL ON FUNCTION public.health_acs_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) TO authenticated;
CREATE FUNCTION public.health_demand_transition(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_appointment timestamptz,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_transition(p_id,p_expected,p_operation,p_action,p_appointment,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_demand_transition(uuid,integer,uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_transition(uuid,integer,uuid,text,timestamptz,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_demand_transition(uuid,integer,uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_demand_transition(uuid,integer,uuid,text,timestamptz,text) TO authenticated;
CREATE FUNCTION public.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demands_list(p_inbox,p_offset,p_filter)$$;
REVOKE ALL ON FUNCTION public.health_demands_list(boolean,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demands_list(boolean,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_demands_list(boolean,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_demands_list(boolean,integer,text) TO authenticated;
CREATE FUNCTION public.health_demand_history(p_id uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_history(p_id,p_offset)$$;
REVOKE ALL ON FUNCTION public.health_demand_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_history(uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_demand_history(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_demand_history(uuid,integer) TO authenticated;
COMMIT;
