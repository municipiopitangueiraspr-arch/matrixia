-- Revisão institucional de identidade e transferências entre microáreas.
BEGIN;
ALTER TABLE app_private.acs_identity_reviews ADD COLUMN decided_at timestamptz,
 ADD COLUMN decided_by uuid REFERENCES auth.users,ADD COLUMN decision_reason text,ADD COLUMN decision_operation uuid,
 ADD COLUMN result_member_id uuid REFERENCES public.census_family_members;
CREATE TABLE app_private.acs_field_notifications(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 actor_uid uuid NOT NULL REFERENCES auth.users,kind text NOT NULL CHECK(kind IN('TRANSFERENCIA_ENCERRADA','IDENTIDADE_RESOLVIDA','IDENTIDADE_REJEITADA')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_private.acs_field_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_field_notifications FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_manager_identity_candidate(r app_private.acs_identity_reviews)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cpf text;cns text;ids uuid[];p public.pessoas;
BEGIN
 IF NOT app_private.health_catalog_manager() OR NOT app_private.health_catalog_scope(r.municipality_id) THEN RAISE EXCEPTION 'Revisão indisponível.' USING ERRCODE='42501';END IF;
 cpf:=app_private.health_acs_normalize_id('CPF',r.submitted->>'cpf');cns:=app_private.health_acs_normalize_id('CNS',r.submitted->>'cns');
 IF cpf IS NULL AND cns IS NULL THEN RETURN NULL;END IF;
 SELECT array_agg(DISTINCT i.pessoa_id) INTO ids FROM public.pessoa_identificadores i WHERE i.situacao='ativo'
 AND((cpf IS NOT NULL AND i.tipo='CPF' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex')) OR(cns IS NOT NULL AND i.tipo='CNS' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex')));
 IF cardinality(ids) IS DISTINCT FROM 1 THEN RETURN NULL;END IF;
 SELECT * INTO p FROM public.pessoas WHERE id=ids[1] AND municipio_id=r.municipality_id AND situacao_cadastral='ativa';
 IF NOT FOUND OR lower(btrim(p.nome_completo))<>lower(btrim(r.submitted->>'nome')) OR p.data_nascimento IS DISTINCT FROM(r.submitted->>'nascimento')::date OR p.sexo_codigo IS DISTINCT FROM r.submitted->>'sexo'
 OR(cpf IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=p.id AND i.tipo='CPF' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cpf,'sha256'),'hex')))
 OR(cns IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=p.id AND i.tipo='CNS' AND i.situacao='ativo' AND i.valor_hash=encode(extensions.digest(cns,'sha256'),'hex'))) THEN RETURN NULL;END IF;
 RETURN p.id;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_manager_identity_candidate(app_private.acs_identity_reviews) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_manager_identity_reviews()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r app_private.acs_identity_reviews;found_id uuid;m public.census_family_members;items jsonb:='[]';choices jsonb;approval text;
BEGIN
 hm:=public.health_current_municipality_id();
 IF NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 FOR r IN SELECT * FROM app_private.acs_identity_reviews WHERE municipality_id=hm AND status='PENDENTE' ORDER BY created_at LIMIT 100 LOOP
  found_id:=app_private.acs_manager_identity_candidate(r);choices:='[]';approval:='REJEITAR_OU_CORRIGIR';
  IF r.reason='SEM_DOCUMENTO' THEN approval:='PROVISORIO';
  ELSIF found_id IS NOT NULL THEN
   approval:='VINCULAR';
   SELECT * INTO m FROM public.census_family_members WHERE pessoa_id=found_id AND valid_until IS NULL AND canonical_municipality_id=hm;
   IF FOUND AND m.family_id<>r.family_id THEN
    approval:='TRANSFERIR';
    IF m.is_responsible THEN SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',p.nome_completo) ORDER BY p.nome_completo),'[]') INTO choices
     FROM public.census_family_members o JOIN public.pessoas p ON p.id=o.pessoa_id AND p.municipio_id=hm WHERE o.family_id=m.family_id AND o.id<>m.id AND o.canonical_municipality_id=hm AND o.valid_until IS NULL; END IF;
   END IF;
  END IF;
  items:=items||jsonb_build_array(jsonb_build_object('id',r.id,'name',r.submitted->>'nome','birth',r.submitted->>'nascimento','reason',r.reason,'created_at',r.created_at,'approval',approval,'replacement_options',choices));
 END LOOP;
 RETURN items;
