-- A03: política por revisão de serviço; histórico anterior permanece.
BEGIN;
ALTER TABLE app_private.health_service_revisions ADD COLUMN acceptance_mode text NOT NULL DEFAULT 'AVALIACAO'
 CHECK(acceptance_mode IN ('AVALIACAO','AUTOMATICO') AND (team_id IS NOT NULL OR acceptance_mode='AVALIACAO'));

CREATE OR REPLACE FUNCTION app_private.health_service_save_v3(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,p_priority integer,p_acceptance text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR length(coalesce(btrim(p_label),'')) NOT BETWEEN 3 AND 120
 OR length(coalesce(btrim(p_description),'')) NOT BETWEEN 3 AND 1000 OR p_acceptance IS NULL OR p_acceptance NOT IN ('AVALIACAO','AUTOMATICO') OR (p_team IS NULL AND p_acceptance<>'AVALIACAO') OR p_active IS NULL OR p_priority IS NULL OR p_priority NOT BETWEEN 0 AND 3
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
 INSERT INTO app_private.health_service_revisions(service_id,revision,label,description,team_id,recipient_role,active,actor_uid,priority,acceptance_mode) VALUES(c.id,c.revision,btrim(p_label),btrim(p_description),p_team,p_role,p_active,auth.uid(),p_priority,p_acceptance);
 RETURN jsonb_build_object('id',c.id,'revision',c.revision);
END$$;

CREATE OR REPLACE FUNCTION app_private.health_service_save_v2(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,p_priority integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE mode text;
BEGIN
 SELECT r.acceptance_mode INTO mode FROM app_private.health_service_revisions r JOIN app_private.health_service_catalog c ON c.id=r.service_id WHERE c.id=p_id AND c.municipality_id=public.health_current_municipality_id() AND r.revision=p_expected;
 RETURN app_private.health_service_save_v3(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active,p_priority,CASE WHEN p_team IS NULL THEN 'AVALIACAO' ELSE coalesce(mode,'AVALIACAO') END);
END$$;
CREATE FUNCTION public.health_service_save_v3(p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,p_priority integer,p_acceptance text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_service_save_v3(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active,p_priority,p_acceptance)$$;
REVOKE ALL ON FUNCTION app_private.health_service_save_v3(uuid,integer,text,text,text,uuid,text,boolean,integer,text),public.health_service_save_v3(uuid,integer,text,text,text,uuid,text,boolean,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_service_save_v3(uuid,integer,text,text,text,uuid,text,boolean,integer,text),public.health_service_save_v3(uuid,integer,text,text,text,uuid,text,boolean,integer,text) TO authenticated;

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
 SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active,r.priority,r.acceptance_mode,(r.team_id IS NOT NULL) AS has_destination FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
 LEFT JOIN public.health_teams t ON t.id=r.team_id LEFT JOIN public.health_establishments e ON e.id=t.establishment_id
 WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND ((r.team_id IS NULL AND EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)) OR (t.active AND e.active)))))x;
 RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar'); END IF; IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
 SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,r.acceptance_mode,(r.team_id IS NULL) AS awaiting_route,(SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
 CASE WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
 CASE WHEN p_inbox IS TRUE AND r.team_id IS NOT NULL THEN d.reason ELSE NULL END AS reason,
 EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
 FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision JOIN public.pessoas p ON p.id=d.pessoa_id
 WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
  AND (p_filter IS NULL OR (p_filter='FINALIZADAS' AND d.status IN ('REALIZADA','REPROVADA')) OR (p_filter='ATIVAS' AND d.status NOT IN ('REALIZADA','REPROVADA')) OR d.status=p_filter OR (p_filter='REAGENDADAS' AND d.status='AGENDADA' AND EXISTS(SELECT 1 FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.version=d.version AND e.action='REAGENDAR'))) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;

CREATE OR REPLACE FUNCTION app_private.health_demand_transition(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_appointment timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;next_status text;req jsonb;mode text;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 p_reason:=nullif(btrim(p_reason),'');req:=jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'appointment',p_appointment,'reason',p_reason);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',d.id,'status',e.status,'version',e.version);END IF;
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 -- A caixa sem departamento é de triagem, não de realização de atendimento.
 IF p_action NOT IN ('RECEBER','DEVOLVER','REPROVAR') AND EXISTS(SELECT 1 FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision AND r.team_id IS NULL)
 THEN RAISE EXCEPTION 'Encaminhe para um setor responsável antes de registrar o atendimento.' USING ERRCODE='22023';END IF;
 SELECT r.acceptance_mode INTO mode FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision;
 next_status:=CASE
 WHEN d.status='ENVIADA' AND p_action='RECEBER' THEN CASE WHEN mode='AUTOMATICO' THEN 'ACEITA_AGUARDANDO' ELSE 'RECEBIDA' END
 WHEN d.status='RECEBIDA' AND p_action='ACEITAR' AND mode='AVALIACAO' THEN 'ACEITA_AGUARDANDO'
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

COMMIT;
