-- Fase 2 (F2.1–F2.4): regras versionadas do catálogo, criação administrativa
-- sem cidadão por perfis habilitados e roteamento com pendência sinalizada.
-- Incremental e compatível: preserva v3, demandas e revisões da Fase 1.
BEGIN;

-- F2.1/F2.2 — colunas de regra em cada revisão do serviço (versionadas).
ALTER TABLE app_private.health_service_revisions
 ADD COLUMN IF NOT EXISTS nature text NOT NULL DEFAULT 'ASSISTENCIAL',
 ADD COLUMN IF NOT EXISTS audience text,
 ADD COLUMN IF NOT EXISTS instructions text,
 ADD COLUMN IF NOT EXISTS requirements text,
 ADD COLUMN IF NOT EXISTS reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN IF NOT EXISTS required_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD COLUMN IF NOT EXISTS origin_codes jsonb NOT NULL DEFAULT '["ACS"]'::jsonb,
 ADD COLUMN IF NOT EXISTS confidential boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS sla_business_days integer,
 ADD COLUMN IF NOT EXISTS establishment_id uuid REFERENCES public.health_establishments(id);

DO $$BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='health_service_revisions_nature_check') THEN
  ALTER TABLE app_private.health_service_revisions ADD CONSTRAINT health_service_revisions_nature_check
   CHECK(nature IN ('ASSISTENCIAL','ADMINISTRATIVA'));
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='health_service_revisions_sla_check') THEN
  ALTER TABLE app_private.health_service_revisions ADD CONSTRAINT health_service_revisions_sla_check
   CHECK(sla_business_days IS NULL OR sla_business_days BETWEEN 1 AND 365);
 END IF;
END$$;

-- Backfill determinístico: nature/origin_codes já nascem por DEFAULT nas
-- colunas novas; aqui só normalizamos linhas antigas com origem vazia/nula.
UPDATE app_private.health_service_revisions SET nature='ASSISTENCIAL', origin_codes='["ACS"]'::jsonb
 WHERE origin_codes IS NULL OR origin_codes='null'::jsonb OR origin_codes='[]'::jsonb;

-- NOTA: a coerência unidade×equipe (establishment_id pertence à equipe) é
-- validada na função de salvamento v4 — PostgreSQL não permite subconsulta
-- em CHECK constraint.

-- F2.3/F2.4 — demanda administrativa pode não ter cidadão; criador pode não ser ACS.
ALTER TABLE app_private.health_demands ALTER COLUMN pessoa_id DROP NOT NULL;
ALTER TABLE app_private.health_demands ALTER COLUMN creator_assignment_id DROP NOT NULL;

