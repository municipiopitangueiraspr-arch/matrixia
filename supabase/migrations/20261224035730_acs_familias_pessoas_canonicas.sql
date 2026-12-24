-- Fase 6B: família e pessoa no cadastro municipal compartilhado.
BEGIN;
ALTER TABLE public.census_families
 ADD COLUMN canonical_municipality_id uuid REFERENCES public.municipalities(id),
 ADD COLUMN declared_members integer CHECK(declared_members BETWEEN 1 AND 999),
 ADD COLUMN resides_since date,
 ADD CONSTRAINT census_families_canonical_shape CHECK(canonical_municipality_id IS NULL OR(declared_members IS NOT NULL AND resides_since IS NOT NULL));
CREATE UNIQUE INDEX census_families_canonical_reference_uq ON public.census_families(household_id,lower(btrim(family_reference))) WHERE active AND canonical_municipality_id IS NOT NULL;
ALTER TABLE public.census_family_members ALTER COLUMN citizen_id DROP NOT NULL,
 ADD COLUMN canonical_municipality_id uuid REFERENCES public.municipalities(id),
 ADD CONSTRAINT census_family_members_canonical_shape CHECK((canonical_municipality_id IS NULL AND citizen_id IS NOT NULL) OR
 (canonical_municipality_id IS NOT NULL AND citizen_id IS NULL AND pessoa_id IS NOT NULL));
CREATE UNIQUE INDEX census_family_members_canonical_active_person_uq ON public.census_family_members(pessoa_id) WHERE canonical_municipality_id IS NOT NULL AND valid_until IS NULL;
CREATE INDEX census_family_members_canonical_family_idx ON public.census_family_members(family_id) WHERE canonical_municipality_id IS NOT NULL AND valid_until IS NULL;

ALTER TABLE public.census_families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.census_family_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY acs_family_rpc_only ON public.census_families AS RESTRICTIVE FOR ALL TO authenticated
 USING(canonical_municipality_id IS NULL AND NOT app_private.health_acs_field_profile()) WITH CHECK(canonical_municipality_id IS NULL AND NOT app_private.health_acs_field_profile());
CREATE POLICY acs_member_rpc_only ON public.census_family_members AS RESTRICTIVE FOR ALL TO authenticated
 USING(canonical_municipality_id IS NULL AND NOT app_private.health_acs_field_profile()) WITH CHECK(canonical_municipality_id IS NULL AND NOT app_private.health_acs_field_profile());

CREATE FUNCTION app_private.health_acs_family_context(p_family uuid,p_lock boolean DEFAULT false)
RETURNS public.census_families LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;h public.census_households;
BEGIN
 IF p_lock THEN SELECT * INTO f FROM public.census_families WHERE id=p_family AND canonical_municipality_id IS NOT NULL AND active FOR UPDATE;
 ELSE SELECT * INTO f FROM public.census_families WHERE id=p_family AND canonical_municipality_id IS NOT NULL AND active; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='42501'; END IF;
 h:=app_private.health_acs_household_context(f.household_id,false);
 IF f.canonical_municipality_id IS DISTINCT FROM h.canonical_municipality_id THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='42501'; END IF;
 RETURN f;
END$$;
REVOKE ALL ON FUNCTION app_private.health_acs_family_context(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_guard_canonical_family()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.canonical_municipality_id IS NOT NULL THEN RAISE EXCEPTION 'Família canônica não pode ser apagada.' USING ERRCODE='23514';END IF;RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND OLD.canonical_municipality_id IS DISTINCT FROM NEW.canonical_municipality_id THEN RAISE EXCEPTION 'Conversão exige revisão própria.' USING ERRCODE='23514';END IF;
 IF NEW.canonical_municipality_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.census_households h WHERE h.id=NEW.household_id AND h.canonical_municipality_id IS NOT NULL) THEN RAISE EXCEPTION 'Família legada não pode ser criada em domicílio canônico.' USING ERRCODE='23514';END IF; RETURN NEW;
 END IF;
 h:=app_private.health_acs_household_context(NEW.household_id,false);
 IF NEW.canonical_municipality_id IS DISTINCT FROM h.canonical_municipality_id OR NEW.resides_since>current_date OR length(btrim(NEW.family_reference)) NOT BETWEEN 1 AND 100
 OR (TG_OP='UPDATE' AND(NEW.household_id IS DISTINCT FROM OLD.household_id OR NEW.active IS DISTINCT FROM OLD.active OR NEW.version<>OLD.version+1))
 THEN RAISE EXCEPTION 'Família incompatível com o contexto.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER acs_canonical_family_guard BEFORE INSERT OR UPDATE OR DELETE ON public.census_families FOR EACH ROW EXECUTE FUNCTION app_private.acs_guard_canonical_family();
