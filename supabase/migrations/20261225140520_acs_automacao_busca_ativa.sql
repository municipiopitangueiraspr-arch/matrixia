-- A02: produtor real derivado da devolutiva de não comparecimento no banco.
BEGIN;
INSERT INTO app_private.health_need_categories VALUES
 ('HIPERTENSAO','Acompanhamento de hipertensão relatada','O acompanhamento indicado pelo setor foi realizado?'),
 ('DIABETES','Acompanhamento de diabetes relatada','O acompanhamento indicado pelo setor foi realizado?')
ON CONFLICT(code) DO NOTHING;
CREATE TABLE app_private.health_search_source_receipts (
 event_id uuid PRIMARY KEY REFERENCES app_private.health_demand_events,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,
 demand_id uuid NOT NULL REFERENCES app_private.health_demands,
 rule_id uuid REFERENCES app_private.health_search_rules,
 rule_revision integer,
 need_id uuid REFERENCES app_private.health_needs,
 result text NOT NULL CHECK(result IN('GERADA','VINCULADA','SEM_REGRA','REGRA_DESATUALIZADA','PESSOA_INDISPONIVEL')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(rule_id,rule_revision) REFERENCES app_private.health_search_rule_revisions,
 CHECK((rule_id IS NULL)=(rule_revision IS NULL)),
 CHECK((result IN ('GERADA','VINCULADA'))=(need_id IS NOT NULL))
);
CREATE INDEX health_search_source_receipts_demand_idx ON app_private.health_search_source_receipts(demand_id,rule_id,created_at DESC);
CREATE INDEX health_search_source_receipts_municipality_idx ON app_private.health_search_source_receipts(municipality_id,created_at DESC);
ALTER TABLE app_private.health_search_source_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.health_search_source_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_search_contract_category(p_contract text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_contract WHEN 'matrixia.demanda.falta.v1' THEN 'FALTA' WHEN 'matrixia.vacinacao.pendencia.v1' THEN 'VACINA'
 WHEN 'matrixia.prenatal.pendencia.v1' THEN 'PRE_NATAL' WHEN 'matrixia.exames.pendencia.v1' THEN 'EXAME'
 WHEN 'matrixia.hipertensao.pendencia.v1' THEN 'HIPERTENSAO' WHEN 'matrixia.diabetes.pendencia.v1' THEN 'DIABETES' END
$$;
REVOKE ALL ON FUNCTION app_private.health_search_contract_category(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION app_private.health_search_rule_save(p_id uuid,p_expected integer,p_code text,p_service uuid,p_category text,p_contract text,p_days integer,p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();r app_private.health_search_rules;s app_private.health_service_catalog;
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM app_private.health_service_catalog WHERE id=p_service AND municipality_id=m;
 IF NOT FOUND OR (p_active IS TRUE AND NOT EXISTS(SELECT 1 FROM app_private.health_service_revisions WHERE service_id=s.id AND revision=s.revision AND active AND team_id IS NOT NULL))
 OR (app_private.health_search_contract_category(btrim(p_contract)) IS NOT NULL AND app_private.health_search_contract_category(btrim(p_contract)) IS DISTINCT FROM p_category)
 OR p_code IS NULL OR p_code!~'^[A-Z][A-Z0-9_]{1,49}$' OR NOT EXISTS(SELECT 1 FROM app_private.health_need_categories WHERE code=p_category)
 OR length(coalesce(btrim(p_contract),'')) NOT BETWEEN 3 AND 200 OR p_days IS NULL OR p_days NOT BETWEEN 0 AND 365 OR p_active IS NULL
 THEN RAISE EXCEPTION 'Regra inválida.' USING ERRCODE='22023';END IF;
 -- Um produtor interno por serviço; a mesma falta não multiplica tarefas por regra.
 IF btrim(p_contract)='matrixia.demanda.falta.v1' AND p_active THEN
 PERFORM pg_advisory_xact_lock(hashtextextended('health_search_falta:'||m::text||':'||p_service::text,0));
 IF EXISTS(SELECT 1 FROM app_private.health_search_rules x JOIN app_private.health_search_rule_revisions v ON v.rule_id=x.id AND v.revision=x.revision
 WHERE x.municipality_id=m AND x.id IS DISTINCT FROM p_id AND v.service_id=p_service AND v.active AND v.source_contract='matrixia.demanda.falta.v1')
 THEN RAISE EXCEPTION 'Já existe regra ativa de não comparecimento para este serviço.' USING ERRCODE='23505';END IF;
 END IF;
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

CREATE OR REPLACE FUNCTION app_private.health_ingest_need(p_m uuid,p_rule uuid,p_revision integer,p_contract text,p_event text,p_person uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r app_private.health_search_rules;v app_private.health_search_rule_revisions;n app_private.health_needs;req jsonb;
BEGIN
 IF p_contract='matrixia.demanda.falta.v1' THEN RAISE EXCEPTION 'Evento interno somente pela devolutiva registrada.' USING ERRCODE='42501';END IF;
 IF current_setting('role',true) IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT 1 FROM public.municipalities WHERE id=p_m AND active) THEN RAISE EXCEPTION 'Somente integração confiável.' USING ERRCODE='42501';END IF;
 SELECT * INTO r FROM app_private.health_search_rules WHERE id=p_rule AND municipality_id=p_m FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Regra indisponível.' USING ERRCODE='42501';END IF;
 req:=jsonb_build_object('municipality',p_m,'rule',p_rule,'revision',p_revision,'contract',p_contract,'event',p_event,'person',p_person,'reason',btrim(p_reason));
 SELECT * INTO n FROM app_private.health_needs WHERE rule_id=r.id AND origin_reference=p_event AND origin='SISTEMA';
 IF FOUND THEN
 IF NOT EXISTS(SELECT 1 FROM app_private.health_need_events WHERE need_id=n.id AND version=1 AND request_data=req) THEN RAISE EXCEPTION 'Evento já recebido com conteúdo diferente.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',n.id,'version',n.version,'status',n.status);END IF;
 SELECT * INTO v FROM app_private.health_search_rule_revisions WHERE rule_id=r.id AND revision=r.revision AND active AND source_contract=p_contract;
 IF NOT FOUND OR (app_private.health_search_contract_category(p_contract) IS NOT NULL AND app_private.health_search_contract_category(p_contract) IS DISTINCT FROM v.category) OR r.revision IS DISTINCT FROM p_revision OR NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions sr ON sr.service_id=c.id AND sr.revision=c.revision WHERE c.id=v.service_id AND c.revision=v.service_revision AND sr.active AND sr.team_id IS NOT NULL) THEN RAISE EXCEPTION 'Regra inativa ou versão desatualizada.' USING ERRCODE='40001';END IF;
 RETURN app_private.health_new_need(p_m,p_person,v.service_id,v.service_revision,v.category,'SISTEMA',p_event,null,r.id,r.revision,p_reason,app_private.health_catalog_today(p_m)+v.return_days,null,req);
END$$;

CREATE FUNCTION app_private.health_capture_demand_no_show() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.health_demands;r record;n uuid;result text; payload jsonb;
BEGIN
 IF NEW.action IS DISTINCT FROM 'FALTA' OR NEW.status IS DISTINCT FROM 'NAO_COMPARECEU' THEN RETURN NEW;END IF;
 SELECT * INTO d FROM app_private.health_demands WHERE id=NEW.demand_id AND version=NEW.version AND status='NAO_COMPARECEU';
 IF NOT FOUND THEN RETURN NEW;END IF;
 -- Serializa por serviço junto à gestão de regras; evento e sua consequência
 -- são atômicos, e cada episódio mantém sua própria evidência.
 PERFORM pg_advisory_xact_lock(hashtextextended('health_search_falta:'||d.municipality_id::text||':'||d.service_id::text,0));
 IF EXISTS(SELECT 1 FROM app_private.health_search_source_receipts WHERE event_id=NEW.id) THEN RETURN NEW;END IF;
 SELECT x.id,x.revision,v.service_id,v.service_revision,v.return_days INTO r FROM app_private.health_search_rules x
 JOIN app_private.health_search_rule_revisions v ON v.rule_id=x.id AND v.revision=x.revision
 WHERE x.municipality_id=d.municipality_id AND v.service_id=d.service_id AND v.active AND v.category='FALTA' AND v.source_contract='matrixia.demanda.falta.v1'
 ORDER BY x.id LIMIT 1;
 IF NOT FOUND THEN result:='SEM_REGRA';
 ELSIF NOT EXISTS(SELECT 1 FROM app_private.health_service_catalog c JOIN app_private.health_service_revisions v ON v.service_id=c.id AND v.revision=c.revision
 WHERE c.id=r.service_id AND c.municipality_id=d.municipality_id AND c.revision=r.service_revision AND v.active AND v.team_id IS NOT NULL)
 THEN result:='REGRA_DESATUALIZADA';
 ELSIF NOT EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=d.pessoa_id AND p.municipio_id=d.municipality_id AND p.situacao_cadastral='ativa')
 THEN result:='PESSOA_INDISPONIVEL';
 ELSE
 SELECT n0.id INTO n FROM app_private.health_search_source_receipts a JOIN app_private.health_needs n0 ON n0.id=a.need_id
 WHERE a.demand_id=d.id AND n0.municipality_id=d.municipality_id AND n0.service_id=d.service_id AND n0.category='FALTA' AND n0.status IN ('PENDENTE','VERIFICACAO') ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE OF n0;
 IF n IS NOT NULL THEN result:='VINCULADA'; ELSE
 payload:=jsonb_build_object('contract','matrixia.demanda.falta.v1','event',NEW.id,'demand',d.id,'rule',r.id,'revision',r.revision,'person',d.pessoa_id);
 n:=(app_private.health_new_need(d.municipality_id,d.pessoa_id,r.service_id,r.service_revision,'FALTA','SISTEMA',NEW.id::text,null,r.id,r.revision,
 'Não comparecimento registrado pelo setor responsável.',app_private.health_catalog_today(d.municipality_id)+r.return_days,null,payload)->>'id')::uuid;
 result:='GERADA';END IF;
 END IF;
 INSERT INTO app_private.health_search_source_receipts(event_id,municipality_id,demand_id,rule_id,rule_revision,need_id,result)
 VALUES(NEW.id,d.municipality_id,d.id,r.id,r.revision,n,result);
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.health_capture_demand_no_show() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER health_capture_demand_no_show AFTER INSERT ON app_private.health_demand_events
 FOR EACH ROW WHEN (NEW.action='FALTA' AND NEW.status='NAO_COMPARECEU') EXECUTE FUNCTION app_private.health_capture_demand_no_show();
CREATE OR REPLACE FUNCTION app_private.health_search_catalog(p_manage boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();c record;
BEGIN
 IF p_manage IS NOT TRUE AND app_private.health_acs_field_profile() THEN PERFORM app_private.governance_acs_require('acs.busca.registrar','acs.busca.consultar'); END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Contexto municipal inválido.' USING ERRCODE='42501';END IF;
 IF p_manage IS TRUE THEN IF NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 END IF;
 RETURN jsonb_build_object('categories',(SELECT jsonb_agg(to_jsonb(x) ORDER BY x.label) FROM app_private.health_need_categories x),
 'rules',CASE WHEN p_manage IS TRUE THEN (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT r.id,r.code,r.revision,v.service_id,v.category,v.source_contract,v.return_days,v.active,v.service_revision,(v.service_revision=c0.revision AND EXISTS(SELECT 1 FROM app_private.health_service_revisions s0 WHERE s0.service_id=c0.id AND s0.revision=c0.revision AND s0.active AND s0.team_id IS NOT NULL)) AS service_current FROM app_private.health_search_rules r JOIN app_private.health_search_rule_revisions v ON v.rule_id=r.id AND v.revision=r.revision JOIN app_private.health_service_catalog c0 ON c0.id=v.service_id WHERE r.municipality_id=m)x) ELSE '[]'::jsonb END,
 'automation',CASE WHEN p_manage IS TRUE THEN (SELECT coalesce(jsonb_object_agg(result,n),'{}') FROM(SELECT result,count(*) AS n FROM app_private.health_search_source_receipts WHERE municipality_id=m GROUP BY result)x) ELSE '{}'::jsonb END);
END$$;

COMMIT;