-- Criador administrativo habilitado: tarefa ACS de demanda OU operador de
-- serviço/triagem vigente, sem exigir o módulo ACS inteiro. Assistencial com
-- pessoa continua exigindo a jornada ACS (acs_contact_subject) na criação.
CREATE OR REPLACE FUNCTION app_private.health_demand_creator_allowed(p_m uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_catalog_scope(p_m) AND (
  app_private.governance_acs_has_any('acs.demanda.criar')
  OR app_private.health_demand_triage_operator(p_m)
  OR EXISTS(
   SELECT 1 FROM app_private.health_service_catalog c
   JOIN app_private.health_service_revisions r ON r.service_id=c.id AND r.revision=c.revision
   WHERE c.municipality_id=p_m AND r.active
     AND app_private.health_service_operator(p_m,c.id,r.revision))
 ) $$;
REVOKE ALL ON FUNCTION app_private.health_demand_creator_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- F2.1/F2.2/F2.4 — salvamento v4: v3 + regras. Contradições são recusadas no
-- servidor (não inventar prazo: sla_business_days é opcional e configurável).
CREATE OR REPLACE FUNCTION app_private.health_service_save_v4(
 p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,
 p_priority integer,p_acceptance text,p_nature text,p_audience text,p_instructions text,p_requirements text,
 p_reasons jsonb,p_required_fields jsonb,p_origins jsonb,p_confidential boolean,p_sla integer,p_establishment uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c app_private.health_service_catalog;
 v_reasons jsonb:=coalesce(p_reasons,'[]'::jsonb); v_required jsonb:=coalesce(p_required_fields,'[]'::jsonb);
 v_origins jsonb:=coalesce(p_origins,'[]'::jsonb); v_item jsonb;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 IF p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR length(coalesce(btrim(p_label),'')) NOT BETWEEN 3 AND 120
 OR length(coalesce(btrim(p_description),'')) NOT BETWEEN 3 AND 1000 OR p_acceptance IS NULL OR p_acceptance NOT IN ('AVALIACAO','AUTOMATICO')
 OR (p_team IS NULL AND p_acceptance<>'AVALIACAO') OR p_active IS NULL OR p_priority IS NULL OR p_priority NOT BETWEEN 0 AND 3
 OR coalesce(p_nature,'ASSISTENCIAL') NOT IN ('ASSISTENCIAL','ADMINISTRATIVA')
 OR length(coalesce(p_audience,''))>300 OR length(coalesce(p_instructions,''))>2000 OR length(coalesce(p_requirements,''))>2000
 OR (p_sla IS NOT NULL AND p_sla NOT BETWEEN 1 AND 365) OR p_confidential IS NULL
 OR ((p_team IS NULL)<>(p_role IS NULL))
 OR (p_team IS NOT NULL AND (p_role NOT IN('NURSE','PHYSICIAN','HEALTH_PROFESSIONAL','HEALTH_SUPERVISOR','HEALTH_MANAGER')
   OR NOT EXISTS(SELECT 1 FROM public.municipal_roles WHERE id=p_role AND is_active)
   OR NOT EXISTS(SELECT 1 FROM public.health_teams t JOIN public.health_establishments e ON e.id=t.establishment_id WHERE t.id=p_team AND t.municipality_id=m AND t.active AND e.active)
   OR (p_establishment IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_teams t WHERE t.id=p_team AND t.establishment_id=p_establishment))))
 THEN RAISE EXCEPTION 'Catálogo ou destino inválido.' USING ERRCODE='22023';END IF;
 -- Contradições de regra (F2.2): recusar combinação incoerente em vez de publicar.
 IF jsonb_typeof(v_reasons)<>'array' OR jsonb_typeof(v_required)<>'array' OR jsonb_typeof(v_origins)<>'array'
 OR jsonb_array_length(v_origins)=0 THEN RAISE EXCEPTION 'Regras do serviço inválidas.' USING ERRCODE='22023';END IF;
 FOR v_item IN SELECT value FROM jsonb_array_elements(v_origins) LOOP
  IF jsonb_typeof(v_item)<>'string' OR (v_item#>>'{}') NOT IN ('ACS','PROFISSIONAL','RECEPCAO','TRIAGEM') THEN RAISE EXCEPTION 'Origem autorizada inválida.' USING ERRCODE='22023';END IF;
 END LOOP;
 FOR v_item IN SELECT value FROM jsonb_array_elements(v_reasons) LOOP
  IF jsonb_typeof(v_item)<>'object' OR length(coalesce(btrim(v_item->>'label'),'')) NOT BETWEEN 3 AND 120 THEN RAISE EXCEPTION 'Motivo configurado inválido.' USING ERRCODE='22023';END IF;
 END LOOP;
 -- Campos obrigatórios da regra: objetos {field,label}; field deve ser um dos
 -- campos que a jornada efetivamente coleta (evita regra que ninguém cumpre).
 FOR v_item IN SELECT value FROM jsonb_array_elements(v_required) LOOP
  IF jsonb_typeof(v_item)<>'object'
   OR coalesce(v_item->>'field','') NOT IN ('reason','contact','followup')
   OR length(coalesce(btrim(v_item->>'label'),'')) NOT BETWEEN 3 AND 120
  THEN RAISE EXCEPTION 'Campo obrigatório configurado inválido.' USING ERRCODE='22023';END IF;
 END LOOP;
 -- Contradição: campo obrigatório de contato/acompanhamento não combina com
 -- serviço administrativo (que não recebe visita/acompanhamento).
 IF coalesce(p_nature,'ASSISTENCIAL')='ADMINISTRATIVA'
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(v_required) req WHERE req->>'field' IN ('contact','followup'))
 THEN RAISE EXCEPTION 'Serviço administrativo não pode exigir contato ou acompanhamento.' USING ERRCODE='22023';END IF;
 IF coalesce(p_nature,'ASSISTENCIAL')='ADMINISTRATIVA' AND NOT (v_origins?'PROFISSIONAL' OR v_origins?'RECEPCAO' OR v_origins?'TRIAGEM')
 THEN RAISE EXCEPTION 'Serviço administrativo precisa de origem interna autorizada.' USING ERRCODE='22023';END IF;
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
 INSERT INTO app_private.health_service_revisions(service_id,revision,label,description,team_id,recipient_role,active,actor_uid,priority,acceptance_mode,nature,audience,instructions,requirements,reasons,required_fields,origin_codes,confidential,sla_business_days,establishment_id)
 VALUES(c.id,c.revision,btrim(p_label),btrim(p_description),p_team,p_role,p_active,auth.uid(),p_priority,p_acceptance,coalesce(p_nature,'ASSISTENCIAL'),nullif(btrim(coalesce(p_audience,'')),'') ,nullif(btrim(coalesce(p_instructions,'')),'') ,nullif(btrim(coalesce(p_requirements,'')),'') ,v_reasons,v_required,v_origins,p_confidential,p_sla,p_establishment);
 RETURN jsonb_build_object('id',c.id,'revision',c.revision);
END$$;
REVOKE ALL ON FUNCTION app_private.health_service_save_v4(uuid,integer,text,text,text,uuid,text,boolean,integer,text,text,text,text,text,jsonb,jsonb,jsonb,boolean,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Leitura do catálogo: manage vê tudo; solicitante vê só o necessário
-- (sem equipe/papel) + regras públicas da revisão (natureza/motivos/prazo).
CREATE OR REPLACE FUNCTION app_private.health_services(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;c record;
BEGIN
 IF p_manage IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.criar','acs.busca.registrar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN
  IF NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 ELSE
  -- Solicitante assistencial (ACS) usa o contexto de campo; solicitante
  -- interno habilitado (F2.4) lê o catálogo sem o módulo ACS inteiro.
  IF app_private.governance_acs_has_any('acs.demanda.criar','acs.busca.registrar') THEN
   SELECT * INTO c FROM app_private.health_acs_field_context();
  ELSIF NOT app_private.health_demand_creator_allowed(m) THEN
   RAISE EXCEPTION 'Jornada ou retaguarda não autorizada.' USING ERRCODE='42501';
  END IF;
 END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN p_manage IS TRUE THEN to_jsonb(x) ELSE to_jsonb(x)-'team_id'-'recipient_role'-'establishment_id' END ORDER BY x.label),'[]') INTO result FROM(
  SELECT c0.id,c0.code,c0.revision,r.label,r.description,r.team_id,r.recipient_role,r.active,r.priority,r.acceptance_mode,
   (r.team_id IS NOT NULL) AS has_destination,r.nature,r.audience,r.instructions,r.requirements,r.reasons,r.required_fields,
   r.origin_codes,r.confidential,r.sla_business_days,r.establishment_id,
   CASE WHEN r.team_id IS NULL THEN EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)
        ELSE EXISTS(SELECT 1 FROM public.health_teams t JOIN public.health_establishments e ON e.id=t.establishment_id WHERE t.id=r.team_id AND t.active AND e.active) END AS destination_ready
  FROM app_private.health_service_catalog c0 JOIN app_private.health_service_revisions r ON r.service_id=c0.id AND r.revision=c0.revision
  LEFT JOIN public.health_teams t ON t.id=r.team_id LEFT JOIN public.health_establishments e ON e.id=t.establishment_id
  WHERE c0.municipality_id=m AND(p_manage IS TRUE OR(r.active AND ((r.team_id IS NULL AND EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)) OR (t.active AND e.active)))))x;
 RETURN result;
