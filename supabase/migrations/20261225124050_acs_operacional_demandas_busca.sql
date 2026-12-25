-- ACS operação: mantém revisões anteriores e autorizações de governança.
BEGIN;
ALTER TABLE app_private.health_service_revisions ALTER COLUMN team_id DROP NOT NULL, ALTER COLUMN recipient_role DROP NOT NULL,
 ADD COLUMN priority smallint NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
 ADD CONSTRAINT health_service_route_pair CHECK ((team_id IS NULL)=(recipient_role IS NULL));
ALTER TABLE app_private.health_demands DROP CONSTRAINT health_demands_status_check,
 ADD CONSTRAINT health_demands_status_check CHECK(status IN ('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO','DEVOLVIDA','REPROVADA','AGENDADA','NAO_COMPARECEU','REALIZADA'));
INSERT INTO app_private.acs_followup_catalog(code,label) VALUES
 ('PUERPERIO','Acompanhamento após o parto'),('DEFICIENCIA','Pessoa com deficiência'),('ACAMADO','Pessoa acamada'),
 ('DOMICILIADO','Pessoa com dificuldade de sair do domicílio'),('CRONICO','Acompanhamento de condição crônica relatada') ON CONFLICT(code) DO NOTHING;
INSERT INTO app_private.health_need_categories VALUES
 ('RETORNO','Retorno pendente','A pessoa conseguiu combinar ou realizar o retorno?'),
 ('MEDICAMENTO','Acesso a tratamento','A pessoa informou dificuldades de acesso ao tratamento?') ON CONFLICT(code) DO NOTHING;

-- Designação explícita, vinculada à atribuição real da Governança.
CREATE TABLE app_private.health_demand_triage_assignments (
 municipality_id uuid NOT NULL REFERENCES public.municipalities,
 assignment_id uuid NOT NULL REFERENCES public.municipal_user_assignments,
 active boolean NOT NULL DEFAULT true, changed_by uuid NOT NULL REFERENCES auth.users, changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(municipality_id,assignment_id)
);
ALTER TABLE app_private.health_demand_triage_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.health_demand_triage_assignments FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE app_private.health_demand_triage_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 assignment_id uuid NOT NULL REFERENCES public.municipal_user_assignments,old_active boolean,new_active boolean NOT NULL,
 actor_uid uuid NOT NULL REFERENCES auth.users,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_private.health_demand_triage_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.health_demand_triage_events FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_demand_triage_eligible(p_m uuid)
RETURNS TABLE(assignment_id uuid,user_uid uuid,label text,unit_name text,role_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE health_units(id) AS (
 SELECT id FROM public.municipal_org_units WHERE id='ssvs' AND is_active AND unit_type='SECRETARIA'
 UNION SELECT o.id FROM public.municipal_org_units o JOIN health_units h ON o.parent_id=h.id WHERE o.is_active
 )
 SELECT DISTINCT a.id,u.uuid,u.nome::text,o.name::text,a.role_id FROM public.municipal_user_assignments a
 JOIN public.usuarios u ON u.id=a.user_id AND u.ativo AND u.primeiro_acesso IS NOT TRUE
 JOIN public.municipal_org_units o ON o.id=a.org_unit_id JOIN health_units h ON h.id=o.id
 JOIN public.municipal_roles r ON r.id=a.role_id AND r.is_active
 JOIN public.municipal_assignment_modules am ON am.assignment_id=a.id AND am.module_id IN ('census','medical-visits')
 JOIN public.municipal_modules mo ON mo.id=am.module_id AND mo.is_ready
 JOIN public.municipalities m ON m.id=p_m AND m.active
 WHERE a.active AND a.role_id IN ('OPERATOR','UNIT_MANAGER','HEALTH_MANAGER','HEALTH_SUPERVISOR')
 AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)
 AND app_private.governance_municipio_for_actor(u.uuid)=m.tenant_municipio_id
 AND public.municipal_role_module_compatible(a.role_id,am.module_id)
$$;
CREATE FUNCTION app_private.health_demand_triage_operator(p_m uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_catalog_scope(p_m) AND app_private.governance_identity_ready()
 AND EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(p_m) e ON e.assignment_id=a.assignment_id
 WHERE a.municipality_id=p_m AND a.active AND e.user_uid=auth.uid())
