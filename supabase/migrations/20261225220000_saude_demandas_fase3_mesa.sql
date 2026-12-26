-- Fase 3 (F3.1–F3.4): mesa de trabalho do setor — fila filtrável com totais
-- reais, responsável designado (assumir/atribuir com histórico), conclusão
-- administrativa própria, guarda de responsável nas transições e leitura
-- sincronizada pela mesma fonte. Incremental: preserva Fase 1/2.
BEGIN;

-- F3.1/F3.4 — responsável designado (vínculo profissional da equipe/papel).
ALTER TABLE app_private.health_demands
 ADD COLUMN IF NOT EXISTS assignee_professional_id uuid REFERENCES public.health_professional_assignments(id);
CREATE INDEX IF NOT EXISTS health_demands_assignee_idx
 ON app_private.health_demands(municipality_id, assignee_professional_id, status)
 WHERE assignee_professional_id IS NOT NULL;

-- F3.2 — encerramento administrativo próprio (sem agenda clínica).
ALTER TABLE app_private.health_demands DROP CONSTRAINT health_demands_status_check,
 ADD CONSTRAINT health_demands_status_check CHECK(status IN ('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO','DEVOLVIDA','REPROVADA','AGENDADA','NAO_COMPARECEU','REALIZADA','CONCLUIDA'));

-- Elegibilidade de atribuição: vínculo vigente da equipe/papel do serviço,
-- espelhando health_service_operator sem o escopo de sessão do chamador.
CREATE OR REPLACE FUNCTION app_private.health_assignment_eligible(p_m uuid,p_service uuid,p_rev integer,p_assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT 1 FROM app_private.health_service_catalog c
  JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=p_rev
  JOIN public.health_professional_assignments a ON a.id=p_assignment
   AND a.municipality_id=c.municipality_id AND a.team_id=r.team_id AND a.role_id=r.recipient_role
  JOIN public.health_teams t ON t.id=a.team_id AND t.municipality_id=a.municipality_id AND t.active
  JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=t.municipality_id AND es.active
  JOIN public.municipal_roles mr ON mr.id=a.role_id AND mr.is_active
  JOIN public.health_professionals pr ON pr.id=a.professional_id AND pr.municipality_id=c.municipality_id AND pr.active IS TRUE
  WHERE c.municipality_id=p_m AND c.id=p_service AND r.team_id IS NOT NULL
   AND a.active AND a.valid_from<=app_private.health_catalog_today(p_m)
   AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(p_m)))
