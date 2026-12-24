-- Fase 6A: domicílio no cadastro compartilhado, sem fabricar lote legado.
BEGIN;
ALTER TABLE public.census_households
 ALTER COLUMN lot_id DROP NOT NULL,
 ADD COLUMN canonical_municipio_id uuid REFERENCES public.municipios(id),
 ADD COLUMN canonical_municipality_id uuid REFERENCES public.municipalities(id),
 ADD COLUMN municipal_building_id uuid,
 ADD COLUMN unit_reference text,
 ADD COLUMN declared_residents integer CHECK(declared_residents BETWEEN 1 AND 999),
 ADD COLUMN acs_collection_revision integer,
 ADD CONSTRAINT census_households_canonical_shape CHECK (
 (canonical_municipio_id IS NULL AND canonical_municipality_id IS NULL AND municipal_building_id IS NULL AND unit_reference IS NULL AND lot_id IS NOT NULL)
 OR (canonical_municipio_id IS NOT NULL AND canonical_municipality_id IS NOT NULL AND municipal_lot_id IS NOT NULL
 AND municipal_building_id IS NOT NULL AND nullif(btrim(unit_reference),'') IS NOT NULL AND length(unit_reference)<=100 AND lot_id IS NULL)
 ),
 ADD CONSTRAINT census_households_canonical_lot_fk FOREIGN KEY(canonical_municipio_id,municipal_lot_id) REFERENCES public.municipal_lots(municipio_id,id),
 ADD CONSTRAINT census_households_canonical_building_fk FOREIGN KEY(canonical_municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id);
CREATE UNIQUE INDEX census_households_canonical_unit_uq ON public.census_households(canonical_municipio_id,municipal_building_id,lower(btrim(unit_reference))) WHERE active AND canonical_municipio_id IS NOT NULL;
CREATE INDEX census_households_canonical_lot_idx ON public.census_households(canonical_municipio_id,municipal_lot_id) WHERE canonical_municipio_id IS NOT NULL;
ALTER TABLE public.census_households ENABLE ROW LEVEL SECURITY;
CREATE POLICY acs_household_rpc_only ON public.census_households AS RESTRICTIVE FOR ALL TO authenticated
 USING(canonical_municipio_id IS NULL AND NOT app_private.health_acs_field_profile())
 WITH CHECK(canonical_municipio_id IS NULL AND NOT app_private.health_acs_field_profile());

-- Preservar função e caminho legado: a versão da fase 1.2 ainda exige origem
-- explicitamente revisada. Não materializar duplicatas de lotes de mapas antigos.
DROP TRIGGER census_households_link_municipal_lot ON public.census_households;
CREATE TRIGGER census_households_link_municipal_lot_insert BEFORE INSERT ON public.census_households
 FOR EACH ROW WHEN (NEW.canonical_municipio_id IS NULL) EXECUTE FUNCTION app_private.census_households_link_municipal_lot();
CREATE TRIGGER census_households_link_municipal_lot_update BEFORE UPDATE OF lot_id,municipal_lot_id ON public.census_households
 FOR EACH ROW WHEN (NEW.canonical_municipio_id IS NULL) EXECUTE FUNCTION app_private.census_households_link_municipal_lot();