END$$;

-- F2.4 — criação administrativa sem cidadão (e assistencial continua ACS).
CREATE OR REPLACE FUNCTION app_private.health_create_demand(
 p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r app_private.health_service_revisions; m uuid; d app_private.health_demands; e app_private.health_demand_events; req jsonb; s jsonb;
BEGIN
 SELECT * INTO r FROM app_private.health_service_revisions rev JOIN app_private.health_service_catalog c ON c.id=rev.service_id
  WHERE rev.service_id=p_service AND rev.revision=p_revision;
 IF NOT FOUND THEN RAISE EXCEPTION 'Serviço alterado ou indisponível.' USING ERRCODE='40001';END IF;
 SELECT municipality_id INTO m FROM app_private.health_service_catalog WHERE id=p_service;
 p_reason:=btrim(p_reason);
 IF p_operation IS NULL OR length(coalesce(p_reason,'')) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Informe a necessidade.' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('person',p_person,'service',p_service,'revision',p_revision,'reason',p_reason,'contact',p_contact,'followup',p_followup,'nature',r.nature);
 SELECT * INTO e FROM app_private.health_demand_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  SELECT * INTO d FROM app_private.health_demands WHERE id=e.demand_id AND municipality_id=m AND creator_uid=auth.uid();
  IF NOT FOUND OR e.request_data IS DISTINCT FROM req OR e.action<>'ENVIAR' THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
  RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version,'awaiting_route',EXISTS(SELECT 1 FROM app_private.health_service_revisions rr WHERE rr.service_id=d.service_id AND rr.revision=d.service_revision AND rr.team_id IS NULL));
 END IF;
 IF NOT r.active THEN RAISE EXCEPTION 'Serviço alterado ou indisponível.' USING ERRCODE='40001';END IF;
 -- F2.4: revalida a revisão vigente no envio. Se o catálogo publicou versão
 -- nova durante o preenchimento, a criação é recusada (nada é gravado) e a
 -- jornada volta à escolha do serviço.
 IF EXISTS(SELECT 1 FROM app_private.health_service_catalog cc WHERE cc.id=p_service AND cc.revision<>p_revision)
 THEN RAISE EXCEPTION 'Serviço alterado durante o preenchimento. Escolha novamente na etapa de atendimento.' USING ERRCODE='40001';END IF;
 IF r.team_id IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM app_private.health_demand_triage_assignments a JOIN app_private.health_demand_triage_eligible(m) elig ON elig.assignment_id=a.assignment_id WHERE a.municipality_id=m AND a.active)
  THEN RAISE EXCEPTION 'Triagem administrativa sem responsável habilitado. A solicitação não foi criada; configure a triagem no catálogo.' USING ERRCODE='22023';END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.health_teams t JOIN public.health_establishments es ON es.id=t.establishment_id WHERE t.id=r.team_id AND t.active AND es.active)
  THEN RAISE EXCEPTION 'Serviço alterado ou indisponível.' USING ERRCODE='40001';END IF;
 END IF;
 IF r.nature='ADMINISTRATIVA' THEN
  IF p_person IS NOT NULL THEN RAISE EXCEPTION 'Serviço administrativo não recebe cidadão. Crie sem pessoa.' USING ERRCODE='22023';END IF;
  IF p_contact IS NOT NULL OR p_followup IS NOT NULL THEN RAISE EXCEPTION 'Serviço administrativo não aceita visita ou acompanhamento.' USING ERRCODE='22023';END IF;
  IF NOT app_private.health_demand_creator_allowed(m) THEN RAISE EXCEPTION 'Perfil não habilitado para solicitação administrativa.' USING ERRCODE='42501';END IF;
  INSERT INTO app_private.health_demands(municipality_id,pessoa_id,service_id,service_revision,creator_uid,creator_assignment_id,reason)
  VALUES(m,NULL,p_service,p_revision,auth.uid(),NULL,p_reason) RETURNING * INTO d;
 ELSE
  IF p_person IS NULL THEN RAISE EXCEPTION 'Atendimento assistencial exige a pessoa autorizada.' USING ERRCODE='22023';END IF;
  PERFORM app_private.governance_acs_require('acs.demanda.criar');
  s:=app_private.acs_contact_subject('PESSOA',p_person);
  IF (s->>'municipality_id')::uuid IS DISTINCT FROM m THEN RAISE EXCEPTION 'Sujeito indisponível.' USING ERRCODE='42501';END IF;
  IF p_contact IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_field_contacts v WHERE v.id=p_contact AND v.municipality_id=m AND v.actor_uid=auth.uid() AND v.outcome='REALIZADA'
   AND(v.pessoa_id=p_person OR(v.subject_type='FAMILIA' AND v.family_id=(s->>'family_id')::uuid) OR(v.subject_type='DOMICILIO' AND v.household_id=(s->>'household_id')::uuid))) THEN RAISE EXCEPTION 'Contato não pertence à pessoa.' USING ERRCODE='42501';END IF;
  IF p_followup IS NOT NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_followups f WHERE f.id=p_followup AND f.municipality_id=m AND f.pessoa_id=p_person) THEN RAISE EXCEPTION 'Acompanhamento indisponível.' USING ERRCODE='42501';END IF;
  INSERT INTO app_private.health_demands(municipality_id,pessoa_id,service_id,service_revision,creator_uid,creator_assignment_id,reason,contact_id,followup_id)
  VALUES(m,p_person,p_service,p_revision,auth.uid(),(s->>'assignment_id')::uuid,p_reason,p_contact,p_followup) RETURNING * INTO d;
 END IF;
 INSERT INTO app_private.health_demand_events(demand_id,version,actor_uid,operation_id,action,status,request_data)
 VALUES(d.id,d.version,auth.uid(),p_operation,'ENVIAR',d.status,req);
 RETURN jsonb_build_object('id',d.id,'status',d.status,'version',d.version,'awaiting_route',r.team_id IS NULL);
