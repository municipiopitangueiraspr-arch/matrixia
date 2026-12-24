-- Fase 6F: mudança de família inteira, mantendo UUID e composição.
BEGIN;
CREATE TABLE app_private.acs_family_moves(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,family_id uuid NOT NULL REFERENCES public.census_families,
 source_household_id uuid NOT NULL REFERENCES public.census_households,target_household_id uuid REFERENCES public.census_households,
 kind text NOT NULL CHECK(kind IN('LOCAL','GESTAO','SAIDA')),reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 family_version integer NOT NULL,member_ids uuid[] NOT NULL,status text NOT NULL CHECK(status IN('PENDENTE','EFETIVADO','REJEITADO')),
 created_at timestamptz NOT NULL DEFAULT now(),decision_by uuid REFERENCES auth.users,decision_operation uuid,decision_reason text,decided_at timestamptz,
 UNIQUE(actor_uid,operation_id)
);
CREATE UNIQUE INDEX acs_family_pending_move ON app_private.acs_family_moves(family_id) WHERE status='PENDENTE';
ALTER TABLE app_private.acs_family_moves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_family_moves FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE app_private.acs_family_move_permits(
 tx bigint NOT NULL,actor_uid uuid NOT NULL,family_id uuid NOT NULL,municipality_id uuid NOT NULL,target_household_id uuid NOT NULL,active boolean NOT NULL,
 PRIMARY KEY(tx,actor_uid,family_id)
);
ALTER TABLE app_private.acs_family_move_permits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_family_move_permits FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION app_private.acs_guard_canonical_family()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h public.census_households;permit boolean:=false;
BEGIN
 IF TG_OP='DELETE' THEN IF OLD.canonical_municipality_id IS NOT NULL THEN RAISE EXCEPTION 'Família canônica não pode ser apagada.' USING ERRCODE='23514';END IF;RETURN OLD;END IF;
 IF TG_OP='UPDATE' AND OLD.canonical_municipality_id IS DISTINCT FROM NEW.canonical_municipality_id THEN RAISE EXCEPTION 'Conversão exige revisão própria.' USING ERRCODE='23514';END IF;
 IF NEW.canonical_municipality_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.census_households h WHERE h.id=NEW.household_id AND h.canonical_municipality_id IS NOT NULL) THEN RAISE EXCEPTION 'Família legada não pode ser criada em domicílio canônico.' USING ERRCODE='23514';END IF;RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' THEN
 DELETE FROM app_private.acs_family_move_permits p WHERE p.tx=txid_current() AND p.actor_uid=auth.uid() AND p.family_id=NEW.id
 AND p.municipality_id=NEW.canonical_municipality_id AND p.target_household_id=NEW.household_id AND p.active=NEW.active;permit:=FOUND;
 END IF;
 IF permit THEN
 SELECT * INTO h FROM public.census_households WHERE id=NEW.household_id AND canonical_municipality_id=NEW.canonical_municipality_id AND active;
 IF NOT FOUND OR NOT app_private.health_catalog_scope(NEW.canonical_municipality_id) THEN RAISE EXCEPTION 'Destino indisponível.' USING ERRCODE='42501';END IF;
 ELSE h:=app_private.health_acs_household_context(NEW.household_id,false);END IF;
 IF NEW.canonical_municipality_id IS DISTINCT FROM h.canonical_municipality_id OR NEW.resides_since>current_date OR length(btrim(NEW.family_reference)) NOT BETWEEN 1 AND 100
 OR (TG_OP='UPDATE' AND(NEW.version<>OLD.version+1 OR (NOT permit AND(NEW.household_id IS DISTINCT FROM OLD.household_id OR NEW.active IS DISTINCT FROM OLD.active))))
 THEN RAISE EXCEPTION 'Família incompatível com o contexto.' USING ERRCODE='23514';END IF;
 RETURN NEW;
END$$;