REVOKE ALL ON FUNCTION app_private.acs_guard_canonical_family() FROM PUBLIC,anon,authenticated,service_role;

-- Ramo legado conserva o guard original. As linhas novas nunca criam cidadão
-- duplicado, e o ramo próprio valida pessoa, território, vínculo e catálogo.
DROP TRIGGER census_family_members_guard ON public.census_family_members;
CREATE TRIGGER census_family_members_guard_insert BEFORE INSERT ON public.census_family_members FOR EACH ROW WHEN(NEW.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_family_members_guard();
CREATE TRIGGER census_family_members_guard_update BEFORE UPDATE ON public.census_family_members FOR EACH ROW WHEN(NEW.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_family_members_guard();
CREATE TRIGGER census_family_members_guard_delete BEFORE DELETE ON public.census_family_members FOR EACH ROW WHEN(OLD.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_family_members_guard();
CREATE FUNCTION app_private.acs_guard_canonical_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;
BEGIN
 IF TG_OP='DELETE' THEN IF OLD.canonical_municipality_id IS NOT NULL THEN RAISE EXCEPTION 'Vínculo histórico não pode ser apagado.' USING ERRCODE='23514';END IF;RETURN OLD;END IF;
 IF TG_OP='UPDATE' AND OLD.canonical_municipality_id IS DISTINCT FROM NEW.canonical_municipality_id THEN RAISE EXCEPTION 'Conversão exige revisão própria.' USING ERRCODE='23514';END IF;
 IF NEW.canonical_municipality_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.census_families f WHERE f.id=NEW.family_id AND f.canonical_municipality_id IS NOT NULL) THEN RAISE EXCEPTION 'Vínculo legado em família canônica não permitido.' USING ERRCODE='23514';END IF;RETURN NEW;
 END IF;
 f:=app_private.health_acs_family_context(NEW.family_id,false);
 IF NEW.canonical_municipality_id IS DISTINCT FROM f.canonical_municipality_id OR NOT EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=NEW.pessoa_id AND p.municipio_id=f.canonical_municipality_id AND p.situacao_cadastral='ativa')
 THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.census_family_relationship_catalog r WHERE r.code=NEW.relationship_code AND r.active AND current_date BETWEEN r.valid_from AND coalesce(r.valid_until,current_date))
 OR NEW.is_responsible IS DISTINCT FROM(NEW.relationship_code='RESPONSIBLE') OR NEW.valid_from>current_date
 THEN RAISE EXCEPTION 'Parentesco ou vigência inválidos.' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' THEN
  -- Fase de transferências introduzirá encerramento de vínculo autorizado.
  RAISE EXCEPTION 'Alteração de vínculo exige jornada de movimento.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM public.census_family_members m WHERE m.pessoa_id=NEW.pessoa_id AND m.valid_until IS NULL)
 THEN RAISE EXCEPTION 'Identidade precisa de revisão de vínculo.' USING ERRCODE='23514';END IF;
 RETURN NEW;
