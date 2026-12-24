-- Fase 6C: movimento de vínculo e relato de óbito, sem exclusão física.
BEGIN;
CREATE TABLE app_private.acs_member_movements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,member_id uuid NOT NULL REFERENCES public.census_family_members,
 source_family_id uuid NOT NULL REFERENCES public.census_families,target_family_id uuid REFERENCES public.census_families,
 replacement_member_id uuid REFERENCES public.census_family_members,kind text NOT NULL CHECK(kind IN('TRANSFERENCIA','SAIDA','OBITO')),
 target_relationship text,reported_date date NOT NULL,reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 status text NOT NULL CHECK(status IN('PENDENTE','EFETIVADO','REJEITADO')),
 decided_by uuid REFERENCES auth.users,decision_reason text,decision_operation uuid,decided_at timestamptz,
 created_at timestamptz DEFAULT now(),UNIQUE(actor_uid,operation_id)
);
CREATE UNIQUE INDEX acs_one_pending_death ON app_private.acs_member_movements(member_id) WHERE kind='OBITO' AND status='PENDENTE';
ALTER TABLE app_private.acs_member_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_member_movements FROM PUBLIC,anon,authenticated,service_role;

-- Permissões transacionais de uma única linha. Cliente não pode criar
-- permissões por GUC nem chamar a função interna de encerramento.
CREATE TABLE app_private.acs_member_permits(
 tx bigint NOT NULL,actor_uid uuid NOT NULL,member_id uuid NOT NULL,operation text NOT NULL CHECK(operation IN('CLOSE','INSERT')),
 family_id uuid NOT NULL,pessoa_id uuid NOT NULL,municipality_id uuid NOT NULL,PRIMARY KEY(tx,actor_uid,member_id,operation)
);
ALTER TABLE app_private.acs_member_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_member_permits FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION app_private.acs_guard_canonical_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;permit boolean:=false;h public.census_households;
BEGIN
 IF TG_OP='DELETE' THEN IF OLD.canonical_municipality_id IS NOT NULL THEN RAISE EXCEPTION 'Vínculo histórico não pode ser apagado.' USING ERRCODE='23514';END IF;RETURN OLD;END IF;
 IF TG_OP='UPDATE' AND OLD.canonical_municipality_id IS DISTINCT FROM NEW.canonical_municipality_id THEN RAISE EXCEPTION 'Conversão exige revisão própria.' USING ERRCODE='23514';END IF;
 IF NEW.canonical_municipality_id IS NULL THEN
 IF EXISTS(SELECT 1 FROM public.census_families f WHERE f.id=NEW.family_id AND f.canonical_municipality_id IS NOT NULL) THEN RAISE EXCEPTION 'Vínculo legado em família canônica não permitido.' USING ERRCODE='23514';END IF;RETURN NEW;
 END IF;
 DELETE FROM app_private.acs_member_permits x WHERE x.tx=txid_current() AND x.actor_uid=auth.uid() AND x.member_id=NEW.id
 AND x.operation=CASE WHEN TG_OP='UPDATE' THEN 'CLOSE' ELSE 'INSERT' END AND x.family_id=NEW.family_id AND x.pessoa_id=NEW.pessoa_id AND x.municipality_id=NEW.canonical_municipality_id;
 permit:=FOUND;
 IF permit THEN
  SELECT * INTO f FROM public.census_families WHERE id=NEW.family_id AND active AND canonical_municipality_id=NEW.canonical_municipality_id;
  SELECT * INTO h FROM public.census_households WHERE id=f.household_id AND active AND canonical_municipality_id=NEW.canonical_municipality_id;
  IF f.id IS NULL OR h.id IS NULL OR NOT app_private.health_catalog_scope(NEW.canonical_municipality_id) THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 ELSE f:=app_private.health_acs_family_context(NEW.family_id,false); END IF;
 IF NEW.canonical_municipality_id IS DISTINCT FROM f.canonical_municipality_id OR NOT EXISTS(SELECT 1 FROM public.pessoas p WHERE p.id=NEW.pessoa_id AND p.municipio_id=f.canonical_municipality_id AND p.situacao_cadastral='ativa') THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 IF TG_OP='UPDATE' THEN
  IF NOT permit OR OLD.valid_until IS NOT NULL OR NEW.valid_until IS NULL OR NEW.valid_until<OLD.valid_from OR NEW.valid_until>current_date OR (to_jsonb(OLD)-'valid_until') IS DISTINCT FROM(to_jsonb(NEW)-'valid_until')
  THEN RAISE EXCEPTION 'Alteração de vínculo exige jornada de movimento.' USING ERRCODE='23514'; END IF;RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.census_family_relationship_catalog r WHERE r.code=NEW.relationship_code AND r.active AND current_date BETWEEN r.valid_from AND coalesce(r.valid_until,current_date))
 OR NEW.is_responsible IS DISTINCT FROM(NEW.relationship_code='RESPONSIBLE') OR NEW.valid_from>current_date THEN RAISE EXCEPTION 'Parentesco ou vigência inválidos.' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM public.census_family_members m WHERE m.pessoa_id=NEW.pessoa_id AND m.valid_until IS NULL) THEN RAISE EXCEPTION 'Identidade precisa de revisão de vínculo.' USING ERRCODE='23514';END IF;
 RETURN NEW;
