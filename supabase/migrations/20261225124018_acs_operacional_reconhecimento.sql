-- Observação em campo não substitui classificação cadastral oficial nem publica geometrias.
BEGIN;
CREATE TABLE app_private.acs_territory_observations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), municipio_id uuid NOT NULL, municipality_id uuid NOT NULL,
 microarea_id uuid NOT NULL, lot_id uuid NOT NULL, assignment_id uuid NOT NULL, map_version_id uuid NOT NULL,
 actor_uid uuid NOT NULL, operation_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 observed_use text NOT NULL CHECK(observed_use IN ('RESIDENCIA','COMERCIO','TERRENO_VAZIO','IMOVEL_PUBLICO','DESOCUPADO','USO_MISTO','OUTRO','NAO_CONFIRMADO')),
 discrepancy text NOT NULL CHECK(discrepancy IN ('NENHUMA','ENDERECO','GEOMETRIA','EDIFICACAO_NAO_VINCULADA','OUTRA')),
 note text NOT NULL CHECK(length(note)<=500), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(municipio_id,operation_id), UNIQUE(municipio_id,microarea_id,lot_id,revision)
);
ALTER TABLE app_private.acs_territory_observations ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER acs_territory_observations_preserve BEFORE UPDATE OR DELETE ON app_private.acs_territory_observations
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();
REVOKE ALL ON app_private.acs_territory_observations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_observation_context(p_lot uuid,p_map uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;
BEGIN
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF c.map_version_id IS NULL OR p_map IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Mapa alterado; atualize.' USING ERRCODE='40001'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.id=p_lot AND l.registration_status<>'INATIVO')
 THEN RAISE EXCEPTION 'Lote fora da área autorizada.' USING ERRCODE='42501';END IF;
 RETURN to_jsonb(c);
END$$;
CREATE FUNCTION app_private.health_acs_observations(p_lot uuid,p_map uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar');
 c:=app_private.health_acs_observation_context(p_lot,p_map);
 RETURN coalesce((SELECT jsonb_agg(q ORDER BY revision DESC) FROM (
 SELECT revision,observed_use,discrepancy,note,recorded_at FROM app_private.acs_territory_observations
 WHERE municipio_id=(c->>'municipio_id')::uuid AND microarea_id=(c->>'microarea_id')::uuid AND lot_id=p_lot ORDER BY revision DESC LIMIT 20)q),'[]');
END$$;
CREATE FUNCTION app_private.health_acs_save_observation(p_operation uuid,p_lot uuid,p_map uuid,p_revision integer,p_use text,p_discrepancy text,p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c jsonb; prior app_private.acs_territory_observations%ROWTYPE; rev integer; t uuid; a uuid;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer');
 c:=app_private.health_acs_observation_context(p_lot,p_map); t:=(c->>'municipio_id')::uuid; a:=(c->>'microarea_id')::uuid;
 IF p_operation IS NULL OR p_revision IS NULL OR p_revision<0 OR p_note IS NULL OR length(p_note)>500 OR p_use IS NULL OR p_discrepancy IS NULL THEN RAISE EXCEPTION 'Informe a observação válida.' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM public.municipal_lots WHERE municipio_id=t AND id=p_lot FOR UPDATE;
 c:=app_private.health_acs_observation_context(p_lot,p_map);
 IF (c->>'microarea_id')::uuid IS DISTINCT FROM a OR (c->>'municipio_id')::uuid IS DISTINCT FROM t THEN RAISE EXCEPTION 'Área alterada.' USING ERRCODE='40001';END IF;
 SELECT * INTO prior FROM app_private.acs_territory_observations WHERE municipio_id=t AND operation_id=p_operation;
 IF FOUND THEN
 IF (prior.actor_uid,prior.microarea_id,prior.lot_id,prior.map_version_id,prior.revision,prior.observed_use,prior.discrepancy,prior.note) IS DISTINCT FROM (auth.uid(),a,p_lot,p_map,p_revision+1,p_use,p_discrepancy,btrim(p_note))
 THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='23505';END IF;
 RETURN jsonb_build_object('revision',prior.revision,'replay',true);
 END IF;
 SELECT coalesce(max(revision),0) INTO rev FROM app_private.acs_territory_observations WHERE municipio_id=t AND microarea_id=a AND lot_id=p_lot;
 IF rev<>p_revision THEN RAISE EXCEPTION 'Observação alterada. Recarregue antes de tentar novamente.' USING ERRCODE='40001';END IF;
 INSERT INTO app_private.acs_territory_observations(municipio_id,municipality_id,microarea_id,lot_id,assignment_id,map_version_id,actor_uid,operation_id,revision,observed_use,discrepancy,note)
 VALUES(t,(c->>'municipality_id')::uuid,a,p_lot,(c->>'assignment_id')::uuid,p_map,auth.uid(),p_operation,rev+1,p_use,p_discrepancy,btrim(p_note));
 RETURN jsonb_build_object('revision',rev+1,'replay',false);
END$$;
CREATE FUNCTION public.health_acs_observations(p_lot uuid,p_map uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_observations(p_lot,p_map) $$;
CREATE FUNCTION public.health_acs_save_observation(p_operation uuid,p_lot uuid,p_map uuid,p_revision integer,p_use text,p_discrepancy text,p_note text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_save_observation(p_operation,p_lot,p_map,p_revision,p_use,p_discrepancy,p_note) $$;
REVOKE ALL ON FUNCTION app_private.health_acs_observation_context(uuid,uuid),app_private.health_acs_observations(uuid,uuid),public.health_acs_observations(uuid,uuid),app_private.health_acs_save_observation(uuid,uuid,uuid,integer,text,text,text),public.health_acs_save_observation(uuid,uuid,uuid,integer,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_observations(uuid,uuid),public.health_acs_observations(uuid,uuid),app_private.health_acs_save_observation(uuid,uuid,uuid,integer,text,text,text),public.health_acs_save_observation(uuid,uuid,uuid,integer,text,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION app_private.health_acs_field_map(p_area uuid,p_assignment uuid,p_versao uuid,p_offset integer DEFAULT 0,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record; v_count integer; v_items jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.territorio.reconhecer','acs.territorio.consultar','acs.cadastro.domicilio','acs.cadastro.atualizar_domicilio','acs.cadastro.familia_pessoa','acs.cadastro.movimentar','acs.cadastro.obito','acs.cadastro.consultar','acs.esus.complementar');
 SELECT * INTO c FROM app_private.health_acs_field_context();
 IF p_area IS DISTINCT FROM c.microarea_id OR p_assignment IS DISTINCT FROM c.assignment_id
   OR p_versao IS DISTINCT FROM c.map_version_id THEN RAISE EXCEPTION 'Contexto ou versão cartográfica mudou. Atualize o mapa.' USING ERRCODE='40001'; END IF;
 IF c.map_version_id IS NULL THEN RAISE EXCEPTION 'Não existe versão cartográfica operacional publicada.' USING ERRCODE='55000'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
   THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO v_count FROM public.health_microarea_lot_links x JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(x.municipio_id,x.municipal_lot_id)
 WHERE x.municipio_id=c.municipio_id AND x.municipality_id=c.municipality_id AND x.microarea_id=c.microarea_id AND l.registration_status<>'INATIVO';
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO v_items FROM (
 SELECT l.id,l.registry_code,concat_ws(' · ',nullif(l.street_name,''),nullif(l.address_number,''),nullif(l.neighborhood_name,'')) AS endereco,coalesce(l.property_type_code,'NAO_CLASSIFICADO') AS tipo,
 territorio_previa.avaliar_uso_acs_lote(l.municipio_id,l.id) AS elegibilidade,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END AS geometria,
 x.version AS vinculo_version, coalesce((SELECT observed_use<>'NAO_CONFIRMADO' FROM app_private.acs_territory_observations o WHERE o.municipio_id=c.municipio_id AND o.microarea_id=c.microarea_id AND o.lot_id=l.id ORDER BY revision DESC LIMIT 1),false) AS reconhecido,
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

-- Gestão de lotes permanentes em mapa publicado; nunca usa zonas do mapa legado.
CREATE FUNCTION app_private.health_acs_admin_map_page(p_offset integer,p_limit integer,p_area uuid,p_search text,p_unassigned boolean) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; v_map uuid; total bigint; items jsonb;
BEGIN
 hm:=app_private.health_territory_admin_municipality();t:=app_private.current_municipio_id();
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR length(coalesce(p_search,''))>200 OR p_unassigned IS NULL THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 IF p_area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE municipality_id=hm AND id=p_area) THEN RAISE EXCEPTION 'Área fora do município.' USING ERRCODE='42501';END IF;
 SELECT id INTO v_map FROM territorio_previa.versoes_cartograficas WHERE municipio_id=t AND estado='PUBLICADA';
 SELECT count(*) INTO total FROM public.municipal_lots l LEFT JOIN public.health_microarea_lot_links x ON (x.municipio_id,x.municipal_lot_id)=(l.municipio_id,l.id)
 WHERE l.municipio_id=t AND l.registration_status<>'INATIVO' AND (p_area IS NULL OR x.microarea_id=p_area) AND (NOT p_unassigned OR x.microarea_id IS NULL) AND (nullif(btrim(p_search),'') IS NULL OR concat_ws(' ',l.registry_code,l.street_name,l.address_number,l.neighborhood_name) ILIKE '%'||btrim(p_search)||'%');
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.registry_code NULLS LAST,q.id),'[]') INTO items FROM(
 SELECT l.id,l.registry_code,l.registration_status,x.microarea_id,coalesce(x.version,0) version,concat_ws(' · ',l.street_name,l.address_number,l.neighborhood_name) endereco,
 CASE WHEN f.geometria_wgs84 IS NOT NULL THEN extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb END geometria
 FROM public.municipal_lots l LEFT JOIN public.health_microarea_lot_links x ON (x.municipio_id,x.municipal_lot_id)=(l.municipio_id,l.id)
 LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=t AND f.versao_id=v_map AND f.municipal_lot_id=l.id AND f.decisao='INCLUIR'
 WHERE l.municipio_id=t AND l.registration_status<>'INATIVO' AND (p_area IS NULL OR x.microarea_id=p_area) AND (NOT p_unassigned OR x.microarea_id IS NULL) AND (nullif(btrim(p_search),'') IS NULL OR concat_ws(' ',l.registry_code,l.street_name,l.address_number,l.neighborhood_name) ILIKE '%'||btrim(p_search)||'%')
 ORDER BY l.registry_code NULLS LAST,l.id LIMIT p_limit OFFSET p_offset)q;
 RETURN jsonb_build_object('items',items,'total',total,'offset',p_offset,'limit',p_limit,'map_version_id',v_map);
END$$;
CREATE FUNCTION app_private.health_acs_review_lots_batch(p_items jsonb,p_area uuid,p_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r record; result jsonb:='[]';
BEGIN
 PERFORM app_private.health_territory_admin_municipality();
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Selecione até 100 lotes e informe a justificativa.' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) AS i(lot_id uuid,operation_id uuid,version integer) GROUP BY lot_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Lote repetido.' USING ERRCODE='23514';END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(p_items) AS i(lot_id uuid,operation_id uuid,version integer) ORDER BY lot_id LOOP
 result:=result||jsonb_build_array(app_private.health_review_lot_area(r.operation_id,r.lot_id,p_area,r.version,p_reason));
 END LOOP;
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_admin_map_page(p_offset integer,p_limit integer,p_area uuid,p_search text,p_unassigned boolean) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_admin_map_page(p_offset,p_limit,p_area,p_search,p_unassigned) $$;
CREATE FUNCTION public.health_acs_review_lots_batch(p_items jsonb,p_area uuid,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_review_lots_batch(p_items,p_area,p_reason) $$;
REVOKE ALL ON FUNCTION public.health_acs_admin_map_page(integer,integer,uuid,text,boolean),app_private.health_acs_admin_map_page(integer,integer,uuid,text,boolean),public.health_acs_review_lots_batch(jsonb,uuid,text),app_private.health_acs_review_lots_batch(jsonb,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_admin_map_page(integer,integer,uuid,text,boolean),app_private.health_acs_admin_map_page(integer,integer,uuid,text,boolean),public.health_acs_review_lots_batch(jsonb,uuid,text),app_private.health_acs_review_lots_batch(jsonb,uuid,text) TO authenticated;
CREATE FUNCTION app_private.health_acs_admin_observations(p_area uuid,p_offset integer,p_limit integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid; t uuid; n bigint; rows jsonb;
BEGIN
 hm:=app_private.health_territory_admin_municipality();t:=app_private.current_municipio_id();
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514';END IF;
 IF p_area IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.health_microareas WHERE municipality_id=hm AND id=p_area) THEN RAISE EXCEPTION 'Área fora do município.' USING ERRCODE='42501';END IF;
 SELECT count(*) INTO n FROM app_private.acs_territory_observations o WHERE o.municipio_id=t AND o.municipality_id=hm AND (p_area IS NULL OR o.microarea_id=p_area);
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY recorded_at DESC,id DESC),'[]') INTO rows FROM
 (SELECT o.id,o.microarea_id,o.lot_id,l.registry_code,o.revision,o.observed_use,o.discrepancy,o.note,o.recorded_at
 FROM app_private.acs_territory_observations o JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(o.municipio_id,o.lot_id)
 WHERE o.municipio_id=t AND o.municipality_id=hm AND (p_area IS NULL OR o.microarea_id=p_area) ORDER BY o.recorded_at DESC,o.id DESC LIMIT p_limit OFFSET p_offset)q;
 RETURN jsonb_build_object('items',rows,'total',n);
END$$;
CREATE FUNCTION public.health_acs_admin_observations(p_area uuid,p_offset integer,p_limit integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.health_acs_admin_observations(p_area,p_offset,p_limit) $$;
REVOKE ALL ON FUNCTION app_private.health_acs_admin_observations(uuid,integer,integer),public.health_acs_admin_observations(uuid,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_admin_observations(uuid,integer,integer),public.health_acs_admin_observations(uuid,integer,integer) TO authenticated;

-- Registro em lote continua exigindo seleção e decisão humana para cada contorno.
CREATE FUNCTION app_private.territorio_admin_registrar_identidades_selecionadas(p_sha text,p_parser text,p_itens jsonb,p_motivo text,p_confirmacao text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r record; resultado jsonb:='[]';
BEGIN
 PERFORM app_private.territorio_admin_municipio();
 IF p_confirmacao IS DISTINCT FROM 'NOVAS_IDENTIDADES_REVISADAS' OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR length(btrim(coalesce(p_motivo,''))) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Confirme a revisão de identidades novas.' USING ERRCODE='23514';END IF;
 IF jsonb_array_length(p_itens) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Selecione de 1 a 100 contornos.' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_itens) AS i(entidade_indice integer,tipo text) GROUP BY entidade_indice HAVING count(*)>1) THEN RAISE EXCEPTION 'Contorno repetido.' USING ERRCODE='23514';END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(p_itens) AS i(entidade_indice integer,tipo text) ORDER BY entidade_indice LOOP
 IF r.tipo IS NULL OR r.tipo NOT IN ('LOTE','EDIFICACAO') THEN RAISE EXCEPTION 'Tipo inválido.' USING ERRCODE='23514';END IF;
 resultado:=resultado||jsonb_build_array(app_private.territorio_admin_comando('REGISTRAR_IDENTIDADE',jsonb_build_object('arquivo_sha256',p_sha,'parser_versao',p_parser,'entidade_indice',r.entidade_indice,'tipo',r.tipo,'decisao',CASE r.tipo WHEN 'LOTE' THEN 'NOVO_LOTE' ELSE 'NOVA_EDIFICACAO' END,'justificativa',p_motivo)));
 END LOOP;
 RETURN resultado;
END$$;
CREATE FUNCTION public.territorio_admin_registrar_identidades_selecionadas(p_sha text,p_parser text,p_itens jsonb,p_motivo text,p_confirmacao text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_admin_registrar_identidades_selecionadas(p_sha,p_parser,p_itens,p_motivo,p_confirmacao) $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_registrar_identidades_selecionadas(text,text,jsonb,text,text),public.territorio_admin_registrar_identidades_selecionadas(text,text,jsonb,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.territorio_admin_registrar_identidades_selecionadas(text,text,jsonb,text,text),public.territorio_admin_registrar_identidades_selecionadas(text,text,jsonb,text,text) TO authenticated;
COMMIT;
