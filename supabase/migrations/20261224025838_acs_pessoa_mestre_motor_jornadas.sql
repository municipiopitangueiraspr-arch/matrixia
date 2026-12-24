-- Fase 5: identidade compartilhada e motor de rascunho servidor.
-- Não migra pessoas, não promove rascunho a cadastro e não altera o histórico legado.
BEGIN;

-- Os agentes de campo não usam o CRUD genérico de pessoa, inclusive quando sem
-- atribuição de microárea. O acesso operacional será mediado pela jornada e pelo
-- vínculo canônico (fase 6). Não altera políticas de outros perfis.
CREATE FUNCTION app_private.health_acs_field_profile()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT auth.uid() IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.health_professional_assignments a
   JOIN public.health_professionals p ON (p.municipality_id,p.id)=(a.municipality_id,a.professional_id)
   WHERE p.user_id=app_private.current_user_id() AND a.role_id='ACS' AND a.active AND p.active)
 OR EXISTS(SELECT 1 FROM public.vinculos_acesso_municipais v
   WHERE v.user_id=app_private.current_user_id() AND upper(v.role::text)='ACS' AND v.ativo))
$$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_profile() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_profile() TO authenticated;
ALTER TABLE public.pessoas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pessoa_identificadores ENABLE ROW LEVEL SECURITY;
CREATE POLICY acs_person_rpc_only ON public.pessoas AS RESTRICTIVE FOR ALL TO authenticated
 USING (NOT app_private.health_acs_field_profile()) WITH CHECK (NOT app_private.health_acs_field_profile());
CREATE POLICY acs_identifier_rpc_only ON public.pessoa_identificadores AS RESTRICTIVE FOR ALL TO authenticated
 USING (NOT app_private.health_acs_field_profile()) WITH CHECK (NOT app_private.health_acs_field_profile());

-- A interface antiga ACS deixa de ser uma rota alternativa de escrita. As
-- tabelas, funções, dados e histórico legado permanecem para reconciliação pelo
-- gestor; somente o cliente deixa de chamar operações substituídas.
DO $$DECLARE r record; t text; BEGIN
 FOR r IN SELECT p.oid::regprocedure AS signature
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname=ANY(ARRAY[
 'acs_add_family_member','acs_apply_sync_insert','acs_apply_sync_visit','acs_close_field_day',
 'acs_create_family','acs_create_household','acs_create_mission','acs_create_referral','acs_get_field_day_summary',
 'acs_link_family_to_lot','acs_process_sync_batch','acs_process_sync_batch_updates','acs_register_occurrence',
 'acs_register_sync_record','acs_save_journey_event','acs_start_journey','acs_start_sync_batch',
 'acs_transfer_family_member','acs_update_household','acs_update_mission','acs_update_referral','acs_upsert_citizen'])
 LOOP EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,anon,authenticated',r.signature); END LOOP;
 FOREACH t IN ARRAY ARRAY['census_acs_journeys','census_acs_journey_events','census_acs_audit_log',
 'census_acs_missions','census_acs_referrals','census_acs_referral_updates','census_acs_territorial_occurrences',
 'census_acs_sync_batches','census_acs_sync_records'] LOOP
  IF to_regclass('public.'||t) IS NOT NULL THEN
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('CREATE POLICY acs_legacy_field_block ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT app_private.health_acs_field_profile()) WITH CHECK (NOT app_private.health_acs_field_profile())',t);
  END IF;
 END LOOP;
 IF to_regclass('public.census_acs_family_lot_projection') IS NOT NULL THEN
   REVOKE SELECT ON public.census_acs_family_lot_projection FROM PUBLIC,anon,authenticated;
 END IF;
END$$;