END$$;

CREATE FUNCTION app_private.health_acs_decide_identity(p_id uuid,p_operation uuid,p_accept boolean,p_replacement uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r app_private.acs_identity_reviews;f public.census_families;origin public.census_families;h public.census_households;oldh public.census_households;
 m public.census_family_members;replacement public.census_family_members;p public.pessoas;found_id uuid;new_member uuid;
 rel text;notice_uid uuid;
BEGIN
 hm:=public.health_current_municipality_id();
 IF NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO r FROM app_private.acs_identity_reviews WHERE id=p_id AND municipality_id=hm FOR UPDATE;
 IF NOT FOUND OR r.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Revisão indisponível.' USING ERRCODE='42501';END IF;
 IF r.status<>'PENDENTE' THEN
 IF r.decision_operation=p_operation AND r.decided_by=auth.uid() AND r.decision_reason=btrim(p_reason) AND r.status=(CASE WHEN p_accept THEN 'RESOLVIDA' ELSE 'REJEITADA' END) THEN RETURN jsonb_build_object('id',r.id,'status',r.status);END IF;
 RAISE EXCEPTION 'Revisão já decidida.' USING ERRCODE='40001';END IF;
 IF p_accept THEN
  SELECT * INTO f FROM public.census_families WHERE id=r.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  SELECT * INTO h FROM public.census_households WHERE id=f.household_id AND canonical_municipality_id=hm AND active FOR UPDATE;
  IF f.id IS NULL OR h.id IS NULL OR territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id) IS DISTINCT FROM 'RESIDENCIAL_POTENCIAL' THEN RAISE EXCEPTION 'Destino não está operacional.' USING ERRCODE='42501';END IF;
  rel:=r.submitted->>'parentesco';
  found_id:=app_private.acs_manager_identity_candidate(r);
  IF found_id IS NOT NULL THEN
   SELECT * INTO p FROM public.pessoas WHERE id=found_id AND municipio_id=hm AND situacao_cadastral='ativa' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Identidade alterada.' USING ERRCODE='40001';END IF;
   SELECT * INTO m FROM public.census_family_members WHERE pessoa_id=p.id AND valid_until IS NULL FOR UPDATE;
   IF FOUND AND m.canonical_municipality_id IS DISTINCT FROM hm THEN RAISE EXCEPTION 'Vínculo legado exige reconciliação.' USING ERRCODE='23514';END IF;
  ELSIF r.reason='SEM_DOCUMENTO' THEN
   -- Provisório mediante decisão humana, sem documento inventado. Serializar
   -- candidatos sem documento por identidade nominal, sem expor hash ao cliente.
   PERFORM pg_advisory_xact_lock(hashtextextended(hm::text||lower(btrim(r.submitted->>'nome'))||(r.submitted->>'nascimento'),0));
   IF EXISTS(SELECT 1 FROM public.pessoas person WHERE person.municipio_id=hm AND lower(btrim(person.nome_completo))=lower(btrim(r.submitted->>'nome')) AND person.data_nascimento=(r.submitted->>'nascimento')::date) THEN
    RAISE EXCEPTION 'Possível identidade existente. É necessário identificar a pessoa antes de aprovar.' USING ERRCODE='23514';END IF;
   INSERT INTO public.pessoas(municipio_id,nome_completo,nome_social,data_nascimento,sexo_codigo,nome_mae,origem_cadastro)
   VALUES(hm,r.submitted->>'nome',r.submitted->>'nome_social',(r.submitted->>'nascimento')::date,r.submitted->>'sexo',r.submitted->>'nome_mae','matrixia_acs_provisorio') RETURNING * INTO p;
   INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
   VALUES(hm,auth.uid(),'PESSOA',p.id,'PROVISORIO',to_jsonb(p));
  ELSE RAISE EXCEPTION 'Não há identidade local unívoca confirmada. Rejeite para corrigir a identificação.' USING ERRCODE='23514';END IF;
  IF m.id IS NOT NULL AND m.family_id=f.id THEN
   IF p_replacement IS NOT NULL THEN RAISE EXCEPTION 'Substituição não aplicável.' USING ERRCODE='23514';END IF;
   new_member:=m.id;
  ELSE
   IF (SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL)>=f.declared_members THEN RAISE EXCEPTION 'Destino sem capacidade declarada.' USING ERRCODE='23514';END IF;
   IF rel='RESPONSIBLE' AND EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND is_responsible) THEN RAISE EXCEPTION 'Destino já tem responsável.' USING ERRCODE='23514';END IF;
   IF m.id IS NOT NULL THEN
    SELECT * INTO origin FROM public.census_families WHERE id=m.family_id AND canonical_municipality_id=hm AND active FOR UPDATE;
    SELECT * INTO oldh FROM public.census_households WHERE id=origin.household_id AND canonical_municipality_id=hm AND active;
    IF origin.id IS NULL OR oldh.id IS NULL OR EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE member_id=m.id AND kind='OBITO' AND status='PENDENTE') THEN RAISE EXCEPTION 'Vínculo de origem indisponível.' USING ERRCODE='23514';END IF;
    replacement:=app_private.acs_validate_replacement(m,p_replacement);
    PERFORM app_private.acs_close_member(m);
    IF replacement.id IS NOT NULL THEN PERFORM app_private.acs_close_member(replacement);PERFORM app_private.acs_insert_member(replacement.family_id,replacement.pessoa_id,hm,'RESPONSIBLE');END IF;
    -- Notificar os ACS vigentes de origem; sem nome/novo endereço/destino.
    INSERT INTO app_private.acs_field_notifications(municipality_id,actor_uid,kind)
     SELECT DISTINCT hm,u.uuid,'TRANSFERENCIA_ENCERRADA' FROM public.health_microarea_lot_links l
     JOIN public.health_professional_assignments a ON a.municipality_id=l.municipality_id AND a.microarea_id=l.microarea_id
     JOIN public.health_professionals hp ON (hp.municipality_id,hp.id)=(a.municipality_id,a.professional_id)
     JOIN public.usuarios u ON u.id=hp.user_id AND u.ativo
     WHERE l.municipality_id=hm AND l.municipio_id=oldh.canonical_municipio_id AND l.municipal_lot_id=oldh.municipal_lot_id
       AND a.role_id='ACS' AND a.active AND hp.active AND a.valid_from<=app_private.health_catalog_today(hm) AND(a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(hm));
   ELSIF p_replacement IS NOT NULL THEN RAISE EXCEPTION 'Substituição não aplicável.' USING ERRCODE='23514';END IF;
   new_member:=app_private.acs_insert_member(f.id,p.id,hm,rel);
  END IF;
  INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
  VALUES(hm,auth.uid(),'REVISAO_IDENTIDADE',r.id,'APROVADA',jsonb_build_object('pessoa_id',p.id,'vinculo_id',new_member,'motivo',btrim(p_reason)));
 END IF;
 UPDATE app_private.acs_identity_reviews SET status=CASE WHEN p_accept THEN 'RESOLVIDA' ELSE 'REJEITADA' END,submitted='{}',decided_at=now(),decided_by=auth.uid(),decision_reason=btrim(p_reason),decision_operation=p_operation,result_member_id=new_member WHERE id=r.id RETURNING * INTO r;
 INSERT INTO app_private.acs_field_notifications(municipality_id,actor_uid,kind) VALUES(hm,r.actor_uid,CASE WHEN p_accept THEN 'IDENTIDADE_RESOLVIDA' ELSE 'IDENTIDADE_REJEITADA' END);
 RETURN jsonb_build_object('id',r.id,'status',r.status);
END$$;

CREATE FUNCTION app_private.health_acs_my_notifications()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(
 SELECT id,kind,created_at FROM app_private.acs_field_notifications WHERE actor_uid=auth.uid() AND municipality_id=c.municipality_id ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE FUNCTION public.health_acs_manager_identity_reviews() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_manager_identity_reviews()$$;
CREATE FUNCTION public.health_acs_decide_identity(p_id uuid,p_operation uuid,p_accept boolean,p_replacement uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_decide_identity(p_id,p_operation,p_accept,p_replacement,p_reason)$$;
CREATE FUNCTION public.health_acs_my_notifications() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_my_notifications()$$;
DO $$DECLARE f text;s text;BEGIN FOREACH f IN ARRAY ARRAY['health_acs_manager_identity_reviews()','health_acs_decide_identity(uuid,uuid,boolean,uuid,text)','health_acs_my_notifications()'] LOOP
 FOREACH s IN ARRAY ARRAY['public','app_private'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION '||s||'.'||f||' FROM PUBLIC,anon,authenticated,service_role';EXECUTE 'GRANT EXECUTE ON FUNCTION '||s||'.'||f||' TO authenticated';END LOOP;END LOOP;END$$;
COMMIT;