$$;
REVOKE ALL ON FUNCTION app_private.health_assignment_eligible(uuid,uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_assignment_eligible(uuid,uuid,integer,uuid) TO authenticated;

-- O chamador é o próprio profissional daquele vínculo?
CREATE OR REPLACE FUNCTION app_private.health_is_assignment_self(p_assignment uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.health_professional_assignments a
  WHERE a.id=p_assignment AND app_private.health_professional_self(a.municipality_id,a.professional_id))
$$;
REVOKE ALL ON FUNCTION app_private.health_is_assignment_self(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_is_assignment_self(uuid) TO authenticated;

-- F3.1 — operadores elegíveis para atribuir (somente quem já opera o serviço
-- ou a triagem correspondente pode consultar; sem dados de cidadãos).
CREATE OR REPLACE FUNCTION app_private.health_demand_operators(p_service uuid,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.health_service_operator(m,p_service,p_revision) THEN
  RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.label),'[]') INTO result FROM(
  SELECT a.id AS assignment_id, pr.full_name AS label, a.role_id
  FROM app_private.health_service_catalog c
  JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=p_revision
  JOIN public.health_professional_assignments a ON a.municipality_id=c.municipality_id AND a.team_id=r.team_id AND a.role_id=r.recipient_role
  JOIN public.health_professionals pr ON pr.id=a.professional_id AND pr.municipality_id=c.municipality_id AND pr.active IS TRUE
  JOIN public.health_teams t ON t.id=a.team_id AND t.active
  JOIN public.health_establishments es ON es.id=t.establishment_id AND es.municipality_id=t.municipality_id AND es.active
  JOIN public.municipal_roles mr ON mr.id=a.role_id AND mr.is_active
  WHERE c.municipality_id=m AND c.id=p_service AND r.team_id IS NOT NULL AND a.active
   AND a.valid_from<=app_private.health_catalog_today(m)
   AND (a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(m)))x;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_operators(p_service uuid,p_revision integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_operators(p_service,p_revision)$$;
REVOKE ALL ON FUNCTION public.health_demand_operators(uuid,integer),app_private.health_demand_operators(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_operators(uuid,integer),app_private.health_demand_operators(uuid,integer) TO authenticated;

-- F3.1/F3.4 — assumir/atribuir com histórico. Somente operador do serviço
-- (ou triagem para serviço sem equipe) atribui; assumir = atribuir a si.
-- Evento ASSUMIR/ATRIBUIR preserva o ID; notifica o criador. A leitura da
-- caixa permanece da equipe; a transição passa a exigir o responsável
-- quando houver um designado (ver health_demand_transition).
CREATE OR REPLACE FUNCTION app_private.health_demand_assign(p_id uuid,p_expected integer,p_operation uuid,p_assignee uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;req jsonb;act text;prev uuid;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 IF d.status IN ('REALIZADA','REPROVADA','CONCLUIDA') THEN RAISE EXCEPTION 'Solicitação encerrada não pode ser atribuída.' USING ERRCODE='22023';END IF;
 IF p_assignee IS NULL THEN
  IF NOT app_private.health_demand_triage_operator(d.municipality_id) THEN RAISE EXCEPTION 'Atribuição indisponível.' USING ERRCODE='42501';END IF;
 ELSE
  IF NOT app_private.health_assignment_eligible(d.municipality_id,d.service_id,d.service_revision,p_assignee) THEN RAISE EXCEPTION 'Profissional não elegível para este serviço.' USING ERRCODE='22023';END IF;
 END IF;
 req:=jsonb_build_object('id',p_id,'expected',p_expected,'assignee',p_assignee);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  IF e.demand_id<>p_id OR e.action NOT IN ('ASSUMIR','ATRIBUIR') OR (e.request_data-'from_assignee') IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
  RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);END IF;
 IF p_operation IS NULL OR d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 act:=CASE WHEN p_assignee IS NOT NULL AND app_private.health_is_assignment_self(p_assignee) AND d.assignee_professional_id IS DISTINCT FROM p_assignee THEN 'ASSUMIR' ELSE 'ATRIBUIR' END;
 prev:=d.assignee_professional_id;
 UPDATE app_private.health_demands SET assignee_professional_id=p_assignee,version=version+1,updated_at=now() WHERE id=p_id RETURNING * INTO d;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,act,d.status,req||jsonb_build_object('from_assignee',prev)) RETURNING * INTO e;
 INSERT INTO app_private.health_demand_notifications(event_id,recipient_uid,municipality_id) VALUES(e.id,d.creator_uid,d.municipality_id);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version);
END$$;
CREATE OR REPLACE FUNCTION public.health_demand_assign(p_id uuid,p_expected integer,p_operation uuid,p_assignee uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demand_assign(p_id,p_expected,p_operation,p_assignee)$$;
REVOKE ALL ON FUNCTION public.health_demand_assign(uuid,integer,uuid,uuid),app_private.health_demand_assign(uuid,integer,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demand_assign(uuid,integer,uuid,uuid),app_private.health_demand_assign(uuid,integer,uuid,uuid) TO authenticated;

-- F3.2/F3.4 — transição com guarda de responsável e CONCLUIR administrativo.
-- Substitui a versão da Fase 1/aceite automático preservando idempotência,
-- controle de versão e validações existentes.
CREATE OR REPLACE FUNCTION app_private.health_demand_transition(p_id uuid,p_expected integer,p_operation uuid,p_action text,p_appointment timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;e app_private.health_demand_events;next_status text;req jsonb;mode text;nature text;
BEGIN
 SELECT * INTO d FROM app_private.health_demands WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR NOT app_private.health_service_operator(d.municipality_id,d.service_id,d.service_revision) THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 -- Responsável designado conduz a partir daqui; a equipe mantém a leitura.
 IF d.assignee_professional_id IS NOT NULL AND NOT app_private.health_is_assignment_self(d.assignee_professional_id) THEN
  RAISE EXCEPTION 'Solicitação atribuída a outro profissional.' USING ERRCODE='42501';END IF;
 p_reason:=nullif(btrim(p_reason),'');req:=jsonb_build_object('id',p_id,'expected',p_expected,'action',p_action,'appointment',p_appointment,'reason',p_reason);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF e.request_data IS DISTINCT FROM req THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;RETURN jsonb_build_object('id',d.id,'status',e.status,'version',e.version);END IF;
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Solicitação alterada.' USING ERRCODE='40001';END IF;
 SELECT r.acceptance_mode,r.nature INTO mode,nature FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision;
 -- A caixa sem departamento é de triagem, não de realização de atendimento.
 IF p_action NOT IN ('RECEBER','DEVOLVER','REPROVAR','CONCLUIR') AND EXISTS(SELECT 1 FROM app_private.health_service_revisions r WHERE r.service_id=d.service_id AND r.revision=d.service_revision AND r.team_id IS NULL)
 THEN RAISE EXCEPTION 'Encaminhe para um setor responsável antes de registrar o atendimento.' USING ERRCODE='22023';END IF;
 next_status:=CASE
 WHEN d.status='ENVIADA' AND p_action='RECEBER' THEN CASE WHEN mode='AUTOMATICO' THEN 'ACEITA_AGUARDANDO' ELSE 'RECEBIDA' END
 WHEN d.status='RECEBIDA' AND p_action='ACEITAR' AND mode='AVALIACAO' THEN 'ACEITA_AGUARDANDO'
 WHEN d.status IN('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO') AND p_action='DEVOLVER' THEN 'DEVOLVIDA'
 WHEN d.status IN('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO') AND p_action='REPROVAR' THEN 'REPROVADA'
 WHEN d.status='ACEITA_AGUARDANDO' AND p_action='AGENDAR' THEN 'AGENDADA'
 WHEN d.status IN('AGENDADA','NAO_COMPARECEU') AND p_action='REAGENDAR' THEN 'AGENDADA'
 WHEN d.status='AGENDADA' AND p_action='FALTA' THEN 'NAO_COMPARECEU'
 WHEN d.status='AGENDADA' AND p_action='REALIZAR' THEN 'REALIZADA'
 WHEN d.status IN('ENVIADA','RECEBIDA','ACEITA_AGUARDANDO') AND p_action='CONCLUIR' AND nature='ADMINISTRATIVA' THEN 'CONCLUIDA' END;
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

-- F3.1 — fila de trabalho: mesma autorização da caixa, filtros server-side,
-- totais reais (sem LIMIT) e contagens por situação/atraso/sem responsável.
CREATE OR REPLACE FUNCTION app_private.health_demands_worklist(p_offset integer DEFAULT 0,p_query text DEFAULT NULL,p_service uuid DEFAULT NULL,p_team uuid DEFAULT NULL,p_priority integer DEFAULT NULL,p_assignee uuid DEFAULT NULL,p_overdue boolean DEFAULT NULL,p_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;q text;
BEGIN
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF NOT app_private.health_demand_inbox_allowed() THEN RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501'; END IF;
 q:=nullif(btrim(p_query),'');
 WITH base AS (
  SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,r.acceptance_mode,r.nature,
   r.team_id,r.recipient_role,d.service_id,d.service_revision,
   t.name AS team_name, es.name AS unit_name,
   (r.team_id IS NULL) AS awaiting_route,
   (SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
   p.nome_completo AS person_name, d.reason,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days) AS sla_overdue,
   EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread,
   d.assignee_professional_id,
   ap.id AS assignee_assignment_id, pr.full_name AS assignee_name
  FROM app_private.health_demands d
  JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  LEFT JOIN public.pessoas p ON p.id=d.pessoa_id
  LEFT JOIN public.health_teams t ON t.id=r.team_id
  LEFT JOIN public.health_establishments es ON es.id=t.establishment_id
  LEFT JOIN public.health_professional_assignments ap ON ap.id=d.assignee_professional_id
  LEFT JOIN public.health_professionals pr ON pr.id=ap.professional_id
  WHERE d.municipality_id=m AND app_private.health_service_operator(m,d.service_id,d.service_revision)
   AND (p_service IS NULL OR d.service_id=p_service)
   AND (p_team IS NULL OR r.team_id=p_team)
   AND (p_priority IS NULL OR r.priority=p_priority)
   AND (p_assignee IS NULL OR d.assignee_professional_id=p_assignee)
   AND (p_status IS NULL OR d.status=p_status)
   AND (q IS NULL OR r.label ILIKE '%'||q||'%' OR coalesce(p.nome_completo,'') ILIKE '%'||q||'%' OR coalesce(d.reason,'') ILIKE '%'||q||'%')
 ), filtered AS (
  SELECT * FROM base WHERE (p_overdue IS NULL OR sla_overdue=p_overdue)
 ), agg AS (
  SELECT (SELECT count(*)::integer FROM filtered) AS total,
   coalesce((SELECT jsonb_object_agg(s,st) FROM (SELECT status s,count(*)::integer st FROM filtered GROUP BY status)sc),'{}'::jsonb) AS by_status,
   (SELECT count(*)::integer FROM filtered WHERE sla_overdue) AS overdue,
   (SELECT count(*)::integer FROM filtered WHERE assignee_professional_id IS NULL AND status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA')) AS unassigned
 )
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id) FROM(SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT 101 OFFSET p_offset)x),'[]'::jsonb),'total',(SELECT total FROM agg),'counts',jsonb_build_object('total',(SELECT total FROM agg),'by_status',(SELECT by_status FROM agg),'overdue',(SELECT overdue FROM agg),'unassigned',(SELECT unassigned FROM agg))) INTO result;
 RETURN result;
END$$;
CREATE OR REPLACE FUNCTION public.health_demands_worklist(p_offset integer DEFAULT 0,p_query text DEFAULT NULL,p_service uuid DEFAULT NULL,p_team uuid DEFAULT NULL,p_priority integer DEFAULT NULL,p_assignee uuid DEFAULT NULL,p_overdue boolean DEFAULT NULL,p_status text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_demands_worklist(p_offset,p_query,p_service,p_team,p_priority,p_assignee,p_overdue,p_status)$$;
REVOKE ALL ON FUNCTION public.health_demands_worklist(integer,text,uuid,uuid,integer,uuid,boolean,text),app_private.health_demands_worklist(integer,text,uuid,uuid,integer,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_demands_worklist(integer,text,uuid,uuid,integer,uuid,boolean,text),app_private.health_demands_worklist(integer,text,uuid,uuid,integer,uuid,boolean,text) TO authenticated;

-- Compatibilidade: listagem do criador/caixa ganha responsável e CONCLUIDA
-- como finalizada; demais contratos preservados.
CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE AND NOT app_private.governance_acs_has_any('acs.demanda.consultar') THEN
  IF NOT EXISTS(SELECT 1 FROM app_private.health_demands d0 WHERE d0.creator_uid=auth.uid() AND d0.municipality_id=m)
  THEN RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
  SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,r.acceptance_mode,r.nature,
   (r.team_id IS NULL) AS awaiting_route,(SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
   CASE WHEN d.pessoa_id IS NULL THEN NULL WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
   CASE WHEN p_inbox IS TRUE AND r.team_id IS NOT NULL THEN d.reason ELSE NULL END AS reason,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days) AS sla_overdue,
   EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread,
   d.assignee_professional_id AS assignee_assignment_id
  FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  LEFT JOIN public.pessoas p ON p.id=d.pessoa_id
  WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
   AND (p_filter IS NULL OR (p_filter='FINALIZADAS' AND d.status IN ('REALIZADA','REPROVADA','CONCLUIDA')) OR (p_filter='ATIVAS' AND d.status NOT IN ('REALIZADA','REPROVADA','CONCLUIDA')) OR d.status=p_filter OR (p_filter='REAGENDADAS' AND d.status='AGENDADA' AND EXISTS(SELECT 1 FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.version=d.version AND e.action='REAGENDAR'))) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;

COMMIT;