$$;
CREATE FUNCTION app_private.health_demand_triage_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();r jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() OR NOT app_private.governance_explicit_module(ARRAY['census']) THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label,x.unit_name),'[]') INTO r FROM (
 SELECT e.assignment_id,e.label,e.unit_name,e.role_id,coalesce(a.active,false) AS active,true AS eligible
 FROM app_private.health_demand_triage_eligible(m) e LEFT JOIN app_private.health_demand_triage_assignments a ON a.municipality_id=m AND a.assignment_id=e.assignment_id
 UNION ALL SELECT a.assignment_id,'Atribuição indisponível'::text,'Sem vigência na Saúde'::text,''::text,a.active,false
 FROM app_private.health_demand_triage_assignments a WHERE a.municipality_id=m AND a.active AND NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_eligible(m) e WHERE e.assignment_id=a.assignment_id)
 )x;
 RETURN r;
END$$;
CREATE FUNCTION app_private.health_demand_triage_set(p_assignment uuid,p_active boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();prior boolean;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() OR NOT app_private.governance_explicit_module(ARRAY['census']) THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_active IS NULL OR (p_active AND NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_eligible(m) e WHERE e.assignment_id=p_assignment)) OR (NOT p_active AND NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a WHERE a.municipality_id=m AND a.assignment_id=p_assignment) AND NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_eligible(m) e WHERE e.assignment_id=p_assignment)) THEN RAISE EXCEPTION 'Atribuição administrativa indisponível.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('health_demand_triage:'||m::text||':'||p_assignment::text,0));
 SELECT a.active INTO prior FROM app_private.health_demand_triage_assignments a WHERE a.municipality_id=m AND a.assignment_id=p_assignment;
 IF prior IS NOT DISTINCT FROM p_active THEN RETURN app_private.health_demand_triage_list();END IF;
 INSERT INTO app_private.health_demand_triage_assignments VALUES(m,p_assignment,p_active,auth.uid(),now())
 ON CONFLICT(municipality_id,assignment_id) DO UPDATE SET active=excluded.active,changed_by=excluded.changed_by,changed_at=now();
 INSERT INTO app_private.health_demand_triage_events(municipality_id,assignment_id,old_active,new_active,actor_uid) VALUES(m,p_assignment,prior,p_active,auth.uid());
 RETURN app_private.health_demand_triage_list();
END$$;
CREATE FUNCTION public.health_demand_triage_list() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_triage_list()$$;
CREATE FUNCTION public.health_demand_triage_set(p_assignment uuid,p_active boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_triage_set(p_assignment,p_active)$$;
REVOKE ALL ON FUNCTION app_private.health_demand_triage_eligible(uuid),app_private.health_demand_triage_operator(uuid),app_private.health_demand_triage_list(),app_private.health_demand_triage_set(uuid,boolean),public.health_demand_triage_list(),public.health_demand_triage_set(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_demand_triage_list(),app_private.health_demand_triage_set(uuid,boolean),public.health_demand_triage_list(),public.health_demand_triage_set(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.health_service_operator(p_m uuid,p_service uuid,p_rev integer)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE ancestry(origin,id) AS (
  SELECT o.id,o.id FROM public.municipal_org_units o WHERE o.is_active
  UNION
  SELECT a.origin,p.id FROM ancestry a JOIN public.municipal_org_units c ON c.id=a.id
  JOIN public.municipal_org_units p ON p.id=c.parent_id AND p.is_active
 )
 SELECT app_private.health_catalog_scope(p_m) AND (
 (app_private.health_demand_triage_operator(p_m) AND EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id WHERE c.municipality_id=p_m AND c.id=p_service AND r.revision=p_rev AND r.team_id IS NULL AND r.recipient_role IS NULL)) OR EXISTS(
 SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id
 JOIN public.health_professional_assignments a ON a.municipality_id=c.municipality_id AND a.team_id=r.team_id AND a.role_id=r.recipient_role
 JOIN public.health_teams t ON t.id=a.team_id AND t.municipality_id=a.municipality_id
 JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=t.municipality_id
 JOIN public.municipal_roles mr ON mr.id=a.role_id
 WHERE c.municipality_id=p_m AND c.id=p_service AND r.revision=p_rev AND a.active AND t.active AND es.active AND mr.is_active
 AND a.establishment_id=t.establishment_id AND a.valid_from<=app_private.health_catalog_today(p_m)
 AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(p_m))
 AND app_private.health_professional_self(p_m,a.professional_id)
 AND (NOT app_private.governance_is_managed_identity() OR EXISTS(
   SELECT 1 FROM public.municipal_user_assignments ma
   JOIN public.municipal_assignment_modules mm ON mm.assignment_id=ma.id AND mm.module_id IN ('census','medical-visits')
   JOIN public.municipal_roles roles ON roles.id=ma.role_id AND roles.is_active
   JOIN public.municipal_org_units ou ON ou.id=ma.org_unit_id AND ou.is_active
   WHERE ma.user_id=app_private.current_user_id() AND ma.role_id=a.role_id AND ma.active
   AND current_date BETWEEN ma.valid_from AND coalesce(ma.valid_until,current_date)
   AND public.municipal_role_module_compatible(ma.role_id,mm.module_id)
   AND EXISTS(SELECT 1 FROM ancestry ax WHERE ax.origin=coalesce(t.org_unit_id,es.org_unit_id,'ssvs') AND ax.id=ma.org_unit_id)
  ))))
$$;

-- A superfície de navegação usa a mesma autorização que a fila, sem dados nominais.
CREATE FUNCTION app_private.health_demand_inbox_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT coalesce(app_private.health_demand_triage_operator(public.health_current_municipality_id()),false)
 OR EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id
 WHERE c.municipality_id=public.health_current_municipality_id()
 AND r.team_id IS NOT NULL AND r.recipient_role IN('NURSE','PHYSICIAN','HEALTH_PROFESSIONAL','HEALTH_SUPERVISOR','HEALTH_MANAGER')
 AND app_private.health_service_operator(c.municipality_id,c.id,r.revision))