CREATE FUNCTION app_private.acs_guard_canonical_household()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.canonical_municipio_id IS NOT NULL THEN RAISE EXCEPTION 'Domicílio canônico não pode ser apagado.' USING ERRCODE='23514'; END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND (OLD.canonical_municipio_id,OLD.canonical_municipality_id,OLD.municipal_building_id) IS DISTINCT FROM
 (NEW.canonical_municipio_id,NEW.canonical_municipality_id,NEW.municipal_building_id) THEN
  RAISE EXCEPTION 'Vínculo canônico exige revisão territorial própria.' USING ERRCODE='23514'; END IF;
 IF NEW.canonical_municipio_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(NEW.municipal_lot_id,NEW.municipal_building_id)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF (NEW.canonical_municipality_id,NEW.canonical_municipio_id) IS DISTINCT FROM (c.municipality_id,c.municipio_id) OR
 NEW.acs_collection_revision IS DISTINCT FROM 2 OR NEW.declared_residents IS NULL THEN
  RAISE EXCEPTION 'Domicílio incompatível com o contexto vigente.' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (NEW.municipal_lot_id IS DISTINCT FROM OLD.municipal_lot_id OR NEW.version<>OLD.version+1 OR NEW.active IS DISTINCT FROM OLD.active)
 THEN RAISE EXCEPTION 'Alteração domiciliar não permitida.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_guard_canonical_household() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER acs_canonical_household_guard BEFORE INSERT OR UPDATE OR DELETE ON public.census_households
 FOR EACH ROW EXECUTE FUNCTION app_private.acs_guard_canonical_household();

-- O histórico de Censo anterior guarda objetos completos em tabela legada;
-- as linhas canônicas passam por trilha privada com identidade, versão e antes/depois.
CREATE TABLE app_private.acs_registration_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 actor_uid uuid NOT NULL REFERENCES auth.users,entity_type text NOT NULL,entity_id uuid NOT NULL,
 action text NOT NULL,old_data jsonb,new_data jsonb,occurred_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_private.acs_registration_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_registration_audit FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX acs_registration_audit_entity_idx ON app_private.acs_registration_audit(municipality_id,entity_type,entity_id,occurred_at);
CREATE FUNCTION app_private.acs_audit_household()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
 VALUES(NEW.canonical_municipality_id,auth.uid(),'DOMICILIO',NEW.id,TG_OP,
 CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END,to_jsonb(NEW));
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_audit_household() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER census_households_population_history ON public.census_households;
CREATE TRIGGER census_households_population_history_insert AFTER INSERT ON public.census_households
 FOR EACH ROW WHEN(NEW.canonical_municipio_id IS NULL) EXECUTE FUNCTION public.census_record_population_history();
CREATE TRIGGER census_households_population_history_update AFTER UPDATE ON public.census_households
 FOR EACH ROW WHEN(NEW.canonical_municipio_id IS NULL) EXECUTE FUNCTION public.census_record_population_history();
CREATE TRIGGER census_households_population_history_delete AFTER DELETE ON public.census_households
 FOR EACH ROW WHEN(OLD.canonical_municipio_id IS NULL) EXECUTE FUNCTION public.census_record_population_history();
CREATE TRIGGER acs_canonical_household_audit AFTER INSERT OR UPDATE ON public.census_households
 FOR EACH ROW WHEN(NEW.canonical_municipio_id IS NOT NULL) EXECUTE FUNCTION app_private.acs_audit_household();