-- O índice canônico existente é global por tipo+hash ativo; jamais interpretar
-- conflito externo ao município como autorização para ler ou transferir pessoa.
CREATE FUNCTION app_private.health_acs_normalize_id(p_type text,p_value text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE v text; s integer:=0; i integer;
BEGIN
 IF nullif(btrim(p_value),'') IS NULL THEN RETURN NULL; END IF;
 IF length(p_value)>40 OR p_value !~ '^[0-9 .-]+$' THEN
  RAISE EXCEPTION 'Identificador inválido.' USING ERRCODE='22023'; END IF;
 v:=regexp_replace(p_value,'[^0-9]','','g');
 IF p_type='CPF' AND app_private.bib_cpf_valido(v) THEN RETURN v; END IF;
 IF p_type='CNS' AND length(v)=15 AND left(v,1) IN ('1','2','7','8','9') THEN
   FOR i IN 1..15 LOOP s:=s+substr(v,i,1)::integer*(16-i); END LOOP;
   IF s%11=0 THEN RETURN v; END IF;
 END IF;
 RAISE EXCEPTION 'Identificador inválido.' USING ERRCODE='22023';
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_normalize_id(text,text) FROM PUBLIC,anon,authenticated,service_role;

-- Privada, não concedida a papel cliente: futuros comandos de domínio devem
-- validar contexto e vínculos, não devolver este resultado bruto a um ACS.
CREATE FUNCTION app_private.health_acs_resolve_identity(p_cpf text,p_cns text)
RETURNS TABLE(outcome text,pessoa_id uuid) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; cpf text; cns text; ids uuid[]; candidate record;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 cpf:=app_private.health_acs_normalize_id('CPF',p_cpf);
 cns:=app_private.health_acs_normalize_id('CNS',p_cns);
 IF cpf IS NULL AND cns IS NULL THEN RETURN QUERY SELECT 'SEM_DOCUMENTO'::text,NULL::uuid; RETURN; END IF;
 SELECT array_agg(DISTINCT i.pessoa_id) INTO ids FROM public.pessoa_identificadores i
 WHERE i.situacao='ativo' AND ((cpf IS NOT NULL AND i.tipo='CPF' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex'))
 OR (cns IS NOT NULL AND i.tipo='CNS' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex')));
 IF coalesce(cardinality(ids),0)=0 THEN RETURN QUERY SELECT 'NAO_LOCALIZADO'::text,NULL::uuid; RETURN; END IF;
 IF cardinality(ids)<>1 THEN RETURN QUERY SELECT 'REVISAO'::text,NULL::uuid; RETURN; END IF;
 SELECT p.id,p.municipio_id,p.situacao_cadastral INTO candidate FROM public.pessoas p WHERE p.id=ids[1];
 IF candidate.municipio_id IS DISTINCT FROM c.municipality_id OR candidate.situacao_cadastral IS DISTINCT FROM 'ativa' THEN
   RETURN QUERY SELECT 'REVISAO'::text,NULL::uuid; RETURN; END IF;
 -- Um dos documentos corresponde mas o outro está divergente/ausente:
 -- exigir revisão de identidade, nunca anexar silenciosamente outro documento.
 IF (cpf IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=ids[1] AND i.tipo='CPF' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex')))
 OR (cns IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=ids[1] AND i.tipo='CNS' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex'))) THEN
  RETURN QUERY SELECT 'REVISAO'::text,NULL::uuid; RETURN; END IF;
 RETURN QUERY SELECT 'CANDIDATO_LOCAL'::text,candidate.id;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_resolve_identity(text,text) FROM PUBLIC,anon,authenticated,service_role;

-- O catálogo é versionado e não editável no navegador. A revisão 1 é interna;
-- não é o layout oficial e-SUS. Valores desconhecidos explícitos, sem inventar dados.
CREATE TABLE app_private.acs_field_questions(
 flow text NOT NULL,revision integer NOT NULL CHECK(revision>0),step integer NOT NULL CHECK(step>0),
 key text NOT NULL,prompt text NOT NULL,kind text NOT NULL CHECK(kind IN ('TEXT','SELECT','INTEGER','DATE','CPF','CNS')),
 required boolean NOT NULL,options jsonb,PRIMARY KEY(flow,revision,key),UNIQUE(flow,revision,step),
 CHECK((kind='SELECT')=(options IS NOT NULL))
);
INSERT INTO app_private.acs_field_questions(flow,revision,step,key,prompt,kind,required,options) VALUES
 ('DOMICILIO',1,1,'logradouro','Qual é o nome da rua ou estrada?','TEXT',true,null),
 ('DOMICILIO',1,2,'numero','Qual é o número da casa? Se não houver, informe “Sem número”.','TEXT',true,null),
 ('DOMICILIO',1,3,'complemento','Tem complemento, como casa dos fundos ou apartamento?','TEXT',false,null),
 ('DOMICILIO',1,4,'bairro','Em qual bairro ou localidade fica a casa?','TEXT',true,null),
 ('DOMICILIO',1,5,'moradia','A casa é própria, alugada, cedida ou tem outra condição?','SELECT',true,'["PROPRIA","ALUGADA","CEDIDA","OUTRA","NAO_INFORMADO"]'),
 ('DOMICILIO',1,6,'construcao','De que material são feitas as paredes da casa?','SELECT',true,'["ALVENARIA","MADEIRA","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',1,7,'agua','De onde vem a água usada pela família?','SELECT',true,'["REDE","POCO_NASCENTE","OUTRA","NAO_INFORMADO"]'),
 ('DOMICILIO',1,8,'esgoto','Para onde vai o esgoto da casa?','SELECT',true,'["REDE","FOSSA","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',1,9,'residuos','Como o lixo da casa é descartado?','SELECT',true,'["COLETA","OUTRO","NAO_INFORMADO"]'),
 ('DOMICILIO',1,10,'moradores','Quantas pessoas moram nesta casa hoje?','INTEGER',true,null),
 ('FAMILIA',1,1,'referencia','Como você identifica esta família?','TEXT',true,null),
 ('FAMILIA',1,2,'integrantes','Quantas pessoas fazem parte desta família?','INTEGER',true,null),
 ('PESSOA',1,1,'nome','Qual é o seu nome completo?','TEXT',true,null),
 ('PESSOA',1,2,'nome_social','Você gostaria de informar um nome social?','TEXT',false,null),
 ('PESSOA',1,3,'nascimento','Em que dia você nasceu?','DATE',true,null),
 ('PESSOA',1,4,'sexo','Qual sexo consta no seu documento?','SELECT',true,'["M","F","O","NAO_INFORMADO"]'),
 ('PESSOA',1,5,'cpf','Você pode informar seu CPF?','CPF',false,null),
 ('PESSOA',1,6,'cns','Você pode informar o número do Cartão SUS?','CNS',false,null),
 ('PESSOA',1,7,'nome_mae','Qual é o nome da sua mãe, se souber?','TEXT',false,null);
CREATE TABLE app_private.acs_field_drafts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,municipio_id uuid NOT NULL REFERENCES public.municipios,
 microarea_id uuid NOT NULL,assignment_id uuid NOT NULL,map_version_id uuid NOT NULL,
 lot_id uuid NOT NULL,building_id uuid NOT NULL,client_uuid uuid NOT NULL,
 flow text NOT NULL CHECK(flow IN ('DOMICILIO','FAMILIA','PESSOA')),revision integer NOT NULL DEFAULT 1,
 status text NOT NULL DEFAULT 'RASCUNHO' CHECK(status IN ('RASCUNHO','ABANDONADO','EFETIVADO')),
 answers jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(answers)='object' AND octet_length(answers::text)<=32768),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 UNIQUE(actor_uid,client_uuid),
 FOREIGN KEY(municipality_id,microarea_id) REFERENCES public.health_microareas(municipality_id,id),
 FOREIGN KEY(municipio_id,lot_id) REFERENCES public.municipal_lots(municipio_id,id),
 FOREIGN KEY(municipio_id,building_id) REFERENCES public.municipal_buildings(municipio_id,id)
);
CREATE INDEX acs_field_drafts_owner_idx ON app_private.acs_field_drafts(actor_uid,municipality_id,microarea_id,updated_at DESC);
CREATE TABLE app_private.acs_field_draft_events(
 draft_id uuid NOT NULL REFERENCES app_private.acs_field_drafts(id),operation_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('INICIO','RESPOSTA','ABANDONO','EFETIVACAO')),
 question_key text,version integer NOT NULL,occurred_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(draft_id,operation_id),UNIQUE(draft_id,version)
);
ALTER TABLE app_private.acs_field_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.acs_field_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.acs_field_draft_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_field_questions,app_private.acs_field_drafts,app_private.acs_field_draft_events FROM PUBLIC,anon,authenticated,service_role;

-- Resolve o contexto atual por sessão, sem confiar em município fornecido.
CREATE FUNCTION app_private.health_acs_assert_building(p_lot uuid,p_building uuid,p_map uuid DEFAULT NULL)
RETURNS record LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL OR (p_map IS NOT NULL AND p_map<>c.map_version_id) THEN
   RAISE EXCEPTION 'Mapa operacional mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.health_microarea_lot_links l
 JOIN public.municipal_building_lot_links b ON (b.municipio_id,b.municipal_lot_id)=(l.municipio_id,l.municipal_lot_id)
 WHERE l.municipio_id=c.municipio_id AND l.municipality_id=c.municipality_id AND l.microarea_id=c.microarea_id
 AND l.municipal_lot_id=p_lot AND b.municipal_building_id=p_building) OR
 territorio_previa.avaliar_uso_acs_edificacao(c.municipio_id,p_building) IS DISTINCT FROM 'RESIDENCIAL_POTENCIAL' THEN
   RAISE EXCEPTION 'Edificação indisponível para cadastro nesta área.' USING ERRCODE='42501'; END IF;
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_assert_building(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_get_draft(p_id uuid,p_lock boolean DEFAULT false)
RETURNS app_private.acs_field_drafts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;c record;
BEGIN
 IF p_lock THEN SELECT * INTO d FROM app_private.acs_field_drafts WHERE id=p_id AND actor_uid=auth.uid() FOR UPDATE;
 ELSE SELECT * INTO d FROM app_private.acs_field_drafts WHERE id=p_id AND actor_uid=auth.uid(); END IF;
 IF NOT FOUND OR d.status<>'RASCUNHO' OR d.expires_at<=now() THEN
   RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(d.lot_id,d.building_id)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF (d.municipality_id,d.municipio_id,d.microarea_id,d.assignment_id) IS DISTINCT FROM
    (c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id) THEN
   RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501'; END IF;
 RETURN d;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_get_draft(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_draft_projection(d app_private.acs_field_drafts)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',d.id,'flow',d.flow,'revision',d.revision,'version',d.version,'status',d.status,
 'lot_id',d.lot_id,'building_id',d.building_id,'expires_at',d.expires_at,'answers',d.answers,
 'questions',(SELECT jsonb_agg(jsonb_build_object('key',q.key,'prompt',q.prompt,'kind',q.kind,'required',q.required,'options',q.options) ORDER BY q.step)
 FROM app_private.acs_field_questions q WHERE q.flow=d.flow AND q.revision=d.revision),
 'ready',NOT EXISTS(SELECT 1 FROM app_private.acs_field_questions q WHERE q.flow=d.flow AND q.revision=d.revision AND q.required
 AND (NOT (d.answers ? q.key) OR d.answers->q.key='null'::jsonb)))
$$;
REVOKE ALL ON FUNCTION app_private.health_acs_draft_projection(app_private.acs_field_drafts) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_start_draft(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid)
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
  IF (d.lot_id,d.building_id,d.assignment_id) IS DISTINCT FROM (p_lot,p_building,c.assignment_id) THEN
    RAISE EXCEPTION 'Operação já utilizada em outro contexto.' USING ERRCODE='40001'; END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END $$;
CREATE FUNCTION app_private.health_acs_read_draft(p_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app_private.health_acs_draft_projection(app_private.health_acs_get_draft(p_id,false))
$$;

CREATE FUNCTION app_private.health_acs_list_drafts()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; result jsonb;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC),'[]') INTO result FROM
 (SELECT d.id,d.lot_id,d.building_id,d.flow,d.version,d.updated_at,d.expires_at FROM app_private.acs_field_drafts d
 JOIN public.health_microarea_lot_links l ON (l.municipio_id,l.municipality_id,l.microarea_id,l.municipal_lot_id)=(d.municipio_id,d.municipality_id,d.microarea_id,d.lot_id)
 JOIN public.municipal_building_lot_links b ON (b.municipio_id,b.municipal_lot_id,b.municipal_building_id)=(d.municipio_id,d.lot_id,d.building_id)
 WHERE d.actor_uid=auth.uid() AND d.municipality_id=c.municipality_id AND d.municipio_id=c.municipio_id
 AND d.assignment_id=c.assignment_id AND d.microarea_id=c.microarea_id AND d.status='RASCUNHO' AND d.expires_at>now()
 AND c.map_version_id IS NOT NULL AND territorio_previa.avaliar_uso_acs_edificacao(d.municipio_id,d.building_id)='RESIDENCIAL_POTENCIAL'
 ORDER BY d.updated_at DESC LIMIT 100) x;
 RETURN result;
END $$;

CREATE FUNCTION app_private.health_acs_answer_draft(p_id uuid,p_expected integer,p_operation uuid,p_key text,p_answer jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;q app_private.acs_field_questions;e app_private.acs_field_draft_events;v text;
BEGIN
 d:=app_private.health_acs_get_draft(p_id,true);
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Identificador de operação obrigatório.' USING ERRCODE='22023'; END IF;
 SELECT * INTO e FROM app_private.acs_field_draft_events WHERE draft_id=d.id AND operation_id=p_operation;
 IF FOUND THEN
  IF e.action='RESPOSTA' AND e.question_key=p_key AND e.version=p_expected+1 THEN RETURN app_private.health_acs_draft_projection(d); END IF;
  RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001'; END IF;
 IF p_expected IS DISTINCT FROM d.version THEN RAISE EXCEPTION 'Rascunho alterado. Reabra antes de continuar.' USING ERRCODE='40001'; END IF;
 SELECT * INTO q FROM app_private.acs_field_questions WHERE flow=d.flow AND revision=d.revision AND key=p_key;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pergunta não pertence à jornada.' USING ERRCODE='22023'; END IF;
 IF p_answer IS NULL OR p_answer='null'::jsonb THEN
  IF q.required THEN RAISE EXCEPTION 'Resposta necessária.' USING ERRCODE='22023'; END IF;
  p_answer:='null'::jsonb;
 ELSE
  IF octet_length(p_answer::text)>2000 THEN RAISE EXCEPTION 'Resposta muito longa.' USING ERRCODE='22023'; END IF;
  v:=p_answer#>>'{}';
  IF q.kind='INTEGER' THEN
   IF jsonb_typeof(p_answer)<>'number' OR v!~'^[0-9]{1,3}$' OR v::integer NOT BETWEEN 1 AND 999 THEN RAISE EXCEPTION 'Número inteiro de 1 a 999 necessário.' USING ERRCODE='22023'; END IF;
  ELSE
   IF jsonb_typeof(p_answer)<>'string' OR nullif(btrim(v),'') IS NULL THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023'; END IF;
   v:=btrim(v);
   IF q.kind='SELECT' AND NOT(q.options ? v) THEN RAISE EXCEPTION 'Escolha uma opção disponível.' USING ERRCODE='22023'; END IF;
   IF q.kind='DATE' THEN
    IF v!~'^\d{4}-\d{2}-\d{2}$' OR v::date>current_date THEN RAISE EXCEPTION 'Data inválida.' USING ERRCODE='22023'; END IF; END IF;
   IF q.kind IN ('CPF','CNS') THEN v:=app_private.health_acs_normalize_id(q.kind,v); END IF;
   p_answer:=to_jsonb(v);
  END IF;
 END IF;
 UPDATE app_private.acs_field_drafts SET answers=jsonb_set(answers,ARRAY[p_key],p_answer),version=version+1,updated_at=now()
 WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,question_key,version) VALUES(d.id,p_operation,'RESPOSTA',p_key,d.version);
 RETURN app_private.health_acs_draft_projection(d);
END $$;
CREATE FUNCTION app_private.health_acs_abandon_draft(p_id uuid,p_expected integer,p_operation uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;
BEGIN
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória.' USING ERRCODE='22023'; END IF;
 -- Repetição de um abandono confirmado não retorna informação pessoal.
 IF EXISTS(SELECT 1 FROM app_private.acs_field_drafts x JOIN app_private.acs_field_draft_events e ON e.draft_id=x.id
 WHERE x.id=p_id AND x.actor_uid=auth.uid() AND x.status='ABANDONADO' AND e.action='ABANDONO' AND e.operation_id=p_operation) THEN RETURN; END IF;
 d:=app_private.health_acs_get_draft(p_id,true);
 IF p_expected IS DISTINCT FROM d.version THEN RAISE EXCEPTION 'Rascunho alterado.' USING ERRCODE='40001'; END IF;
 UPDATE app_private.acs_field_drafts SET status='ABANDONADO',answers='{}',version=version+1,updated_at=now() WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'ABANDONO',d.version);
END $$;

-- RPCs estreitas; nenhuma tabela privada exposta, nenhuma mutação oficial.
DO $$DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['health_acs_start_draft(uuid,uuid,uuid,uuid)','health_acs_read_draft(uuid)','health_acs_list_drafts()','health_acs_answer_draft(uuid,integer,uuid,text,jsonb)','health_acs_abandon_draft(uuid,integer,uuid)'] LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION app_private.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 EXECUTE 'GRANT EXECUTE ON FUNCTION app_private.'||f||' TO authenticated';
 END LOOP; END$$;
CREATE FUNCTION public.health_acs_start_draft(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_start_draft(p_operation,p_lot,p_building,p_map)$$;
CREATE FUNCTION public.health_acs_read_draft(p_id uuid) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_read_draft(p_id)$$;
CREATE FUNCTION public.health_acs_list_drafts() RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_list_drafts()$$;
CREATE FUNCTION public.health_acs_answer_draft(p_id uuid,p_expected integer,p_operation uuid,p_key text,p_answer jsonb) RETURNS jsonb
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_answer_draft(p_id,p_expected,p_operation,p_key,p_answer)$$;
CREATE FUNCTION public.health_acs_abandon_draft(p_id uuid,p_expected integer,p_operation uuid) RETURNS void
 LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_abandon_draft(p_id,p_expected,p_operation)$$;
DO $$DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['health_acs_start_draft(uuid,uuid,uuid,uuid)','health_acs_read_draft(uuid)','health_acs_list_drafts()','health_acs_answer_draft(uuid,integer,uuid,text,jsonb)','health_acs_abandon_draft(uuid,integer,uuid)'] LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||f||' TO authenticated';
 END LOOP; END$$;
COMMIT;