END$$;

CREATE FUNCTION app_private.acs_close_member(m public.census_family_members)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app_private.acs_member_permits VALUES(txid_current(),auth.uid(),m.id,'CLOSE',m.family_id,m.pessoa_id,m.canonical_municipality_id);
 UPDATE public.census_family_members SET valid_until=greatest(m.valid_from,app_private.health_catalog_today(m.canonical_municipality_id)) WHERE id=m.id AND valid_until IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo alterado.' USING ERRCODE='40001';END IF;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_close_member(public.census_family_members) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_insert_member(p_family uuid,p_person uuid,p_municipality uuid,p_relationship text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i uuid:=gen_random_uuid();
BEGIN
 INSERT INTO app_private.acs_member_permits VALUES(txid_current(),auth.uid(),i,'INSERT',p_family,p_person,p_municipality);
 INSERT INTO public.census_family_members(id,family_id,pessoa_id,canonical_municipality_id,relationship_code,is_responsible,created_by,valid_from)
 VALUES(i,p_family,p_person,p_municipality,p_relationship,p_relationship='RESPONSIBLE',auth.uid(),app_private.health_catalog_today(p_municipality));
 RETURN i;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_insert_member(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_validate_replacement(m public.census_family_members,p_replacement uuid)
RETURNS public.census_family_members LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.census_family_members;
BEGIN
 IF m.is_responsible AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=m.family_id AND valid_until IS NULL AND id<>m.id) THEN
  SELECT * INTO r FROM public.census_family_members WHERE id=p_replacement AND id<>m.id AND family_id=m.family_id AND canonical_municipality_id=m.canonical_municipality_id AND valid_until IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escolha outro responsável ativo da família.' USING ERRCODE='23514';END IF;
 ELSIF p_replacement IS NOT NULL THEN RAISE EXCEPTION 'Substituição de responsável não aplicável.' USING ERRCODE='23514';END IF;
 RETURN r;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_validate_replacement(public.census_family_members,uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Apenas famílias da microárea, sem acesso a lista global de cadastros.
CREATE FUNCTION app_private.health_acs_move_targets(p_member uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m public.census_family_members;f public.census_families;c record;r jsonb;
BEGIN
 SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND canonical_municipality_id IS NOT NULL AND valid_until IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 f:=app_private.health_acs_family_context(m.family_id,false);
 SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.reference,x.id),'[]') INTO r FROM(
 SELECT g.id,g.family_reference AS reference,h.unit_reference AS household, l.registry_code AS lot
 FROM public.census_families g JOIN public.census_households h ON h.id=g.household_id
 JOIN public.health_microarea_lot_links a ON a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id
 JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE g.id<>f.id AND g.active AND h.active AND g.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND a.municipality_id=c.municipality_id AND a.microarea_id=c.microarea_id
 AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL'
 ORDER BY g.family_reference,g.id LIMIT 200)x;
 RETURN r;
END$$;