END$$;
CREATE TRIGGER acs_canonical_member_guard BEFORE INSERT OR UPDATE OR DELETE ON public.census_family_members FOR EACH ROW EXECUTE FUNCTION app_private.acs_guard_canonical_member();
REVOKE ALL ON FUNCTION app_private.acs_guard_canonical_member() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_audit_family_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
 VALUES(NEW.canonical_municipality_id,auth.uid(),CASE WHEN TG_TABLE_NAME='census_families' THEN 'FAMILIA' ELSE 'MEMBRO' END,NEW.id,TG_OP,
 CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END,to_jsonb(NEW));RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_audit_family_member() FROM PUBLIC,anon,authenticated,service_role;
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['census_families','census_family_members'] LOOP
  EXECUTE format('DROP TRIGGER %I ON public.%I',t||'_population_history',t);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT ON public.%I FOR EACH ROW WHEN(NEW.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_record_population_history()',t||'_population_history_insert',t);
  EXECUTE format('CREATE TRIGGER %I AFTER UPDATE ON public.%I FOR EACH ROW WHEN(NEW.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_record_population_history()',t||'_population_history_update',t);
  EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON public.%I FOR EACH ROW WHEN(OLD.canonical_municipality_id IS NULL) EXECUTE FUNCTION public.census_record_population_history()',t||'_population_history_delete',t);
  EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW WHEN(NEW.canonical_municipality_id IS NOT NULL) EXECUTE FUNCTION app_private.acs_audit_family_member()',t||'_canonical_audit',t);
 END LOOP;
END$$;

-- Revisões de identidade são privadas, sem retornar candidato externo ao
-- solicitante. Sem documento não se fabrica número ou cadastro definitivo.
CREATE TABLE app_private.acs_identity_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 family_id uuid NOT NULL REFERENCES public.census_families(id),actor_uid uuid NOT NULL REFERENCES auth.users,
 reason text NOT NULL CHECK(reason IN ('SEM_DOCUMENTO','CONFLITO','VINCULO_EXISTENTE','DADOS_DIVERGENTES')),
 submitted jsonb NOT NULL,status text NOT NULL DEFAULT 'PENDENTE' CHECK(status IN ('PENDENTE','RESOLVIDA','REJEITADA')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_private.acs_identity_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_identity_reviews FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE app_private.acs_field_drafts ADD COLUMN family_id uuid REFERENCES public.census_families,
 ADD COLUMN family_expected_version integer,ADD COLUMN member_id uuid REFERENCES public.census_family_members,
 ADD COLUMN person_expected_version integer,ADD COLUMN committed_kind text,
 ADD CONSTRAINT acs_draft_family_pair CHECK((family_id IS NULL)=(family_expected_version IS NULL)),
 ADD CONSTRAINT acs_draft_member_pair CHECK((member_id IS NULL)=(person_expected_version IS NULL));

CREATE OR REPLACE FUNCTION app_private.health_acs_get_draft(p_id uuid,p_lock boolean DEFAULT false)
RETURNS app_private.acs_field_drafts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;c record;h public.census_households;f public.census_families;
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
 IF d.household_id IS NOT NULL THEN
  h:=app_private.health_acs_household_context(d.household_id,false);
  IF (h.municipal_lot_id,h.municipal_building_id) IS DISTINCT FROM(d.lot_id,d.building_id) THEN RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,false);
  IF f.household_id IS DISTINCT FROM d.household_id THEN RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF d.member_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id
 WHERE m.id=d.member_id AND m.family_id=d.family_id AND m.canonical_municipality_id=d.municipality_id AND m.valid_until IS NULL AND p.situacao_cadastral='ativa') THEN
  RAISE EXCEPTION 'Rascunho indisponível.' USING ERRCODE='42501';END IF;
 RETURN d;
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_get_draft(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;


INSERT INTO app_private.acs_field_questions(flow,revision,step,key,prompt,kind,required,options) VALUES
 ('FAMILIA',2,1,'referencia','Como você identifica esta família?','TEXT',true,null),
 ('FAMILIA',2,2,'integrantes','Quantas pessoas fazem parte desta família?','INTEGER',true,null),
 ('FAMILIA',2,3,'desde','Desde que dia a família mora neste domicílio?','DATE',true,null),
 ('PESSOA',2,1,'nome','Qual é o nome completo da pessoa?','TEXT',true,null),
 ('PESSOA',2,2,'nome_social','A pessoa gostaria de informar um nome social?','TEXT',false,null),
 ('PESSOA',2,3,'nascimento','Em que dia ela nasceu?','DATE',true,null),
 ('PESSOA',2,4,'sexo','Qual sexo consta no documento?','SELECT',true,'["M","F","O"]'),
 ('PESSOA',2,5,'cpf','Qual é o CPF, se disponível?','CPF',false,null),
 ('PESSOA',2,6,'cns','Qual é o número do Cartão SUS, se disponível?','CNS',false,null),
 ('PESSOA',2,7,'nome_mae','Qual é o nome da mãe, se souber?','TEXT',false,null),
 ('PESSOA',2,8,'parentesco','Qual é o vínculo com a pessoa responsável pela família?','SELECT',true,'["RESPONSIBLE","SPOUSE","CHILD","PARENT","MEMBER","OTHER"]'),
 ('PESSOA',2,9,'motivo','Se estiver atualizando informação pessoal, qual é o motivo da correção?','TEXT',false,null);

-- O campo ID da família nunca é selecionado por busca global. A sessão
-- autoriza o domicílio e a família independentemente do parâmetro do cliente.
CREATE FUNCTION app_private.health_acs_open_family_person(p_operation uuid,p_household uuid,p_family uuid,p_member uuid,p_flow text,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;f public.census_families;m public.census_family_members;p public.pessoas;c record;d app_private.acs_field_drafts;a jsonb:='{}';
BEGIN
 IF p_operation IS NULL OR p_map IS NULL OR p_flow NOT IN ('FAMILIA','PESSOA') OR (p_flow='PESSOA' AND p_family IS NULL) OR(p_flow='FAMILIA' AND p_member IS NOT NULL) THEN RAISE EXCEPTION 'Contexto incompleto.' USING ERRCODE='22023'; END IF;
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT * INTO c FROM app_private.health_acs_assert_building(h.municipal_lot_id,h.municipal_building_id,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 IF p_family IS NOT NULL THEN
  f:=app_private.health_acs_family_context(p_family,false);
  IF f.household_id IS DISTINCT FROM h.id THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='42501';END IF;
 END IF;
 IF p_flow='FAMILIA' AND p_family IS NOT NULL THEN a:=jsonb_build_object('referencia',f.family_reference,'integrantes',f.declared_members,'desde',f.resides_since);END IF;
 IF p_member IS NOT NULL THEN
  SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND family_id=f.id AND canonical_municipality_id=c.municipality_id AND valid_until IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Membro indisponível.' USING ERRCODE='42501';END IF;
  SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=c.municipality_id AND situacao_cadastral='ativa';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa indisponível.' USING ERRCODE='42501';END IF;
  a:=jsonb_build_object('nome',p.nome_completo,'nome_social',p.nome_social,'nascimento',p.data_nascimento,'sexo',p.sexo_codigo,'nome_mae',p.nome_mae,'parentesco',m.relationship_code,'cpf',null,'cns',null);
 END IF;
 INSERT INTO app_private.acs_field_drafts(actor_uid,municipality_id,municipio_id,microarea_id,assignment_id,map_version_id,lot_id,building_id,client_uuid,flow,revision,household_id,household_expected_version,family_id,family_expected_version,member_id,person_expected_version,answers)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,c.microarea_id,c.assignment_id,c.map_version_id,h.municipal_lot_id,h.municipal_building_id,p_operation,p_flow,2,h.id,h.version,p_family,f.version,p_member,p.version,a)
 ON CONFLICT(actor_uid,client_uuid) DO NOTHING RETURNING * INTO d;
 IF FOUND THEN INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'INICIO',1);
 ELSE SELECT * INTO d FROM app_private.acs_field_drafts WHERE actor_uid=auth.uid() AND client_uuid=p_operation;
  IF (d.flow,d.household_id,d.family_id,d.member_id) IS DISTINCT FROM (p_flow,p_household,p_family,p_member) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
  d:=app_private.health_acs_get_draft(d.id,false);
 END IF;
 RETURN app_private.health_acs_draft_projection(d);
END$$;

CREATE FUNCTION app_private.health_acs_list_families(p_household uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;r jsonb;
BEGIN
 h:=app_private.health_acs_household_context(p_household,false);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'reference',f.family_reference,'declared_members',f.declared_members,'version',f.version,
 'members',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'person_id',p.id,'name',p.nome_completo,'relationship',m.relationship_code,'responsible',m.is_responsible) ORDER BY m.is_responsible DESC,p.nome_completo),'[]')
 FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=h.canonical_municipality_id AND p.situacao_cadastral='ativa'
 WHERE m.family_id=f.id AND m.canonical_municipality_id=h.canonical_municipality_id AND m.valid_until IS NULL),
 'pending_reviews',(SELECT count(*) FROM app_private.acs_identity_reviews r WHERE r.family_id=f.id AND r.actor_uid=auth.uid() AND r.status='PENDENTE')) ORDER BY f.family_reference),'[]') INTO r
 FROM public.census_families f WHERE f.household_id=h.id AND f.canonical_municipality_id=h.canonical_municipality_id AND f.active;
 RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_commit_family_person(p_id uuid,p_expected integer,p_operation uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d app_private.acs_field_drafts;h public.census_households;f public.census_families;m public.census_family_members;p public.pessoas;
 a jsonb;identity record;review_reason text;rid uuid;entity_id uuid;entity_kind text;v integer:=1;cpf text;cns text;
BEGIN
 IF p_operation IS NULL THEN RAISE EXCEPTION 'Operação obrigatória.' USING ERRCODE='22023';END IF;
 SELECT x.* INTO d FROM app_private.acs_field_drafts x JOIN app_private.acs_field_draft_events e ON e.draft_id=x.id
 WHERE x.id=p_id AND x.actor_uid=auth.uid() AND x.status='EFETIVADO' AND x.flow IN ('FAMILIA','PESSOA') AND e.action='EFETIVACAO' AND e.operation_id=p_operation;
 IF FOUND THEN
  h:=app_private.health_acs_household_context(d.household_id,false);
  IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,false);END IF;
  RETURN jsonb_build_object('id',d.committed_entity_id,'version',d.version,'status',CASE WHEN d.committed_kind='REVISAO' THEN 'REVISAO_PENDENTE' ELSE 'EFETIVADO' END);
 END IF;
 d:=app_private.health_acs_get_draft(p_id,true);
 IF d.version IS DISTINCT FROM p_expected OR d.revision<>2 OR d.flow NOT IN ('FAMILIA','PESSOA') OR (app_private.health_acs_draft_projection(d)->>'ready')::boolean IS NOT TRUE THEN
 RAISE EXCEPTION 'Entrevista incompleta ou alterada.' USING ERRCODE='40001';END IF;
 h:=app_private.health_acs_household_context(d.household_id,true);
 IF h.version<>d.household_expected_version THEN RAISE EXCEPTION 'Domicílio alterado; reabra a entrevista.' USING ERRCODE='40001';END IF;
 a:=d.answers;
 IF d.family_id IS NOT NULL THEN f:=app_private.health_acs_family_context(d.family_id,true);
  IF f.version<>d.family_expected_version OR f.household_id<>h.id THEN RAISE EXCEPTION 'Família alterada; reabra a entrevista.' USING ERRCODE='40001';END IF;
 END IF;
 IF d.flow='FAMILIA' THEN
  IF length(btrim(a->>'referencia')) NOT BETWEEN 1 AND 100 OR (a->>'integrantes')::integer+coalesce((SELECT sum(declared_members) FROM public.census_families z WHERE z.household_id=h.id AND z.canonical_municipality_id=d.municipality_id AND z.active AND z.id IS DISTINCT FROM d.family_id),0)>h.declared_residents THEN RAISE EXCEPTION 'Revise referência e quantidade de integrantes.' USING ERRCODE='23514';END IF;
  IF d.family_id IS NULL THEN
   INSERT INTO public.census_families(household_id,family_reference,canonical_municipality_id,declared_members,resides_since,source,created_by)
   VALUES(h.id,a->>'referencia',d.municipality_id,(a->>'integrantes')::integer,(a->>'desde')::date,'matrixia_acs',auth.uid()) RETURNING * INTO f;
  ELSE
   IF (a->>'integrantes')::integer<(SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL) THEN RAISE EXCEPTION 'Quantidade menor que os vínculos ativos.' USING ERRCODE='23514';END IF;
   UPDATE public.census_families SET family_reference=a->>'referencia',declared_members=(a->>'integrantes')::integer,resides_since=(a->>'desde')::date,version=version+1,updated_at=now() WHERE id=f.id RETURNING * INTO f;
  END IF;
  entity_id:=f.id;entity_kind:='FAMILIA';v:=f.version;
 ELSE
  IF length(btrim(a->>'nome')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Nome completo necessário.' USING ERRCODE='23514';END IF;
  IF d.member_id IS NOT NULL THEN
   SELECT * INTO m FROM public.census_family_members WHERE id=d.member_id AND family_id=f.id AND valid_until IS NULL AND canonical_municipality_id=d.municipality_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo alterado.' USING ERRCODE='40001';END IF;
   SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=d.municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
   IF NOT FOUND OR p.version<>d.person_expected_version THEN RAISE EXCEPTION 'Pessoa alterada.' USING ERRCODE='40001';END IF;
   IF a->>'cpf' IS NOT NULL OR a->>'cns' IS NOT NULL OR a->>'parentesco'<>m.relationship_code THEN RAISE EXCEPTION 'Documento e vínculo exigem revisão própria.' USING ERRCODE='23514';END IF;
   IF nullif(btrim(a->>'motivo'),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo da atualização.' USING ERRCODE='23514';END IF;
   INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
   VALUES(d.municipality_id,auth.uid(),'PESSOA',p.id,'CORRECAO',to_jsonb(p),jsonb_build_object('nome',a->>'nome','nome_social',a->>'nome_social','nascimento',a->>'nascimento','sexo',a->>'sexo','nome_mae',a->>'nome_mae','motivo',a->>'motivo'));
   UPDATE public.pessoas SET nome_completo=a->>'nome',nome_social=a->>'nome_social',data_nascimento=(a->>'nascimento')::date,sexo_codigo=a->>'sexo',nome_mae=a->>'nome_mae',version=version+1,updated_at=now() WHERE id=p.id RETURNING * INTO p;
   entity_id:=m.id;entity_kind:='PESSOA';v:=p.version;
  ELSE
   IF (SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL)>=f.declared_members THEN RAISE EXCEPTION 'Atualize a quantidade de integrantes antes de incluir.' USING ERRCODE='23514';END IF;
   IF a->>'parentesco'='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Já existe responsável ativo.' USING ERRCODE='23514';END IF;
   cpf:=app_private.health_acs_normalize_id('CPF',a->>'cpf');cns:=app_private.health_acs_normalize_id('CNS',a->>'cns');
   SELECT * INTO identity FROM app_private.health_acs_resolve_identity(cpf,cns);
   IF identity.outcome='SEM_DOCUMENTO' THEN review_reason:='SEM_DOCUMENTO';
   ELSIF identity.outcome='REVISAO' THEN review_reason:='CONFLITO';
   ELSIF identity.outcome='CANDIDATO_LOCAL' THEN
    SELECT * INTO p FROM public.pessoas WHERE id=identity.pessoa_id AND municipio_id=d.municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
    IF NOT FOUND OR lower(btrim(p.nome_completo))<>lower(btrim(a->>'nome')) OR p.data_nascimento IS DISTINCT FROM(a->>'nascimento')::date OR p.sexo_codigo IS DISTINCT FROM a->>'sexo' THEN review_reason:='DADOS_DIVERGENTES';
    ELSIF EXISTS(SELECT 1 FROM public.census_family_members WHERE pessoa_id=p.id AND valid_until IS NULL) THEN review_reason:='VINCULO_EXISTENTE';END IF;
   ELSIF identity.outcome='NAO_LOCALIZADO' THEN
    -- O índice global garante conflito concorrente sem duplicata; a transação
    -- inteira é revertida se outro cadastro ganhar a corrida.
    INSERT INTO public.pessoas(municipio_id,nome_completo,nome_social,data_nascimento,sexo_codigo,nome_mae,origem_cadastro)
    VALUES(d.municipality_id,a->>'nome',a->>'nome_social',(a->>'nascimento')::date,a->>'sexo',a->>'nome_mae','matrixia_acs') RETURNING * INTO p;
    IF cpf IS NOT NULL THEN INSERT INTO public.pessoa_identificadores(pessoa_id,tipo,valor,valor_hash,fonte,situacao) VALUES(p.id,'CPF',cpf,encode(extensions.digest(cpf,'sha256'),'hex'),'matrixia_acs','ativo');END IF;
    IF cns IS NOT NULL THEN INSERT INTO public.pessoa_identificadores(pessoa_id,tipo,valor,valor_hash,fonte,situacao) VALUES(p.id,'CNS',cns,encode(extensions.digest(cns,'sha256'),'hex'),'matrixia_acs','ativo');END IF;
    INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data) VALUES(d.municipality_id,auth.uid(),'PESSOA',p.id,'INSERT',to_jsonb(p));
   ELSE review_reason:='CONFLITO';END IF;
   IF review_reason IS NOT NULL THEN
    INSERT INTO app_private.acs_identity_reviews(municipality_id,family_id,actor_uid,reason,submitted) VALUES(d.municipality_id,f.id,auth.uid(),review_reason,a) RETURNING id INTO rid;
    entity_kind:='REVISAO';entity_id:=rid;
   ELSE
    INSERT INTO public.census_family_members(family_id,pessoa_id,canonical_municipality_id,relationship_code,is_responsible,created_by)
    VALUES(f.id,p.id,d.municipality_id,a->>'parentesco',a->>'parentesco'='RESPONSIBLE',auth.uid()) RETURNING * INTO m;
    entity_kind:='PESSOA';entity_id:=m.id;v:=p.version;
   END IF;
  END IF;
 END IF;
 UPDATE app_private.acs_field_drafts SET status='EFETIVADO',committed_entity_id=entity_id,committed_kind=entity_kind,answers='{}',version=version+1,updated_at=now() WHERE id=d.id RETURNING * INTO d;
 INSERT INTO app_private.acs_field_draft_events(draft_id,operation_id,action,version) VALUES(d.id,p_operation,'EFETIVACAO',d.version);
 RETURN jsonb_build_object('id',entity_id,'version',v,'status',CASE WHEN entity_kind='REVISAO' THEN 'REVISAO_PENDENTE' ELSE 'EFETIVADO' END);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Cadastro ou vínculo em conflito. Reabra e encaminhe para revisão.' USING ERRCODE='23505';
END$$;

DO $$DECLARE f text;BEGIN FOREACH f IN ARRAY ARRAY['health_acs_open_family_person(uuid,uuid,uuid,uuid,text,uuid)','health_acs_list_families(uuid)','health_acs_commit_family_person(uuid,integer,uuid)'] LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION app_private.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 EXECUTE 'GRANT EXECUTE ON FUNCTION app_private.'||f||' TO authenticated';END LOOP;END$$;
CREATE FUNCTION public.health_acs_open_family_person(p_operation uuid,p_household uuid,p_family uuid,p_member uuid,p_flow text,p_map uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_open_family_person(p_operation,p_household,p_family,p_member,p_flow,p_map)$$;
CREATE FUNCTION public.health_acs_list_families(p_household uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_list_families(p_household)$$;
CREATE FUNCTION public.health_acs_commit_family_person(p_id uuid,p_expected integer,p_operation uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_commit_family_person(p_id,p_expected,p_operation)$$;
DO $$DECLARE f text;BEGIN FOREACH f IN ARRAY ARRAY['health_acs_open_family_person(uuid,uuid,uuid,uuid,text,uuid)','health_acs_list_families(uuid)','health_acs_commit_family_person(uuid,integer,uuid)'] LOOP
 EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||f||' TO authenticated';END LOOP;END$$;
COMMIT;