$$;
CREATE FUNCTION public.health_demand_inbox_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_inbox_allowed()$$;
REVOKE ALL ON FUNCTION app_private.health_demand_inbox_allowed(),public.health_demand_inbox_allowed() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_demand_inbox_allowed(),public.health_demand_inbox_allowed() TO authenticated;
CREATE FUNCTION app_private.health_service_clinical_operator(p_m uuid,p_service uuid,p_rev integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_service_operator(p_m,p_service,p_rev) AND EXISTS(SELECT 1 FROM app_private.health_service_revisions r WHERE r.service_id=p_service AND r.revision=p_rev AND r.team_id IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION app_private.health_service_clinical_operator(uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

-- A retaguarda de necessidades exige a mesma autoridade clínica aplicada
-- às linhas e às mutações. Não é concedida pela triagem administrativa.
CREATE FUNCTION app_private.health_sector_needs_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM app_private.health_service_catalog c
 JOIN app_private.health_service_revisions r ON r.service_id=c.id
 WHERE c.municipality_id=public.health_current_municipality_id()
 AND app_private.health_service_clinical_operator(c.municipality_id,c.id,r.revision))
$$;
CREATE FUNCTION public.health_sector_needs_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_sector_needs_allowed()$$;
REVOKE ALL ON FUNCTION app_private.health_sector_needs_allowed(),public.health_sector_needs_allowed() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_sector_needs_allowed(),public.health_sector_needs_allowed() TO authenticated;

CREATE OR REPLACE FUNCTION app_private.health_service_save_v2(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,p_priority integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR length(coalesce(btrim(p_label),'')) NOT BETWEEN 3 AND 120
 OR length(coalesce(btrim(p_description),'')) NOT BETWEEN 3 AND 1000 OR p_active IS NULL OR p_priority IS NULL OR p_priority NOT BETWEEN 0 AND 3
 OR ((p_team IS NULL)<>(p_role IS NULL)) OR (p_team IS NOT NULL AND (p_role NOT IN('NURSE','PHYSICIAN','HEALTH_PROFESSIONAL','HEALTH_SUPERVISOR','HEALTH_MANAGER') OR NOT EXISTS(SELECT 1 FROM public.municipal_roles WHERE id=p_role AND is_active)
 OR NOT EXISTS(SELECT 1 FROM public.health_teams t JOIN public.health_establishments e ON e.id=t.establishment_id WHERE t.id=p_team AND t.municipality_id=m AND t.active AND e.active)))
 THEN RAISE EXCEPTION 'Catálogo ou destino inválido.' USING ERRCODE='22023';END IF;
 IF p_active AND p_team IS NULL AND NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)
 THEN RAISE EXCEPTION 'Designe alguém para a triagem administrativa antes de publicar serviço sem setor.' USING ERRCODE='22023';END IF;
 IF p_id IS NULL THEN
 IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Revisão inválida.' USING ERRCODE='22023';END IF;
 INSERT INTO app_private.health_service_catalog(municipality_id,code) VALUES(m,p_code) RETURNING * INTO c;
 ELSE
 SELECT * INTO c FROM app_private.health_service_catalog WHERE id=p_id AND municipality_id=m FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE='42501';END IF;
 IF c.revision IS DISTINCT FROM p_expected OR c.code IS DISTINCT FROM p_code THEN RAISE EXCEPTION 'Revisão alterada ou código imutável.' USING ERRCODE='40001';END IF;
 UPDATE app_private.health_service_catalog SET revision=revision+1 WHERE id=c.id RETURNING * INTO c;
 END IF;
 INSERT INTO app_private.health_service_revisions(service_id,revision,label,description,team_id,recipient_role,active,actor_uid,priority) VALUES(c.id,c.revision,btrim(p_label),btrim(p_description),p_team,p_role,p_active,auth.uid(),p_priority);
 RETURN jsonb_build_object('id',c.id,'revision',c.revision);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_service_save(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE pr integer;
BEGIN
 SELECT r.priority INTO pr FROM app_private.health_service_revisions r JOIN app_private.health_service_catalog c ON c.id=r.service_id WHERE c.id=p_id AND c.municipality_id=public.health_current_municipality_id() AND r.revision=p_expected;
 RETURN app_private.health_service_save_v2(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active,coalesce(pr,0));
END$$;
CREATE FUNCTION public.health_service_save_v2(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,p_priority integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_service_save_v2(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active,p_priority)$$;
REVOKE ALL ON FUNCTION public.health_service_save_v2(uuid,integer,text,text,text,uuid,text,boolean,integer),app_private.health_service_save_v2(uuid,integer,text,text,text,uuid,text,boolean,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_service_save_v2(uuid,integer,text,text,text,uuid,text,boolean,integer),app_private.health_service_save_v2(uuid,integer,text,text,text,uuid,text,boolean,integer) TO authenticated;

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
 SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active,r.priority,(r.team_id IS NOT NULL) AS has_destination FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
 LEFT JOIN public.health_teams t ON t.id=r.team_id LEFT JOIN public.health_establishments e ON e.id=t.establishment_id
 WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND ((r.team_id IS NULL AND EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)) OR (t.active AND e.active)))))x;
 RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_open_need(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_category text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;e app_private.health_need_events;n app_private.health_needs;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar');
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'category',p_category,'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO n FROM app_private.health_needs WHERE id=e.need_id AND municipality_id=m AND pessoa_id=p_person;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ABRIR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision LEFT JOIN public.health_teams t ON t.id=r.team_id LEFT JOIN public.health_establishments est ON est.id=t.establishment_id WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND (r.team_id IS NOT NULL AND t.active AND est.active)) THEN RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE='40001';END IF;
 RETURN app_private.health_new_need(m,p_person,p_service,p_revision,p_category,'ACS',p_operation::text,auth.uid(),null,null,p_reason,app_private.acs_due_date(m,null,p_days),p_operation,req);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_create_demand(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject('PESSOA',p_person);m uuid:=(s->>'municipality_id')::uuid;d app_private.health_demands;e app_private.health_demand_events;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.demanda.criar');
 p_reason:=btrim(p_reason);
 IF p_operation IS NULL OR length(coalesce(p_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe a necessidade de atendimento.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'reason',p_reason,'contact',p_contact,'followup',p_followup);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO d FROM app_private.health_demands WHERE id=e.demand_id AND municipality_id=m AND creator_uid=auth.uid();
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ENVIAR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision LEFT JOIN public.health_teams t ON t.id=r.team_id LEFT JOIN public.health_establishments es ON es.id=t.establishment_id
 WHERE c.id=p_service AND c.municipality_id=m AND c.revision=p_revision AND r.active AND ((r.team_id IS NULL AND EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)) OR (t.active AND es.active)))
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

CREATE OR REPLACE FUNCTION app_private.health_demand_transition(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_appointment timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;next_status text;req jsonb;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 p_reason:=nullif(btrim(p_reason),'');req:=jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'appointment',p_appointment,'reason',p_reason);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 -- A caixa sem departamento é de triagem, não de realização de atendimento.
 IF p_action NOT IN ('RECEBER','DEVOLVER','REPROVAR') AND EXISTS(SELECT 1 FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision AND r.team_id IS NULL)
 THEN RAISE EXCEPTION 'Encaminhe para um setor responsável antes de registrar o atendimento.' USING ERRCODE='22023';END IF;
 next_status:=CASE
 WHEN d.status='ENVIADA' AND p_action='RECEBER' THEN 'RECEBIDA'
 WHEN d.status IN('ENVIADA','RECEBIDA') AND p_action='ACEITAR' THEN 'ACEITA_AGUARDANDO'
 WHEN d.status IN('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO') AND p_action='DEVOLVER' THEN 'DEVOLVIDA'
 WHEN d.status IN('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO') AND p_action='REPROVAR' THEN 'REPROVADA'
 WHEN d.status='ACEITA_AGUARDANDO' AND p_action='AGENDAR' THEN 'AGENDADA'
 WHEN d.status IN('AGENDADA','NAO_COMPARECEU') AND p_action='REAGENDAR' THEN 'AGENDADA'
 WHEN d.status='AGENDADA' AND p_action='FALTA' THEN 'NAO_COMPARECEU'
 WHEN d.status='AGENDADA' AND p_action='REALIZAR' THEN 'REALIZADA' END;
 IF p_operation IS NULL OR next_status IS NULL OR length(coalesce(p_reason,''))>500
 OR(p_action IN('REPROVAR','DEVOLVER') AND length(coalesce(p_reason,''))<3)
 OR(p_action NOT IN('REPROVAR','DEVOLVER') AND p_reason IS NOT NULL)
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

CREATE FUNCTION app_private.health_acs_resend_demand(p_id uuid,p_expected integer,p_operation uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;s jsonb;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.demanda.criar');
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id AND creator_uid=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 s:=app_private.acs_contact_subject('PESSOA',d.pessoa_id);
 IF d.municipality_id<>(s->>'municipality_id')::uuid THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 p_reason:=btrim(p_reason);req:=jsonb_build_object('id',p_id,'expected',p_expected,'reason',p_reason);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 IF e.demand_id<>p_id OR e.action<>'REENVIAR' OR e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF p_operation IS NULL OR length(coalesce(p_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe a necessidade corrigida.' USING ERRCODE='22023';END IF;
 IF d.version IS DISTINCT FROM p_expected OR d.status<>'DEVOLVIDA' THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 UPDATE app_private.health_demands SET reason=p_reason,status='ENVIADA',version=version+1,updated_at=now() WHERE id=p_id RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,'REENVIAR',d.status,req);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE FUNCTION public.health_acs_resend_demand(p_id uuid,p_expected integer,p_operation uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_resend_demand(p_id,p_expected,p_operation,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_resend_demand(uuid,integer,uuid,text),app_private.health_acs_resend_demand(uuid,integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_resend_demand(uuid,integer,uuid,text),app_private.health_acs_resend_demand(uuid,integer,uuid,text) TO authenticated;

-- A triagem pode encaminhar apenas para uma nova revisão publicada do
-- mesmo serviço; preserva no evento a origem e destino (sem prontuário).
CREATE FUNCTION app_private.health_demand_route(p_id uuid,p_expected integer,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;new_rev integer;old_rev integer;req jsonb;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_demand_triage_operator(d.municipality_id) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 req:=jsonb_build_object('id',p_id,'expected',p_expected);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 IF e.demand_id<>p_id OR e.action<>'ENCAMINHAR' OR (e.request_data-'route_from'-'route_to') IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF p_operation IS NULL OR d.version IS DISTINCT FROM p_expected OR d.status NOT IN ('ENVIADA','RECEBIDA') OR NOT EXISTS(SELECT 1 FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision AND r.team_id IS NULL)
 THEN RAISE EXCEPTION 'Solicitação não está disponível para encaminhamento.' USING ERRCODE='40001';END IF;
 SELECT c.revision INTO new_rev FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision
 JOIN public.health_teams t ON t.id=r.team_id AND t.municipality_id=d.municipality_id JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=d.municipality_id
 JOIN public.municipal_roles mr ON mr.id=r.recipient_role
 WHERE c.id=d.service_id AND c.municipality_id=d.municipality_id AND r.active AND t.active AND es.active AND mr.is_active;
 IF new_rev IS NULL THEN RAISE EXCEPTION 'Publique a configuração do setor responsável no catálogo para encaminhar esta solicitação.' USING ERRCODE='22023';END IF;
 old_rev:=d.service_revision;
 UPDATE app_private.health_demands SET service_revision=new_rev,status='ENVIADA',version=version+1,updated_at=now() WHERE id=p_id RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data,reason)
 VALUES(d.id,d.version,auth.uid(),p_operation,'ENCAMINHAR',d.status,req||jsonb_build_object('route_from',old_rev,'route_to',new_rev),'Encaminhada ao setor responsável.') RETURNING * INTO e;
 INSERT INTO app_private.health_demand_notifications(event_id,recipient_uid,municipality_id) VALUES(e.id,d.creator_uid,d.municipality_id);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE FUNCTION public.health_demand_route(p_id uuid,p_expected integer,p_operation uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_route(p_id,p_expected,p_operation)$$;
REVOKE ALL ON FUNCTION public.health_demand_route(uuid,integer,uuid),app_private.health_demand_route(uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_route(uuid,integer,uuid),app_private.health_demand_route(uuid,integer,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar'); END IF; IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,(r.team_id IS NULL) AS awaiting_route,(SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
 CASE WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
 CASE WHEN p_inbox IS TRUE AND r.team_id IS NOT NULL THEN d.reason ELSE NULL END AS reason,
 EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
 FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision JOIN public.pessoas p ON p.id=d.pessoa_id
 WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
  AND (p_filter IS NULL OR (p_filter='FINALIZADAS' AND d.status IN ('REALIZADA','REPROVADA')) OR (p_filter='ATIVAS' AND d.status NOT IN ('REALIZADA','REPROVADA')) OR d.status=p_filter OR (p_filter='REAGENDADAS' AND d.status='AGENDADA' AND EXISTS(SELECT 1 FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.version=d.version AND e.action='REAGENDAR'))) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_search_list(p_person uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_person IS NOT NULL THEN PERFORM app_private.acs_contact_subject('PESSOA',p_person);END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.open_first DESC,x.overdue DESC,x.priority DESC,x.due_date,x.attempt_count DESC,x.created_at DESC,x.task_id),'[]') INTO result FROM(
 SELECT n.id AS need_id,n.pessoa_id AS person_id,ctx.s->>'label' AS person_name,n.category,cat.label,cat.question,n.origin,n.reason,n.status AS need_status,n.service_id,sr.label AS service,t.id AS task_id,t.status AS task_status,t.version,t.due_date,t.closed_reason,t.created_at,sr.priority,(SELECT count(*)::int FROM app_private.acs_search_attempts a JOIN app_private.acs_search_tasks at ON at.id=a.task_id WHERE at.need_id=n.id AND a.mode IS NOT NULL) AS attempt_count,(t.due_date<app_private.health_catalog_today(c.municipality_id)) AS overdue,(t.status='ABERTA') AS open_first
 FROM app_private.health_needs n JOIN app_private.acs_search_tasks t ON t.need_id=n.id
 JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 CROSS JOIN LATERAL(SELECT app_private.acs_contact_try_subject('PESSOA',n.pessoa_id) s)ctx
 WHERE n.municipality_id=c.municipality_id AND ctx.s IS NOT NULL AND(p_person IS NULL OR n.pessoa_id=p_person)
  AND (p_filter IS NULL OR t.status=p_filter) ORDER BY(t.status='ABERTA') DESC,overdue DESC,sr.priority DESC,t.due_date,attempt_count DESC,t.created_at DESC,t.id LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_sector_needs(p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF; IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY CASE WHEN x.status IN ('PENDENTE','VERIFICACAO') THEN 0 ELSE 1 END,x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT n.id,n.status,n.version,p.nome_completo AS person_name,cat.label,n.reason,n.origin,n.updated_at,sr.label AS service,
 EXISTS(SELECT 1 FROM app_private.acs_search_tasks t WHERE t.need_id=n.id AND t.status='ABERTA') AS open_task,
 (SELECT e.reason FROM app_private.health_need_events e WHERE e.need_id=n.id AND e.action='VERIFICAR' ORDER BY e.version DESC LIMIT 1) AS verification,
 (SELECT t.closed_reason FROM app_private.acs_search_tasks t WHERE t.need_id=n.id ORDER BY t.updated_at DESC LIMIT 1) AS last_task_result
 FROM app_private.health_needs n JOIN public.pessoas p ON p.id=n.pessoa_id JOIN app_private.health_need_categories cat ON cat.code=n.category JOIN app_private.health_service_revisions sr ON sr.service_id=n.service_id AND sr.revision=n.service_revision
 WHERE n.municipality_id=m AND app_private.health_service_clinical_operator(m,n.service_id,n.service_revision) ORDER BY CASE WHEN n.status IN ('PENDENTE','VERIFICACAO') THEN 0 ELSE 1 END,n.updated_at DESC,n.id LIMIT 101 OFFSET p_offset)x;RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_need_decision(p_need uuid,p_expected integer,p_operation uuid,p_action text,p_reference text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;t app_private.acs_search_tasks;e app_private.health_need_events;req jsonb;due date;status_next text;
BEGIN
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_clinical_operator(n.municipality_id,n.service_id,n.service_revision) THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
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

CREATE OR REPLACE FUNCTION app_private.health_sector_need_history(p_need uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n app_private.health_needs;result jsonb;
BEGIN IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO n FROM app_private.health_needs WHERE id=p_need;
 IF NOT FOUND OR NOT app_private.health_service_clinical_operator(n.municipality_id,n.service_id,n.service_revision) THEN RAISE EXCEPTION 'Necessidade indisponível.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.version DESC),'[]') INTO result FROM(
 SELECT version,action,source_reference,reason,created_at FROM app_private.health_need_events WHERE need_id=n.id ORDER BY version DESC LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_professional_open_need(p_operation uuid,p_demand uuid,p_category text,p_reason text,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;n app_private.health_needs;e app_private.health_need_events;req jsonb;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_demand;
 IF NOT FOUND OR NOT app_private.health_service_clinical_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Demanda indisponível.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação inválida.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('demand',p_demand,'category',p_category,'reason',btrim(p_reason),'days',p_days);
 SELECT * INTO e FROM app_private.health_need_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO n FROM app_private.health_needs WHERE id=e.need_id AND municipality_id=d.municipality_id AND pessoa_id=d.pessoa_id;
 IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ABRIR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 RETURN app_private.health_new_need(d.municipality_id,d.pessoa_id,d.service_id,d.service_revision,p_category,'PROFISSIONAL',p_demand::text,auth.uid(),null,null,p_reason,app_private.acs_due_date(d.municipality_id,null,p_days),p_operation,req);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_search_attempt(p_task uuid,p_expected integer,p_operation uuid,p_mode text,p_action text,p_reason text,p_date date,p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t app_private.acs_search_tasks;n app_private.health_needs;e app_private.acs_search_attempts;s jsonb;due date;req jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.busca.registrar');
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
 IF p_operation IS NULL OR p_mode IS NULL OR p_mode NOT IN('PRESENCIAL','TELEFONE','COMUNICADO','OUTRO') OR p_action IS NULL OR p_action NOT IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO','RECUSA','DIVERGENCIA','ORIENTADO') OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe modalidade, resultado e relato.' USING ERRCODE='22023';END IF;
 IF p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO') THEN due:=app_private.acs_due_date(n.municipality_id,p_date,p_days);
 ELSIF p_date IS NOT NULL OR p_days IS NOT NULL THEN RAISE EXCEPTION 'Prazo só para retorno.' USING ERRCODE='22023';END IF;
 UPDATE app_private.acs_search_tasks SET version=version+1,due_date=coalesce(due,due_date),status=CASE WHEN p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO') THEN status ELSE 'ENCERRADA' END,closed_reason=CASE WHEN p_action IN('RETORNAR','AUSENTE','ENDERECO_NAO_LOCALIZADO','ADIAMENTO') THEN null ELSE p_action END,updated_at=now() WHERE id=t.id RETURNING * INTO t;
 INSERT INTO app_private.acs_search_attempts(task_id,version,actor_uid,assignment_id,operation_id,mode,action,reason,next_due,request_data) VALUES(t.id,t.version,auth.uid(),(s->>'assignment_id')::uuid,p_operation,p_mode,p_action,btrim(p_reason),due,req);
 IF p_action='DIVERGENCIA' THEN
 UPDATE app_private.health_needs SET status='VERIFICACAO',version=version+1,updated_at=now() WHERE id=n.id RETURNING * INTO n;
 INSERT INTO app_private.health_need_events(need_id,version,action,actor_uid,reason,request_data) VALUES(n.id,n.version,'VERIFICAR',auth.uid(),btrim(p_reason),req);
 END IF;
 RETURN jsonb_build_object('id',t.id,'version',t.version,'status',t.status,'need_status',n.status);
END$$;

COMMIT;
