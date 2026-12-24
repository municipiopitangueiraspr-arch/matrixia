-- Progresso cadastral derivado de fatos e inventário explícito, não de cor.
BEGIN;
CREATE TABLE app_private.acs_building_inventories(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_uid uuid NOT NULL REFERENCES auth.users,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,municipio_id uuid NOT NULL REFERENCES public.municipios,
 lot_id uuid NOT NULL,building_id uuid NOT NULL,assignment_id uuid NOT NULL,map_version_id uuid NOT NULL,
 operation_id uuid NOT NULL,declared_units integer NOT NULL CHECK(declared_units BETWEEN 1 AND 999),
 household_ids uuid[] NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(cardinality(household_ids)=declared_units),UNIQUE(actor_uid,operation_id),
 FOREIGN KEY(municipio_id,lot_id) REFERENCES public.municipal_lots(municipio_id,id),
 FOREIGN KEY(municipio_id,building_id) REFERENCES public.municipal_buildings(municipio_id,id)
);
CREATE INDEX acs_building_inventory_latest ON app_private.acs_building_inventories(municipio_id,building_id,created_at DESC);
ALTER TABLE app_private.acs_building_inventories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_building_inventories FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_building_progress(p_home_mun uuid,p_tenant uuid,p_lot uuid,p_building uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids uuid[];snapshot app_private.acs_building_inventories;inventory_ok boolean;step1 boolean;step2 boolean;has_data boolean;eligibility text;
BEGIN
 eligibility:=territorio_previa.avaliar_uso_acs_edificacao(p_tenant,p_building);
 IF eligibility='NAO_RESIDENCIAL' THEN RETURN jsonb_build_object('etapa1','NAO_RESIDENCIAL','etapa2','NAO_RESIDENCIAL','inventario_confirmado',false);END IF;
 SELECT coalesce(array_agg(h.id ORDER BY h.id),'{}') INTO ids FROM public.census_households h WHERE h.canonical_municipality_id=p_home_mun AND h.canonical_municipio_id=p_tenant
 AND h.municipal_lot_id=p_lot AND h.municipal_building_id=p_building AND h.active;
 SELECT * INTO snapshot FROM app_private.acs_building_inventories x WHERE x.municipality_id=p_home_mun AND x.municipio_id=p_tenant AND x.lot_id=p_lot AND x.building_id=p_building ORDER BY x.created_at DESC,x.id DESC LIMIT 1;
 inventory_ok:=coalesce(snapshot.household_ids=ids,false) AND cardinality(ids)>0 AND eligibility='RESIDENCIAL_POTENCIAL';
 has_data:=cardinality(ids)>0 OR snapshot.id IS NOT NULL;
 step1:=inventory_ok AND NOT EXISTS(
 SELECT 1 FROM public.census_households h WHERE h.id=ANY(ids) AND
 (h.acs_collection_revision IS DISTINCT FROM 2 OR h.declared_residents IS NULL OR h.declared_residents IS DISTINCT FROM
 (SELECT coalesce(sum(f.declared_members),0)::integer FROM public.census_families f WHERE f.household_id=h.id AND f.active AND f.canonical_municipality_id=p_home_mun)));
 step2:=step1 AND NOT EXISTS(
 SELECT 1 FROM public.census_families f WHERE f.household_id=ANY(ids) AND f.active AND f.canonical_municipality_id=p_home_mun AND
 (f.declared_members IS DISTINCT FROM(SELECT count(*)::integer FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=p_home_mun AND p.situacao_cadastral='ativa'
 WHERE m.family_id=f.id AND m.canonical_municipality_id=p_home_mun AND m.valid_until IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.census_family_members m JOIN public.pessoas p ON p.id=m.pessoa_id AND p.municipio_id=p_home_mun AND p.situacao_cadastral='ativa'
 WHERE m.family_id=f.id AND m.canonical_municipality_id=p_home_mun AND m.valid_until IS NULL AND m.is_responsible)
 OR EXISTS(SELECT 1 FROM app_private.acs_identity_reviews r WHERE r.family_id=f.id AND r.status='PENDENTE')
 OR EXISTS(SELECT 1 FROM app_private.acs_member_movements e WHERE e.source_family_id=f.id AND e.status='PENDENTE')));
 RETURN jsonb_build_object('etapa1',CASE WHEN step1 THEN 'CONCLUIDO' WHEN has_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END,
  'etapa2',CASE WHEN step2 THEN 'CONCLUIDO' WHEN has_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END,'inventario_confirmado',inventory_ok);
END$$;
REVOKE ALL ON FUNCTION app_private.acs_building_progress(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_lot_progress(p_home_mun uuid,p_tenant uuid,p_lot uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n integer;all1 boolean;all2 boolean;any_data boolean;eligibility text;
BEGIN
 eligibility:=territorio_previa.avaliar_uso_acs_lote(p_tenant,p_lot);
 IF eligibility='NAO_RESIDENCIAL' THEN RETURN jsonb_build_object('etapa1','NAO_RESIDENCIAL','etapa2','NAO_RESIDENCIAL');END IF;
 SELECT count(*),bool_and(s.x->>'etapa1'='CONCLUIDO'),bool_and(s.x->>'etapa2'='CONCLUIDO'),bool_or(s.x->>'etapa1' IN('PARCIAL','CONCLUIDO')) INTO n,all1,all2,any_data
 FROM public.municipal_building_lot_links l JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(l.municipio_id,l.municipal_building_id)
 CROSS JOIN LATERAL (SELECT app_private.acs_building_progress(p_home_mun,p_tenant,p_lot,b.id) AS x) s
 WHERE l.municipio_id=p_tenant AND l.municipal_lot_id=p_lot AND b.registration_status<>'INATIVA'
 AND s.x->>'etapa1'<>'NAO_RESIDENCIAL';
 RETURN jsonb_build_object('etapa1',CASE WHEN n>0 AND all1 AND eligibility IN('RESIDENCIAL_POTENCIAL','USO_MISTO') THEN 'CONCLUIDO' WHEN any_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END,
 'etapa2',CASE WHEN n>0 AND all2 AND eligibility IN('RESIDENCIAL_POTENCIAL','USO_MISTO') THEN 'CONCLUIDO' WHEN any_data THEN 'PARCIAL' ELSE 'NAO_AVALIADO' END);
END$$;
REVOKE ALL ON FUNCTION app_private.acs_lot_progress(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_building_progress(p_lot uuid,p_building uuid,p_map uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;
BEGIN SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
END$$;
CREATE FUNCTION app_private.health_acs_confirm_inventory(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid,p_units integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;ids uuid[];old app_private.acs_building_inventories;
BEGIN
 IF p_operation IS NULL OR p_map IS NULL OR p_units IS NULL OR p_units NOT BETWEEN 1 AND 999 THEN RAISE EXCEPTION 'Informe a quantidade conferida de domicílios.' USING ERRCODE='22023';END IF;
 SELECT * INTO c FROM app_private.health_acs_assert_building(p_lot,p_building,p_map)
 AS ctx(municipality_id uuid,municipio_id uuid,microarea_id uuid,microarea_code text,microarea_name text,team_name text,establishment_name text,assignment_id uuid,map_version_id uuid);
 SELECT * INTO old FROM app_private.acs_building_inventories WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
  IF (old.lot_id,old.building_id,old.map_version_id,old.declared_units) IS DISTINCT FROM(p_lot,p_building,p_map,p_units) THEN RAISE EXCEPTION 'Operação já usada.' USING ERRCODE='40001';END IF;
  RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
 END IF;
 SELECT coalesce(array_agg(h.id ORDER BY h.id),'{}') INTO ids FROM public.census_households h WHERE h.canonical_municipality_id=c.municipality_id AND h.canonical_municipio_id=c.municipio_id
 AND h.municipal_lot_id=p_lot AND h.municipal_building_id=p_building AND h.active;
 IF cardinality(ids)<>p_units THEN RAISE EXCEPTION 'A quantidade conferida difere dos domicílios cadastrados.' USING ERRCODE='23514';END IF;
 INSERT INTO app_private.acs_building_inventories(actor_uid,municipality_id,municipio_id,lot_id,building_id,assignment_id,map_version_id,operation_id,declared_units,household_ids)
 VALUES(auth.uid(),c.municipality_id,c.municipio_id,p_lot,p_building,c.assignment_id,p_map,p_operation,p_units,ids);
 RETURN app_private.acs_building_progress(c.municipality_id,c.municipio_id,p_lot,p_building);
END$$;
CREATE FUNCTION public.health_acs_building_progress(p_lot uuid,p_building uuid,p_map uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_building_progress(p_lot,p_building,p_map)$$;
CREATE FUNCTION public.health_acs_confirm_inventory(p_operation uuid,p_lot uuid,p_building uuid,p_map uuid,p_units integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_confirm_inventory(p_operation,p_lot,p_building,p_map,p_units)$$;
DO $$DECLARE f text;s text;BEGIN FOREACH f IN ARRAY ARRAY['health_acs_building_progress(uuid,uuid,uuid)','health_acs_confirm_inventory(uuid,uuid,uuid,uuid,integer)'] LOOP
 FOREACH s IN ARRAY ARRAY['public','app_private'] LOOP EXECUTE 'REVOKE ALL ON FUNCTION '||s||'.'||f||' FROM PUBLIC,anon,authenticated,service_role';EXECUTE 'GRANT EXECUTE ON FUNCTION '||s||'.'||f||' TO authenticated';END LOOP;END LOOP;END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; v_count integer; v_items jsonb;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id
   OR p_versao IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Contexto ou versão cartográfica mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Não existe versão cartográfica operacional publicada.' USING ERRCODE='55000'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO v_count FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO';
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO v_items FROM (
 SELECT l.id,l.registry_code,coalesce(l.property_type_code,'NAO_CLASSIFICADO') AS tipo,
 territorio_previa.avaliar_uso_acs_lote(l.municipio_id,l.id) AS elegibilidade,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometria,
 x.version AS vinculo_version,
 -- Apenas contexto de edificação e situação explícita, sem dados pessoais ou números inventados.
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'uso',territorio_previa.avaliar_uso_acs_edificacao(b.municipio_id,b.id),
   'geometria',CASE WHEN bf.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(bf.geometria_wgs84)::jsonb END) ORDER BY b.id)
   FROM public.municipal_building_lot_links bl JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(bl.municipio_id,bl.municipal_building_id)
   LEFT JOIN territorio_previa.versao_cartografica_feicoes bf ON bf.municipio_id=b.municipio_id AND bf.versao_id=c.map_version_id AND bf.municipal_building_id=b.id AND bf.decisao='INCLUIR'
   WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id AND b.registration_status<>'INATIVA'),'[]') AS edificacoes,
 -- Não derivar conclusão pela geometria ou classificação. O Grupo 2
 -- introduzirá o estado cadastral canônico e sua projeção de progresso.
 stage.progress->>'etapa1' AS etapa1,stage.progress->>'etapa2' AS etapa2
 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 CROSS JOIN LATERAL (SELECT app_private.acs_lot_progress(c.municipality_id,c.municipio_id,l.id) AS progress) stage
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=l.municipio_id AND f.versao_id=c.map_version_id AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO'
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset) q;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',p_offset,'limit',p_limit,'microarea_id',c.microarea_id,'map_version_id',c.map_version_id);
END $$;
REVOKE ALL ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_field_map(uuid,uuid,uuid,integer,integer) TO authenticated;

COMMIT;