CREATE FUNCTION app_private.health_acs_record_movement(p_operation uuid,p_member uuid,p_kind text,p_target uuid,p_relationship text,p_replacement uuid,p_date date,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m public.census_family_members;r public.census_family_members;f public.census_families;dest public.census_families;event app_private.acs_member_movements;v uuid;today date;c record;no_date boolean:=p_date IS NULL;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();today:=app_private.health_catalog_today(c.municipality_id);
 IF p_kind<>'OBITO' AND p_date IS NULL THEN p_date:=today;END IF;
 IF p_operation IS NULL OR (p_kind IS NULL OR p_kind NOT IN('TRANSFERENCIA','SAIDA','OBITO')) OR p_date IS NULL OR p_date>today OR p_date IS DISTINCT FROM today AND p_kind<>'OBITO' OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000
 OR(p_kind='TRANSFERENCIA') IS DISTINCT FROM(p_target IS NOT NULL) OR(p_kind='TRANSFERENCIA') IS DISTINCT FROM(p_relationship IS NOT NULL)
 THEN RAISE EXCEPTION 'Movimento inválido.' USING ERRCODE='22023';END IF;
 SELECT * INTO event FROM app_private.acs_member_movements WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  IF (event.member_id,event.kind,event.target_family_id,event.target_relationship,event.replacement_member_id,event.reason) IS DISTINCT FROM(p_member,p_kind,p_target,p_relationship,p_replacement,btrim(p_reason)) OR (NOT no_date AND event.reported_date IS DISTINCT FROM p_date) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
  IF NOT app_private.health_catalog_scope(event.municipality_id) THEN RAISE EXCEPTION 'Movimento indisponível.' USING ERRCODE='42501';END IF;
  RETURN jsonb_build_object('id',event.id,'status',event.status);
 END IF;
 SELECT * INTO m FROM public.census_family_members WHERE id=p_member AND canonical_municipality_id IS NOT NULL AND valid_until IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo indisponível.' USING ERRCODE='42501';END IF;
 f:=app_private.health_acs_family_context(m.family_id,true);
 PERFORM 1 FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=f.canonical_municipality_id AND situacao_cadastral='ativa' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pessoa indisponível.' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE member_id=m.id AND kind='OBITO' AND status='PENDENTE') THEN RAISE EXCEPTION 'Há relato de óbito aguardando análise.' USING ERRCODE='23514';END IF;
 r:=app_private.acs_validate_replacement(m,p_replacement);
 IF p_kind='TRANSFERENCIA' THEN
  dest:=app_private.health_acs_family_context(p_target,true);
  IF dest.id=f.id OR dest.canonical_municipality_id<>f.canonical_municipality_id OR (SELECT count(*) FROM public.census_family_members WHERE family_id=dest.id AND valid_until IS NULL)>=dest.declared_members THEN RAISE EXCEPTION 'Destino inválido ou sem capacidade declarada.' USING ERRCODE='23514';END IF;
  IF p_relationship='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=dest.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Destino já tem responsável.' USING ERRCODE='23514';END IF;
 END IF;
 INSERT INTO app_private.acs_member_movements(operation_id,actor_uid,municipality_id,member_id,source_family_id,target_family_id,replacement_member_id,kind,target_relationship,reported_date,reason,status)
 VALUES(p_operation,auth.uid(),f.canonical_municipality_id,m.id,f.id,p_target,p_replacement,p_kind,p_relationship,p_date,btrim(p_reason),CASE WHEN p_kind='OBITO' THEN 'PENDENTE' ELSE 'EFETIVADO' END) RETURNING * INTO event;
 IF p_kind<>'OBITO' THEN
  PERFORM app_private.acs_close_member(m);
  IF r.id IS NOT NULL THEN PERFORM app_private.acs_close_member(r);PERFORM app_private.acs_insert_member(r.family_id,r.pessoa_id,r.canonical_municipality_id,'RESPONSIBLE');END IF;
  IF p_kind='TRANSFERENCIA' THEN v:=app_private.acs_insert_member(dest.id,m.pessoa_id,m.canonical_municipality_id,p_relationship);END IF;
 END IF;
 RETURN jsonb_build_object('id',event.id,'status',event.status);
END$$;

CREATE FUNCTION app_private.health_acs_my_movements()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(
 SELECT id,kind,status,created_at,decided_at FROM app_private.acs_member_movements WHERE actor_uid=auth.uid() AND municipality_id=c.municipality_id ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_manager_deaths()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF auth.uid() IS NULL OR NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at),'[]') INTO r FROM(
 SELECT e.id,e.reported_date,e.reason,e.created_at,e.status,p.nome_completo AS name FROM app_private.acs_member_movements e
 JOIN public.census_family_members m ON m.id=e.member_id AND m.canonical_municipality_id=hm
 JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=hm
 WHERE e.municipality_id=hm AND e.kind='OBITO' AND e.status='PENDENTE' ORDER BY e.created_at LIMIT 100)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_decide_death(p_id uuid,p_operation uuid,p_accept boolean,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_member_movements;m public.census_family_members;r public.census_family_members;p public.pessoas;
BEGIN
 hm:=public.health_current_municipality_id();
 IF auth.uid() IS NULL OR NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_member_movements WHERE id=p_id AND municipality_id=hm AND kind='OBITO' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Relato indisponível.' USING ERRCODE='42501';END IF;
 IF e.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Confirmação exige outro responsável.' USING ERRCODE='42501';END IF;
 IF e.status<>'PENDENTE' THEN
  IF e.decision_operation=p_operation AND e.decided_by=auth.uid() AND e.status=(CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END) AND e.decision_reason=btrim(p_reason) THEN RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
  RAISE EXCEPTION 'Relato já decidido.' USING ERRCODE='40001';
 END IF;
 IF p_accept THEN
  SELECT * INTO m FROM public.census_family_members WHERE id=e.member_id AND family_id=e.source_family_id AND canonical_municipality_id=hm AND valid_until IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vínculo alterado; revise o relato.' USING ERRCODE='40001';END IF;
  PERFORM 1 FROM public.census_families WHERE id=m.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='40001';END IF;
  SELECT * INTO p FROM public.pessoas WHERE id=m.pessoa_id AND municipio_id=hm AND situacao_cadastral='ativa' FOR UPDATE;
  IF NOT FOUND OR EXISTS(SELECT 1 FROM public.census_family_members WHERE pessoa_id=m.pessoa_id AND id<>m.id AND valid_until IS NULL) THEN RAISE EXCEPTION 'Pessoa ou vínculos precisam de revisão.' USING ERRCODE='40001';END IF;
  r:=app_private.acs_validate_replacement(m,e.replacement_member_id);
  PERFORM app_private.acs_close_member(m);
  IF r.id IS NOT NULL THEN PERFORM app_private.acs_close_member(r);PERFORM app_private.acs_insert_member(r.family_id,r.pessoa_id,hm,'RESPONSIBLE');END IF;
  INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
  VALUES(hm,auth.uid(),'PESSOA',p.id,'OBITO_CONFIRMADO',to_jsonb(p),jsonb_build_object('situacao_cadastral','falecida','data_relatada',e.reported_date,'motivo',p_reason));
  UPDATE public.pessoas SET situacao_cadastral='falecida',version=version+1,updated_at=now() WHERE id=p.id;
 END IF;
 UPDATE app_private.acs_member_movements SET status=CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END,decided_by=auth.uid(),decision_reason=btrim(p_reason),decision_operation=p_operation,decided_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;

CREATE FUNCTION public.health_acs_move_targets(p_member uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_move_targets(p_member)$$;
CREATE FUNCTION public.health_acs_record_movement(p_operation uuid,p_member uuid,p_kind text,p_target uuid,p_relationship text,p_replacement uuid,p_date date,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_record_movement(p_operation,p_member,p_kind,p_target,p_relationship,p_replacement,p_date,p_reason)$$;
CREATE FUNCTION public.health_acs_my_movements() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_my_movements()$$;
CREATE FUNCTION public.health_acs_manager_deaths() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_manager_deaths()$$;
CREATE FUNCTION public.health_acs_decide_death(p_id uuid,p_operation uuid,p_accept boolean,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_decide_death(p_id,p_operation,p_accept,p_reason)$$;
DO $$DECLARE f text;s text;BEGIN FOREACH f IN ARRAY ARRAY['health_acs_move_targets(uuid)','health_acs_record_movement(uuid,uuid,text,uuid,text,uuid,date,text)','health_acs_my_movements()','health_acs_manager_deaths()','health_acs_decide_death(uuid,uuid,boolean,text)'] LOOP
 FOREACH s IN ARRAY ARRAY['public','app_private'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION '||s||'.'||f||' FROM PUBLIC,anon,authenticated,service_role'; EXECUTE 'GRANT EXECUTE ON FUNCTION '||s||'.'||f||' TO authenticated'; END LOOP;
 END LOOP;END$$;
COMMIT;