END$$;
REVOKE ALL ON FUNCTION app_private.health_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- F2.3 — listagem tolera demanda sem cidadão (LEFT JOIN) e sinaliza pendência.
CREATE OR REPLACE FUNCTION app_private.health_demands_list(p_inbox boolean DEFAULT false,p_offset integer DEFAULT 0,p_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();result jsonb;
BEGIN
 IF p_inbox IS NOT TRUE THEN PERFORM app_private.governance_acs_require('acs.demanda.consultar'); END IF;
 IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]') INTO result FROM(
  SELECT d.id,d.status,d.version,d.appointment,d.updated_at,r.label AS service,r.priority,r.acceptance_mode,r.nature,
   (r.team_id IS NULL) AS awaiting_route,(SELECT e.action FROM app_private.health_demand_events e WHERE e.demand_id=d.id ORDER BY e.version DESC LIMIT 1) AS last_action,
   CASE WHEN d.pessoa_id IS NULL THEN NULL WHEN p_inbox IS TRUE THEN p.nome_completo ELSE (app_private.acs_contact_try_subject('PESSOA',d.pessoa_id))->>'label' END AS person_name,
   CASE WHEN p_inbox IS TRUE AND r.team_id IS NOT NULL THEN d.reason ELSE NULL END AS reason,
   (r.sla_business_days IS NOT NULL AND d.status NOT IN ('REALIZADA','REPROVADA') AND (SELECT count(*) FROM generate_series(date_trunc('day',d.created_at)::date+1,current_date,'1 day') gs WHERE extract(isodow from gs)<6) >= r.sla_business_days) AS sla_overdue,
   EXISTS(SELECT 1 FROM app_private.health_demand_notifications n JOIN app_private.health_demand_events e ON e.id=n.event_id WHERE e.demand_id=d.id AND n.recipient_uid=auth.uid() AND n.read_at IS NULL) AS unread
  FROM app_private.health_demands d JOIN app_private.health_service_revisions r ON r.service_id=d.service_id AND r.revision=d.service_revision
  LEFT JOIN public.pessoas p ON p.id=d.pessoa_id
  WHERE d.municipality_id=m AND CASE WHEN p_inbox IS TRUE THEN app_private.health_service_operator(m,d.service_id,d.service_revision) ELSE d.creator_uid=auth.uid() END
   AND (p_filter IS NULL OR (p_filter='FINALIZADAS' AND d.status IN ('REALIZADA','REPROVADA')) OR (p_filter='ATIVAS' AND d.status NOT IN ('REALIZADA','REPROVADA')) OR d.status=p_filter OR (p_filter='REAGENDADAS' AND d.status='AGENDADA' AND EXISTS(SELECT 1 FROM app_private.health_demand_events e WHERE e.demand_id=d.id AND e.version=d.version AND e.action='REAGENDAR'))) ORDER BY d.updated_at DESC,d.id LIMIT 101 OFFSET p_offset)x;
 RETURN result;