-- R2 passa a utilizar os códigos internos já existentes no Censo. Não são
-- códigos oficiais e-SUS. Revisão 1 de rascunho não pode ser efetivada porque
-- algumas escolhas antigas eram ambíguas (ex.: FOSSA).
INSERT INTO app_private.acs_field_questions(flow,revision,step,key,prompt,kind,required,options) VALUES
 ('DOMICILIO',2,1,'unidade','Como você identifica esta moradia dentro da edificação? Por exemplo, casa da frente ou apartamento 2.','TEXT',true,null),
 ('DOMICILIO',2,2,'logradouro','Qual é o nome da rua ou estrada?','TEXT',true,null),
 ('DOMICILIO',2,3,'numero','Qual é o número da casa? Se não houver, informe Sem número.','TEXT',true,null),
 ('DOMICILIO',2,4,'complemento','Tem complemento, como casa dos fundos ou apartamento?','TEXT',false,null),
 ('DOMICILIO',2,5,'bairro','Em qual bairro ou localidade fica a casa?','TEXT',true,null),
 ('DOMICILIO',2,6,'cep','Qual é o CEP, se souber?','TEXT',false,null),
 ('DOMICILIO',2,7,'tipo','Esta moradia está em área urbana, rural ou é coletiva?','SELECT',true,'["URBANA","RURAL","COLETIVO"]'),
 ('DOMICILIO',2,8,'moradia','A casa é própria, alugada, cedida ou ocupada de outra forma?','SELECT',true,'["PROPRIO","ALUGADO","CEDIDO","OCUPACAO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,9,'construcao','De que material são feitas as paredes?','SELECT',true,'["ALVENARIA","MADEIRA","TAIPA","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,10,'agua','De onde vem a água usada pela família?','SELECT',true,'["REDE_PUBLICA","POCO_NASCENTE","CISTERNA","CARRO_PIPA","OUTRA","NAO_INFORMADO"]'),
 ('DOMICILIO',2,11,'tratamento','Como a água para beber é tratada?','SELECT',true,'["FILTRADA","FERVIDA","CLORADA","MINERAL","SEM_TRATAMENTO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,12,'esgoto','Para onde vai o esgoto?','SELECT',true,'["REDE_COLETORA","FOSSA_SEPTICA","FOSSA_RUDIMENTAR","CEU_ABERTO","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,13,'sanitario','A casa tem banheiro ou sanitário?','SELECT',true,'["SIM","NAO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,14,'energia','Qual é a fonte de energia?','SELECT',true,'["REDE_PUBLICA","OUTRA_FONTE","SEM_ENERGIA","NAO_INFORMADO"]'),
 ('DOMICILIO',2,15,'residuos','Como o lixo é descartado?','SELECT',true,'["COLETA_PUBLICA","QUEIMADO","ENTERRADO","JOGADO_TERRENO","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',2,16,'moradores','Quantas pessoas moram nesta casa hoje?','INTEGER',true,null);
-- As perguntas permanecem versionadas. A partir de agora novos rascunhos
-- domiciliares usam R2; nenhum valor antigo é reinterpretado.
ALTER TABLE app_private.acs_field_drafts ALTER COLUMN revision SET DEFAULT 2;
ALTER TABLE app_private.acs_field_drafts
 ADD COLUMN household_id uuid REFERENCES public.census_households(id),
 ADD COLUMN household_expected_version integer,
 ADD COLUMN committed_entity_id uuid,
 ADD CONSTRAINT acs_draft_household_version_pair CHECK((household_id IS NULL)=(household_expected_version IS NULL));

CREATE FUNCTION app_private.health_acs_household_context(p_id uuid,p_lock boolean DEFAULT false)
RETURNS public.census_households LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;c record;
BEGIN
 IF p_lock THEN SELECT * INTO h FROM public.census_households WHERE id=p_id AND canonical_municipio_id IS NOT NULL AND active FOR UPDATE;
 ELSE SELECT * INTO h FROM public.census_households WHERE id=p_id AND canonical_municipio_id IS NOT NULL AND active;END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Domicílio indisponível.' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(h.municipal_lot_id,h.municipal_building_id)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF (h.canonical_municipio_id,h.canonical_municipality_id) IS DISTINCT FROM(c.municipio_id,c.municipality_id) THEN
 RAISE EXCEPTION 'Domicílio indisponível.' USING ERRCODE='42501'; END IF;
 RETURN h;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_household_context(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_list_households(p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;result jsonb;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'unit_reference',h.unit_reference,'version',h.version,'declared_residents',h.declared_residents)
 ORDER BY h.unit_reference,h.id),'[]') INTO result FROM public.census_households h
 WHERE h.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND h.municipal_lot_id=p_lot AND h.municipal_building_id=p_building AND h.active;
 RETURN result;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_list_households(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_list_households(uuid,uuid,uuid) TO authenticated;
CREATE FUNCTION public.health_acs_list_households(p_lot uuid,p_building uuid,p_map uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_list_households(p_lot,p_building,p_map)$$;
REVOKE ALL ON FUNCTION public.health_acs_list_households(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_list_households(uuid,uuid,uuid) TO authenticated;

-- Confirmar cadastro: atualiza no mesmo comando que confirma o rascunho.
-- Nenhum dado de contexto ou resposta é aceito por parâmetro do confirmador.
CREATE FUNCTION app_private.health_acs_commit_household(p_id uuid,p_expected integer,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;h public.census_households;a jsonb;municipality_name text;c record;
BEGIN
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória.' USING ERRCODE='22023'; END IF;
 -- Retentativa de efetivação exige novamente autorização do domicílio.
 SELECT x.* INTO d FROM app_private.acs_field_drafts x JOIN app_private.acs_field_draft_events e ON e.draft_id=x.id
 WHERE x.id=p_id AND x.actor_uid=auth.uid() AND x.status='EFETIVADO' AND x.flow='DOMICILIO' AND e.action='EFETIVACAO' AND e.operation_id=p_operation;
 IF FOUND THEN
  h:=app_private.health_acs_household_context(d.committed_entity_id,false);
  RETURN jsonb_build_object('id',h.id,'version',h.version,'status','EFETIVADO');
 END IF;
 d:=app_private.health_acs_get_draft(p_id,true);
 IF d.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Rascunho alterado. Reabra antes de confirmar.' USING ERRCODE='40001'; END IF;
 IF d.flow<>'DOMICILIO' OR d.revision<>2 OR (app_private.health_acs_draft_projection(d)->>'ready')::boolean IS NOT TRUE THEN
 RAISE EXCEPTION 'Respostas pendentes ou versão da entrevista desatualizada.' USING ERRCODE='23514'; END IF;
 a:=d.answers;
 IF length(a->>'unidade') NOT BETWEEN 1 AND 100 OR length(a->>'logradouro')>300 OR length(a->>'numero')>60 OR length(a->>'bairro')>200
 OR (a->>'cep' IS NOT NULL AND regexp_replace(a->>'cep','[^0-9]','','g')!~'^[0-9]{8}$') THEN
 RAISE EXCEPTION 'Verifique referência da moradia, endereço e CEP.' USING ERRCODE='23514'; END IF;
 SELECT m.name INTO municipality_name FROM public.municipalities m WHERE m.id=d.municipality_id AND m.active;
 IF municipality_name IS NULL THEN RAISE EXCEPTION 'Município indisponível.' USING ERRCODE='42501'; END IF;
 IF d.household_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.census_households old WHERE old.canonical_municipio_id IS NULL AND old.active
  AND (old.municipal_lot_id=d.lot_id OR old.lot_id IN (SELECT l.map_lot_id FROM public.municipal_lots l WHERE l.id=d.lot_id AND l.municipio_id=d.municipio_id AND l.map_lot_id IS NOT NULL))) THEN
   RAISE EXCEPTION 'Há domicílio legado a revisar neste lote antes de criar novo cadastro.' USING ERRCODE='23514'; END IF;
  INSERT INTO public.census_households(label,canonical_municipio_id,canonical_municipality_id,municipal_lot_id,municipal_building_id,unit_reference,declared_residents,acs_collection_revision,
    address_line,address_number,address_complement,neighborhood,postal_code,locality,property_type,occupancy_status,construction_material,water_supply,water_treatment,sewage_disposal,toilet_available,electricity_access,garbage_disposal,source,created_by)
   VALUES(a->>'unidade',d.municipio_id,d.municipality_id,d.lot_id,d.building_id,a->>'unidade',(a->>'moradores')::integer,2,
    a->>'logradouro',a->>'numero',a->>'complemento',a->>'bairro',a->>'cep',municipality_name,a->>'tipo',a->>'moradia',a->>'construcao',a->>'agua',a->>'tratamento',a->>'esgoto',a->>'sanitario',a->>'energia',a->>'residuos','matrixia_acs',auth.uid())
   RETURNING * INTO h;
 ELSE
  h:=app_private.health_acs_household_context(d.household_id,true);
  IF h.version<>d.household_expected_version OR (h.municipal_lot_id,h.municipal_building_id) IS DISTINCT FROM(d.lot_id,d.building_id) THEN
    RAISE EXCEPTION 'Domicílio alterado. Abra nova entrevista de atualização.' USING ERRCODE='40001'; END IF;
  UPDATE public.census_households SET label=a->>'unidade',unit_reference=a->>'unidade',declared_residents=(a->>'moradores')::integer,
    address_line=a->>'logradouro',address_number=a->>'numero',address_complement=a->>'complemento',neighborhood=a->>'bairro',postal_code=a->>'cep',locality=municipality_name,
    property_type=a->>'tipo',occupancy_status=a->>'moradia',construction_material=a->>'construcao',water_supply=a->>'agua',water_treatment=a->>'tratamento',
    sewage_disposal=a->>'esgoto',toilet_available=a->>'sanitario',electricity_access=a->>'energia',garbage_disposal=a->>'residuos',version=version+1,updated_at=now()
  WHERE id=h.id RETURNING * INTO h;
 END IF;
 UPDATE app_private.acs_field_drafts SET status='EFETIVADO',committed_entity_id=h.id,answers='{}',version=version+1,updated_at=now() WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'EFETIVACAO',d.version);
 RETURN jsonb_build_object('id',h.id,'version',h.version,'status','EFETIVADO');
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_commit_household(uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_commit_household(uuid,integer,uuid) TO authenticated;
CREATE FUNCTION public.health_acs_commit_household(p_id uuid,p_expected integer,p_operation uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_commit_household(p_id,p_expected,p_operation)$$;
REVOKE ALL ON FUNCTION public.health_acs_commit_household(uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_commit_household(uuid,integer,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_start_draft(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;d app_private.acs_field_drafts;
BEGIN
 IF p_operation IS NULL OR p_map IS NULL THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,p_lot,p_building,p_operation,'DOMICILIO')
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN
  INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE
  SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF d.household_id IS NOT NULL OR d.flow<>'DOMICILIO' OR (d.lot_id,d.building_id,d.assignment_id) IS DISTINCT FROM (p_lot,p_building,c.assignment_id) THEN
    RAISE EXCEPTION 'Operação já utilizada em outro contexto.' USING ERRCODE='40001'; END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END $$;
CREATE FUNCTION app_private.health_acs_start_household_update(p_operation uuid,p_household uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;h public.census_households;d app_private.acs_field_drafts;
BEGIN
 IF p_operation IS NULL OR p_map IS NULL THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT * INTO c FROM app_private.health_acs_assert_building(h.municipal_lot_id,h.municipal_building_id,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow,revision,household_id,household_expected_version,answers)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,h.municipal_lot_id,h.municipal_building_id,p_operation,'DOMICILIO',2,h.id,h.version,
 jsonb_build_object('unidade',h.unit_reference,'logradouro',h.address_line,'numero',h.address_number,'complemento',h.address_complement,
 'bairro',h.neighborhood,'cep',h.postal_code,'tipo',h.property_type,'moradia',h.occupancy_status,'construcao',h.construction_material,'agua',h.water_supply,
 'tratamento',h.water_treatment,'esgoto',h.sewage_disposal,'sanitario',h.toilet_available,'energia',h.electricity_access,'residuos',h.garbage_disposal,'moradores',h.declared_residents))
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE
  SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF d.household_id IS DISTINCT FROM h.id OR d.flow<>'DOMICILIO' THEN RAISE EXCEPTION 'Operação já utilizada em outro contexto.' USING ERRCODE='40001'; END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_start_household_update(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_start_household_update(uuid,uuid,uuid) TO authenticated;
CREATE FUNCTION public.health_acs_start_household_update(p_operation uuid,p_household uuid,p_map uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_start_household_update(p_operation,p_household,p_map)$$;
REVOKE ALL ON FUNCTION public.health_acs_start_household_update(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_start_household_update(uuid,uuid,uuid) TO authenticated;
COMMIT;