CREATE FUNCTION app_private.acs_family_move_ready(p_family uuid)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids uuid[];
BEGIN
 IF EXISTS(SELECT 1 FROM app_private.acs_identity_reviews WHERE family_id=p_family AND status='PENDENTE')
 OR EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE source_family_id=p_family AND status='PENDENTE')
 THEN RAISE EXCEPTION 'Resolva as revisões ou relatos pendentes da família antes de mudar.' USING ERRCODE='23514';END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}') INTO ids FROM public.census_family_members WHERE family_id=p_family AND valid_until IS NULL;
 RETURN ids;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_family_move_ready(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_execute_family_move(e app_private.acs_family_moves,p_target uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;h public.census_households;src public.census_households;m public.census_family_members;ids uuid[];new_active boolean;dest_id uuid;
BEGIN
 IF NOT app_private.health_catalog_scope(e.municipality_id) THEN RAISE EXCEPTION 'Família indisponível.' USING ERRCODE='42501';END IF;
 SELECT * INTO f FROM public.census_families WHERE id=e.family_id AND canonical_municipality_id=e.municipality_id AND active FOR UPDATE;
 IF NOT FOUND OR f.version<>e.family_version OR f.household_id<>e.source_household_id THEN RAISE EXCEPTION 'Família alterada; refaça a solicitação.' USING ERRCODE='40001';END IF;
 SELECT * INTO src FROM public.census_households WHERE id=f.household_id AND canonical_municipality_id=e.municipality_id AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Domicílio de origem indisponível.' USING ERRCODE='42501';END IF;
 ids:=app_private.acs_family_move_ready(f.id);
 IF ids IS DISTINCT FROM e.member_ids THEN RAISE EXCEPTION 'Composição alterada; refaça a solicitação.' USING ERRCODE='40001';END IF;
 new_active:=e.kind<>'SAIDA';dest_id:=CASE WHEN new_active THEN p_target ELSE src.id END;
 IF new_active THEN
  SELECT * INTO h FROM public.census_households WHERE id=p_target AND canonical_municipality_id=e.municipality_id AND active FOR UPDATE;
  IF NOT FOUND OR h.id=src.id OR territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id) IS DISTINCT FROM 'RESIDENCIAL_POTENCIAL'
  OR NOT EXISTS(SELECT 1 FROM public.health_microarea_lot_links l WHERE l.municipio_id=h.canonical_municipio_id AND l.municipality_id=e.municipality_id AND l.municipal_lot_id=h.municipal_lot_id)
  THEN RAISE EXCEPTION 'Destino indisponível.' USING ERRCODE='42501';END IF;
  IF f.declared_members+coalesce((SELECT sum(z.declared_members) FROM public.census_families z WHERE z.household_id=h.id AND z.active AND z.canonical_municipality_id=e.municipality_id),0)>h.declared_residents THEN RAISE EXCEPTION 'Atualize a quantidade de moradores do destino.' USING ERRCODE='23514';END IF;
 ELSE
  FOR m IN SELECT * FROM public.census_family_members WHERE id=ANY(ids) AND canonical_municipality_id=e.municipality_id AND valid_until IS NULL FOR UPDATE LOOP PERFORM app_private.acs_close_member(m);END LOOP;
 END IF;
 INSERT INTO app_private.acs_family_move_permits VALUES(txid_current(),auth.uid(),f.id,e.municipality_id,dest_id,new_active);
 UPDATE public.census_families SET household_id=dest_id,active=new_active,resides_since=CASE WHEN new_active THEN app_private.health_catalog_today(e.municipality_id) ELSE resides_since END,version=version+1,updated_at=now() WHERE id=f.id;
 -- O cadastro domiciliar conserva a contagem declarada até nova entrevista.
 -- A etapa de progresso é recalculada; não ajustar automaticamente moradores.
 IF e.kind='GESTAO' THEN
 INSERT INTO app_private.acs_field_notifications(municipality_id,actor_uid,kind)
 SELECT DISTINCT e.municipality_id,u.uuid,'TRANSFERENCIA_ENCERRADA' FROM public.health_microarea_lot_links l
 JOIN public.health_professional_assignments a ON a.municipality_id=l.municipality_id AND a.microarea_id=l.microarea_id
 JOIN public.health_professionals hp ON (hp.municipality_id,hp.id)=(a.municipality_id,a.professional_id)
 JOIN public.usuarios u ON u.id=hp.user_id AND u.ativo
 WHERE l.municipality_id=e.municipality_id AND l.municipio_id=src.canonical_municipio_id AND l.municipal_lot_id=src.municipal_lot_id AND a.role_id='ACS' AND a.active AND hp.active
 AND a.valid_from<=app_private.health_catalog_today(e.municipality_id) AND(a.valid_until IS NULL OR a.valid_until>=app_private.health_catalog_today(e.municipality_id));
 END IF;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_execute_family_move(app_private.acs_family_moves,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_family_move_targets(p_family uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;c record;r jsonb;
BEGIN f:=app_private.health_acs_family_context(p_family,false);SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.unit_reference,x.id),'[]') INTO r FROM(
 SELECT h.id,h.unit_reference,l.registry_code AS lot FROM public.census_households h JOIN public.health_microarea_lot_links a ON a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id
 JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE h.active AND h.id<>f.household_id AND h.canonical_municipality_id=c.municipality_id AND a.municipality_id=c.municipality_id AND a.microarea_id=c.microarea_id
 AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL' ORDER BY h.unit_reference,h.id LIMIT 200)x;
 RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_record_family_move(p_operation uuid,p_family uuid,p_kind text,p_target uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;h public.census_households;c record;e app_private.acs_family_moves;ids uuid[];
BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_operation IS NULL OR p_kind IS NULL OR p_kind NOT IN('LOCAL','GESTAO','SAIDA') OR(p_kind='LOCAL') IS DISTINCT FROM(p_target IS NOT NULL) OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Mudança inválida.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE actor_uid=auth.uid() AND operation_id=p_operation AND municipality_id=c.municipality_id;
 IF FOUND THEN
 IF(e.family_id,e.kind,e.reason) IS DISTINCT FROM(p_family,p_kind,btrim(p_reason)) OR (p_kind='LOCAL' AND e.target_household_id IS DISTINCT FROM p_target) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
 f:=app_private.health_acs_family_context(p_family,true);
 IF p_kind='LOCAL' THEN h:=app_private.health_acs_household_context(p_target,true);END IF;
 ids:=app_private.acs_family_move_ready(f.id);
 INSERT INTO app_private.acs_family_moves(operation_id,actor_uid,municipality_id,family_id,source_household_id,target_household_id,kind,reason,family_version,member_ids,status)
 VALUES(p_operation,auth.uid(),c.municipality_id,f.id,f.household_id,p_target,p_kind,btrim(p_reason),f.version,ids,CASE WHEN p_kind='GESTAO' THEN 'PENDENTE' ELSE 'EFETIVADO' END) RETURNING * INTO e;
 IF p_kind<>'GESTAO' THEN PERFORM app_private.acs_execute_family_move(e,p_target);END IF;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;
CREATE FUNCTION app_private.health_acs_manager_family_moves()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at),'[]') INTO r FROM(
 SELECT e.id,e.reason,e.created_at,f.family_reference AS reference,e.family_version FROM app_private.acs_family_moves e JOIN public.census_families f ON f.id=e.family_id AND f.canonical_municipality_id=hm
 WHERE e.municipality_id=hm AND e.status='PENDENTE' AND e.kind='GESTAO' ORDER BY e.created_at LIMIT 100)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_manager_move_destinations(p_id uuid,p_query text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_family_moves;r jsonb;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE id=p_id AND municipality_id=hm AND status='PENDENTE';
 IF NOT FOUND OR length(btrim(coalesce(p_query,''))) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Solicitação ou consulta inválida.' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.unit_reference,x.id),'[]') INTO r FROM(
 SELECT h.id,h.unit_reference,h.address_line,h.address_number,l.registry_code AS lot FROM public.census_households h JOIN public.municipal_lots l ON l.id=h.municipal_lot_id AND l.municipio_id=h.canonical_municipio_id
 WHERE h.canonical_municipality_id=hm AND h.active AND h.id<>e.source_household_id AND territorio_previa.avaliar_uso_acs_edificacao(h.canonical_municipio_id,h.municipal_building_id)='RESIDENCIAL_POTENCIAL'
 AND EXISTS(SELECT 1 FROM public.health_microarea_lot_links a WHERE a.municipality_id=hm AND a.municipio_id=h.canonical_municipio_id AND a.municipal_lot_id=h.municipal_lot_id)
 AND (position(lower(btrim(p_query)) in lower(coalesce(h.unit_reference,'')))>0 OR position(lower(btrim(p_query)) in lower(coalesce(h.address_line,'')))>0 OR position(lower(btrim(p_query)) in lower(coalesce(l.registry_code,'')))>0)
 ORDER BY h.unit_reference,h.id LIMIT 50)x;RETURN r;
END$$;
CREATE FUNCTION app_private.health_acs_decide_family_move(p_id uuid,p_operation uuid,p_accept boolean,p_target uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid;e app_private.acs_family_moves;
BEGIN hm:=public.health_current_municipality_id();
 IF NOT app_private.health_catalog_manager() OR hm IS NULL OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde necessária.' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_accept IS NULL OR p_accept IS DISTINCT FROM(p_target IS NOT NULL) OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Decisão incompleta.' USING ERRCODE='22023';END IF;
 SELECT * INTO e FROM app_private.acs_family_moves WHERE id=p_id AND municipality_id=hm AND kind='GESTAO' FOR UPDATE;
 IF NOT FOUND OR e.actor_uid=auth.uid() THEN RAISE EXCEPTION 'Solicitação indisponível.' USING ERRCODE='42501';END IF;
 IF e.status<>'PENDENTE' THEN
 IF e.decision_operation=p_operation AND e.decision_by=auth.uid() AND e.target_household_id IS NOT DISTINCT FROM p_target AND e.decision_reason=btrim(p_reason) AND e.status=(CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END) THEN RETURN jsonb_build_object('id',e.id,'status',e.status);END IF;
 RAISE EXCEPTION 'Solicitação já decidida.' USING ERRCODE='40001';END IF;
 IF p_accept THEN PERFORM app_private.acs_execute_family_move(e,p_target);END IF;
 UPDATE app_private.acs_family_moves SET target_household_id=p_target,status=CASE WHEN p_accept THEN 'EFETIVADO' ELSE 'REJEITADO' END,decision_by=auth.uid(),decision_operation=p_operation,decision_reason=btrim(p_reason),decided_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN jsonb_build_object('id',e.id,'status',e.status);
END$$;
CREATE FUNCTION app_private.health_acs_my_family_moves()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;r jsonb;
BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') INTO r FROM(SELECT id,kind,status,created_at,decided_at FROM app_private.acs_family_moves WHERE municipality_id=c.municipality_id AND actor_uid=auth.uid() ORDER BY created_at DESC LIMIT 100)x;RETURN r;
END$$;
CREATE FUNCTION public.health_acs_family_move_targets(p_family uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_family_move_targets(p_family)$$;
REVOKE ALL ON FUNCTION public.health_acs_family_move_targets(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_family_move_targets(uuid) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_family_move_targets(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_family_move_targets(uuid) TO authenticated;
CREATE FUNCTION public.health_acs_record_family_move(p_operation uuid,p_family uuid,p_kind text,p_target uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_record_family_move(p_operation,p_family,p_kind,p_target,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_record_family_move(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_record_family_move(uuid,uuid,text,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_record_family_move(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_record_family_move(uuid,uuid,text,uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_manager_family_moves() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_manager_family_moves()$$;
REVOKE ALL ON FUNCTION public.health_acs_manager_family_moves() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_manager_family_moves() TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_manager_family_moves() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_manager_family_moves() TO authenticated;
CREATE FUNCTION public.health_acs_manager_move_destinations(p_id uuid,p_query text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_manager_move_destinations(p_id,p_query)$$;
REVOKE ALL ON FUNCTION public.health_acs_manager_move_destinations(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_manager_move_destinations(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_manager_move_destinations(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_manager_move_destinations(uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_decide_family_move(p_id uuid,p_operation uuid,p_accept boolean,p_target uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_decide_family_move(p_id,p_operation,p_accept,p_target,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_decide_family_move(uuid,uuid,boolean,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_decide_family_move(uuid,uuid,boolean,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_decide_family_move(uuid,uuid,boolean,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_decide_family_move(uuid,uuid,boolean,uuid,text) TO authenticated;
CREATE FUNCTION public.health_acs_my_family_moves() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_my_family_moves()$$;
REVOKE ALL ON FUNCTION public.health_acs_my_family_moves() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_my_family_moves() TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_my_family_moves() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_my_family_moves() TO authenticated;
COMMIT;