END$$;

-- Wrappers públicos (authenticated) das funções novas/revisadas.
CREATE OR REPLACE FUNCTION public.health_service_save_v4(
 p_id uuid,p_expected integer,p_code text,p_label text,p_description text,p_team uuid,p_role text,p_active boolean,
 p_priority integer,p_acceptance text,p_nature text,p_audience text,p_instructions text,p_requirements text,
 p_reasons jsonb,p_required_fields jsonb,p_origins jsonb,p_confidential boolean,p_sla integer,p_establishment uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS
 $$SELECT app_private.health_service_save_v4(p_id,p_expected,p_code,p_label,p_description,p_team,p_role,p_active,p_priority,p_acceptance,p_nature,p_audience,p_instructions,p_requirements,p_reasons,p_required_fields,p_origins,p_confidential,p_sla,p_establishment)$$;
REVOKE ALL ON FUNCTION public.health_service_save_v4(uuid,integer,text,text,text,uuid,text,boolean,integer,text,text,text,text,text,jsonb,jsonb,jsonb,boolean,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_service_save_v4(uuid,integer,text,text,text,uuid,text,boolean,integer,text,text,text,text,text,jsonb,jsonb,jsonb,boolean,integer,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.health_service_save_v4(uuid,integer,text,text,text,uuid,text,boolean,integer,text,text,text,text,text,jsonb,jsonb,jsonb,boolean,integer,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.health_create_demand(p_operation uuid,p_person uuid,p_service uuid,p_revision integer,p_reason text,p_contact uuid,p_followup uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS
 $$SELECT app_private.health_create_demand(p_operation,p_person,p_service,p_revision,p_reason,p_contact,p_followup)$$;
REVOKE ALL ON FUNCTION public.health_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.health_create_demand(uuid,uuid,uuid,integer,text,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.health_demand_creator_allowed(uuid) TO authenticated;

COMMIT;
