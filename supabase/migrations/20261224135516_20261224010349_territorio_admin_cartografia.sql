-- Fase 1.7: interface autorizada de administração da cartografia PostGIS.
-- API pública invoker; trabalho privilegiado somente em app_private, com
-- identidade autenticada, município derivado do contexto e papel gestor.
BEGIN;
DO $$
BEGIN
 IF to_regclass('territorio_previa.versoes_cartograficas') IS NULL THEN
   RAISE EXCEPTION 'Aplique e homologue a Fase 1.6 antes da Fase 1.7.';
 END IF;
 IF NOT has_schema_privilege('authenticated','app_private','USAGE') THEN
   RAISE EXCEPTION 'Contrato de app_private mudou; revisar acesso antes da API.';
 END IF;
END $$;

CREATE FUNCTION app_private.territorio_admin_municipio()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v uuid;
BEGIN
 IF auth.uid() IS NULL OR current_setting('role',true) IS DISTINCT FROM 'authenticated'
   OR NOT coalesce(public.municipal_lot_registry_can_manage(),false) THEN
   RAISE EXCEPTION 'Gestão cartográfica exige usuário gestor autenticado.' USING ERRCODE='42501';
 END IF;
 v:=app_private.current_municipio_id();
 IF v IS NULL OR NOT coalesce(app_private.has_municipio_access(v),false)
   OR NOT EXISTS(SELECT 1 FROM public.municipios m WHERE m.id=v AND m.ativo IS TRUE) THEN
   RAISE EXCEPTION 'Contexto municipal ativo e inequívoco obrigatório.' USING ERRCODE='42501';
 END IF;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_municipio() FROM PUBLIC,anon,authenticated,service_role;

-- Autorizar o proprietário em manutenção local OU a execução efetiva de
-- função privilegiada deliberadamente exposta via wrapper e contexto Auth.
-- Cliente direto nunca ganha USAGE/EXECUTE em territorio_previa.
CREATE FUNCTION app_private.territorio_admin_executor(p_relacao regclass,p_municipio_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_owner name; v uuid;
BEGIN
 SELECT pg_get_userbyid(relowner) INTO v_owner FROM pg_class WHERE oid=p_relacao;
 IF current_user IS DISTINCT FROM v_owner THEN
   RAISE EXCEPTION 'Executor não possui a tabela administrativa.' USING ERRCODE='42501';
 END IF;
 IF session_user=v_owner AND current_setting('role',true)='none' AND auth.uid() IS NULL THEN RETURN; END IF;
 v:=app_private.territorio_admin_municipio();
 IF p_municipio_id IS NOT NULL AND p_municipio_id IS DISTINCT FROM v THEN
    RAISE EXCEPTION 'Operação fora do município autorizado.' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_executor(regclass,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION territorio_previa.exigir_revisor_cartografia()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN PERFORM app_private.territorio_admin_executor('territorio_previa.versoes_cartograficas'::regclass); END $$;
CREATE OR REPLACE FUNCTION territorio_previa.exigir_revisor_lote_edificacao()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN PERFORM app_private.territorio_admin_executor('public.municipal_building_lot_links'::regclass); END $$;
CREATE OR REPLACE FUNCTION territorio_previa.exigir_revisor_uso_edificacao()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN PERFORM app_private.territorio_admin_executor('public.municipal_building_use_classifications'::regclass); END $$;

CREATE OR REPLACE FUNCTION territorio_previa.guardar_identidade_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Identidade permanente da edificação não pode ser apagada.' USING ERRCODE='23514'; END IF;
 PERFORM app_private.territorio_admin_executor('public.municipal_buildings'::regclass,NEW.municipio_id);
 IF NOT EXISTS(SELECT 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE) THEN
   RAISE EXCEPTION 'Município explícito e ativo obrigatório.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.registration_status<>'PENDENTE' OR NEW.version<>1 THEN RAISE EXCEPTION 'Nova identidade inicia pendente na versão 1.' USING ERRCODE='23514'; END IF;
 ELSE
   IF NEW.id IS DISTINCT FROM OLD.id OR NEW.municipio_id IS DISTINCT FROM OLD.municipio_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
     RAISE EXCEPTION 'Identidade permanente e município não podem ser alterados.' USING ERRCODE='23514';
   END IF;
   IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'Revisão cadastral exige nova versão sequencial.' USING ERRCODE='40001'; END IF;
   NEW.updated_at:=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;

-- Defesa de tenant independente dos comandos que originem as linhas.
CREATE FUNCTION app_private.territorio_admin_guard_tenant()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NOT NULL THEN
   IF NEW.municipio_id IS DISTINCT FROM app_private.territorio_admin_municipio() THEN
      RAISE EXCEPTION 'Registro administrativo fora do município.' USING ERRCODE='42501';
   END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_guard_tenant() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_tenant_versoes_cartograficas BEFORE INSERT OR UPDATE ON territorio_previa.versoes_cartograficas FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_versao_feicoes BEFORE INSERT ON territorio_previa.versao_cartografica_feicoes FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_versao_omissoes BEFORE INSERT ON territorio_previa.versao_cartografica_omissoes FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_lote_origens BEFORE INSERT ON territorio_previa.lote_origens FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_edificacao_origens BEFORE INSERT ON territorio_previa.edificacao_origens FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_edificacao_lote BEFORE INSERT ON territorio_previa.edificacao_lote_revisoes FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_edificacao_uso BEFORE INSERT ON territorio_previa.edificacao_uso_revisoes FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_importacoes BEFORE INSERT ON territorio_previa.importacoes FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();
CREATE TRIGGER guard_tenant_contornos BEFORE INSERT ON territorio_previa.contornos FOR EACH ROW EXECUTE FUNCTION app_private.territorio_admin_guard_tenant();

CREATE TABLE territorio_previa.operacoes_admin_cartografia(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
 usuario_auth_id uuid NOT NULL,
 acao text NOT NULL,
 alvo jsonb NOT NULL CHECK(jsonb_typeof(alvo)='object'),
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE territorio_previa.operacoes_admin_cartografia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.operacoes_admin_cartografia FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER operacoes_admin_cartografia_preservar BEFORE UPDATE OR DELETE ON territorio_previa.operacoes_admin_cartografia
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE FUNCTION app_private.territorio_admin_comando(p_acao text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid; v_result jsonb; v_id uuid; v_import jsonb; v_manifest jsonb; v_count integer; v_tipo text; v_estado text; v_item jsonb;
BEGIN
 m:=app_private.territorio_admin_municipio();
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR p_payload ? 'municipio_id' THEN
   RAISE EXCEPTION 'Payload inválido; município é derivado da sessão.' USING ERRCODE='23514';
 END IF;
 IF p_acao='IMPORTAR_MANIFESTO' THEN
   v_manifest:=p_payload->'manifesto';
   IF p_payload->>'confirmacao' IS DISTINCT FROM 'IMPORTAR_ORIGEM' OR jsonb_typeof(v_manifest) IS DISTINCT FROM 'object'
       OR v_manifest->>'parser_versao' IS DISTINCT FROM '1.1.0' OR v_manifest->>'srid_original' IS DISTINCT FROM '0'
       OR coalesce(v_manifest->>'arquivo_sha256','') !~ '^[0-9a-f]{64}$'
       OR coalesce(v_manifest->>'arquivo_nome','') ~ '[\\/]'
       OR jsonb_typeof(v_manifest->'contornos') IS DISTINCT FROM 'array'
       OR length(v_manifest::text)>16000000 THEN
     RAISE EXCEPTION 'Manifesto ou confirmação inválidos; use o extrator autorizado 1.1.0.' USING ERRCODE='23514';
   END IF;
   v_count:=jsonb_array_length(v_manifest->'contornos');
   IF v_count<1 OR v_count>12000 OR coalesce((v_manifest->>'arquivo_tamanho')::bigint,0)<=0 THEN
     RAISE EXCEPTION 'Importação vazia ou acima do limite administrativo.' USING ERRCODE='23514';
   END IF;
   -- Não sobrescrever nenhuma importação; falha de qualquer contorno reverte tudo.
   INSERT INTO territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao,arquivo_nome,arquivo_tamanho,srid_candidato)
   VALUES(m,v_manifest->>'arquivo_sha256',v_manifest->>'parser_versao',v_manifest->>'arquivo_nome',
          (v_manifest->>'arquivo_tamanho')::bigint,(v_manifest->>'srid_candidato')::integer);
   INSERT INTO territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,handle,pontos_brutos,atributos_brutos,status_extracao,motivo_revisao,original)
   SELECT m,v_manifest->>'arquivo_sha256',v_manifest->>'parser_versao',e.entidade_indice,e.camada,e.handle,e.pontos_brutos,e.atributos_brutos,e.status_extracao,e.motivo_revisao,
     CASE WHEN e.original_wkt IS NULL THEN NULL ELSE extensions.ST_GeomFromText(e.original_wkt,0) END
   FROM jsonb_to_recordset(v_manifest->'contornos') AS e(entidade_indice integer,camada text,handle text,pontos_brutos jsonb,atributos_brutos jsonb,status_extracao text,motivo_revisao text,original_wkt text);
   v_result:=jsonb_build_object('arquivo_sha256',v_manifest->>'arquivo_sha256','parser_versao',v_manifest->>'parser_versao','contornos',v_count);
 ELSIF p_acao='REGISTRAR_IDENTIDADE' THEN
   v_tipo:=p_payload->>'tipo';
   IF v_tipo='LOTE' THEN
     v_id:=territorio_previa.registrar_lote_revisado(m,p_payload->>'arquivo_sha256',p_payload->>'parser_versao',
       (p_payload->>'entidade_indice')::integer,p_payload->>'justificativa',p_payload->>'decisao',
       (p_payload->>'identidade_id')::uuid,(p_payload->>'versao_esperada')::integer);
   ELSIF v_tipo='EDIFICACAO' THEN
     v_id:=territorio_previa.registrar_edificacao_revisada(m,p_payload->>'arquivo_sha256',p_payload->>'parser_versao',
       (p_payload->>'entidade_indice')::integer,p_payload->>'justificativa',p_payload->>'decisao',
       (p_payload->>'identidade_id')::uuid,(p_payload->>'versao_esperada')::integer);
   ELSE RAISE EXCEPTION 'Tipo de identidade inválido.' USING ERRCODE='23514'; END IF;
   v_result:=jsonb_build_object('id',v_id,'tipo',v_tipo);
 ELSIF p_acao='ABRIR_VERSAO' THEN
   v_id:=territorio_previa.abrir_versao_cartografica(m,(p_payload->>'versao_id')::uuid,p_payload->>'arquivo_sha256',
     p_payload->>'parser_versao',p_payload->>'justificativa');
   v_result:=jsonb_build_object('versao_id',v_id);
 ELSIF p_acao='CONFIRMAR_CRS' THEN
   IF p_payload->>'confirmacao' IS DISTINCT FROM 'CONFIRMO_CRS' THEN RAISE EXCEPTION 'Confirmação explícita de CRS obrigatória.' USING ERRCODE='23514'; END IF;
   PERFORM territorio_previa.confirmar_crs_cartografico(m,(p_payload->>'versao_id')::uuid,
      (p_payload->>'versao_estado')::integer,(p_payload->>'srid')::integer,p_payload->>'evidencia');
 ELSIF p_acao='REVISAR_FEICAO' THEN
   PERFORM territorio_previa.revisar_feicao_cartografica(m,(p_payload->>'versao_id')::uuid,(p_payload->>'entidade_indice')::integer,
    p_payload->>'decisao',(p_payload->>'lote_id')::uuid,(p_payload->>'edificacao_id')::uuid,p_payload->>'justificativa');
 ELSIF p_acao='REVISAR_FEICOES_EM_LOTE' THEN
   IF p_payload->>'confirmacao' IS DISTINCT FROM 'REVISAR_SELECAO'
     OR jsonb_typeof(p_payload->'decisoes') IS DISTINCT FROM 'array' THEN
     RAISE EXCEPTION 'Seleção de revisões e confirmação explícita obrigatórias.' USING ERRCODE='23514';
   END IF;
   v_count:=jsonb_array_length(p_payload->'decisoes');
   IF v_count<1 OR v_count>100 THEN RAISE EXCEPTION 'Revise de 1 a 100 feições por vez.' USING ERRCODE='23514'; END IF;
   FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload->'decisoes') LOOP
     PERFORM territorio_previa.revisar_feicao_cartografica(m,(p_payload->>'versao_id')::uuid,(v_item->>'entidade_indice')::integer,
       v_item->>'decisao',(v_item->>'lote_id')::uuid,(v_item->>'edificacao_id')::uuid,v_item->>'justificativa');
   END LOOP;
   v_result:=jsonb_build_object('versao_id',p_payload->>'versao_id','revisadas',v_count);
 ELSIF p_acao='REGISTRAR_OMISSAO' THEN
   PERFORM territorio_previa.registrar_omissao_cartografica(m,(p_payload->>'versao_id')::uuid,(p_payload->>'entidade_base_indice')::integer,p_payload->>'justificativa');
 ELSIF p_acao='APROVAR_VERSAO' THEN
   IF p_payload->>'confirmacao' IS DISTINCT FROM 'APROVAR_VERSAO' THEN RAISE EXCEPTION 'Confirmação explícita de aprovação obrigatória.' USING ERRCODE='23514'; END IF;
   PERFORM territorio_previa.aprovar_versao_cartografica(m,(p_payload->>'versao_id')::uuid,(p_payload->>'versao_estado')::integer,p_payload->>'justificativa');
 ELSIF p_acao='CANCELAR_VERSAO' THEN
   PERFORM territorio_previa.cancelar_versao_cartografica(m,(p_payload->>'versao_id')::uuid,(p_payload->>'versao_estado')::integer,p_payload->>'justificativa');
 ELSIF p_acao IN ('PUBLICAR_VERSAO','RESTAURAR_VERSAO') THEN
   IF p_payload->>'confirmacao' IS DISTINCT FROM p_acao THEN RAISE EXCEPTION 'Confirmação explícita de publicação/restauração obrigatória.' USING ERRCODE='23514'; END IF;
   v_id:=territorio_previa.publicar_versao_cartografica(m,(p_payload->>'versao_id')::uuid,(p_payload->>'versao_estado')::integer,
      (p_payload->>'publicada_esperada')::uuid,p_acao='RESTAURAR_VERSAO',p_payload->>'justificativa');
   v_result:=jsonb_build_object('versao_id',v_id);
 ELSIF p_acao='REVISAR_VINCULO' THEN
   v_result:=territorio_previa.revisar_vinculo_lote_edificacao(m,(p_payload->>'operacao_id')::uuid,(p_payload->>'edificacao_id')::uuid,
    p_payload->>'decisao',(p_payload->>'lote_id')::uuid,(p_payload->>'versao_vinculo')::integer,
    (p_payload->>'versao_edificacao')::integer,(p_payload->>'versao_lote')::integer,p_payload->>'justificativa');
 ELSIF p_acao='REVISAR_USO_EDIFICACAO' THEN
   v_result:=territorio_previa.revisar_uso_edificacao(m,(p_payload->>'operacao_id')::uuid,(p_payload->>'edificacao_id')::uuid,
    p_payload->>'property_type_code',p_payload->>'ocupacao',(p_payload->>'versao_uso')::integer,
    (p_payload->>'versao_edificacao')::integer,p_payload->>'justificativa');
 ELSIF p_acao='CLASSIFICAR_LOTE' THEN
   IF p_payload->>'justificativa' IS NULL OR btrim(p_payload->>'justificativa')='' THEN RAISE EXCEPTION 'Justificativa obrigatória.' USING ERRCODE='23514'; END IF;
   IF p_payload->>'property_type_code' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.municipal_lot_types t WHERE t.code=p_payload->>'property_type_code' AND t.is_active) THEN
      RAISE EXCEPTION 'Tipo de lote inativo ou inexistente.' USING ERRCODE='23514';
   END IF;
   v_estado:=CASE WHEN p_payload->>'property_type_code' IS NULL THEN 'PENDENTE' ELSE 'CONFIRMADO' END;
   UPDATE public.municipal_lots l SET property_type_code=p_payload->>'property_type_code',registration_status=v_estado,
      version=version+1,updated_by=auth.uid(),updated_at=clock_timestamp()
    WHERE l.municipio_id=m AND l.id=(p_payload->>'lote_id')::uuid AND l.version=(p_payload->>'versao_lote')::integer AND l.registration_status<>'INATIVO'
    RETURNING l.id INTO v_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'Lote fora do município, inativo ou versão obsoleta.' USING ERRCODE='40001'; END IF;
   v_result:=jsonb_build_object('lote_id',v_id,'registration_status',v_estado);
 ELSE RAISE EXCEPTION 'Comando administrativo não reconhecido.' USING ERRCODE='23514';
 END IF;
 INSERT INTO territorio_previa.operacoes_admin_cartografia(municipio_id,usuario_auth_id,acao,alvo)
 VALUES(m,auth.uid(),p_acao,jsonb_strip_nulls(jsonb_build_object('resultado',v_result,'versao_id',p_payload->>'versao_id',
  'entidade_indice',p_payload->>'entidade_indice','edificacao_id',p_payload->>'edificacao_id','lote_id',p_payload->>'lote_id',
  'justificativa',left(p_payload->>'justificativa',1000))));
 RETURN coalesce(v_result,jsonb_build_object('ok',true));
END $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_comando(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.territorio_admin_comando(text,jsonb) TO authenticated;
CREATE FUNCTION public.territorio_admin_comando(p_acao text,p_payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_admin_comando(p_acao,p_payload) $$;
REVOKE ALL ON FUNCTION public.territorio_admin_comando(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.territorio_admin_comando(text,jsonb) TO authenticated;

-- DTO paginado de gestão: somente metadados cartográficos e identidades,
-- nunca dados de pessoas/famílias/domicílios ou staging bruto indiscriminado.
CREATE FUNCTION app_private.territorio_admin_consultar(p_tipo text,p_filtros jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid; v uuid; v_base uuid; v_hash text; v_parser text; v_offset integer; v_items jsonb; v_count integer;
BEGIN
 m:=app_private.territorio_admin_municipio();
 IF p_filtros IS NULL OR jsonb_typeof(p_filtros)<>'object' OR p_filtros ? 'municipio_id' THEN
   RAISE EXCEPTION 'Filtro inválido; município é derivado da sessão.' USING ERRCODE='23514';
 END IF;
 v_offset:=coalesce((p_filtros->>'offset')::integer,0);
 IF v_offset<0 OR v_offset>100000 THEN RAISE EXCEPTION 'Paginação inválida.' USING ERRCODE='23514'; END IF;
 v:=(p_filtros->>'versao_id')::uuid;
 v_hash:=p_filtros->>'arquivo_sha256'; v_parser:=p_filtros->>'parser_versao';
 IF p_tipo='RESUMO' THEN
   RETURN jsonb_build_object(
     'importacoes',coalesce((SELECT jsonb_agg(to_jsonb(i)) FROM (SELECT i.arquivo_sha256,i.parser_versao,i.arquivo_nome,i.arquivo_tamanho,i.srid_candidato,i.criado_em,
       (SELECT count(*) FROM territorio_previa.contornos c WHERE (c.municipio_id,c.arquivo_sha256,c.parser_versao)=(i.municipio_id,i.arquivo_sha256,i.parser_versao)) AS total
       FROM territorio_previa.importacoes i WHERE i.municipio_id=m ORDER BY i.criado_em DESC LIMIT 100) i),'[]'::jsonb),
     'versoes',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT v.id,v.arquivo_sha256,v.parser_versao,v.base_publicada_id,v.estado,v.versao_estado,v.srid_confirmado,v.evidencia_crs,v.criado_em,v.modificado_em,
        (SELECT count(*) FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=m AND f.versao_id=v.id) AS revisadas
       FROM territorio_previa.versoes_cartograficas v WHERE v.municipio_id=m ORDER BY v.criado_em DESC LIMIT 100) x),'[]'::jsonb),
     'publicada',(SELECT id FROM territorio_previa.versoes_cartograficas WHERE municipio_id=m AND estado='PUBLICADA'),
     'tipos',coalesce((SELECT jsonb_agg(jsonb_build_object('code',t.code,'label',t.label,'permite_edificacao',r.permite_edificacao) ORDER BY t.display_order)
         FROM public.municipal_lot_types t LEFT JOIN territorio_previa.regras_uso_acs r ON r.property_type_code=t.code WHERE t.is_active),'[]'::jsonb));
 ELSIF p_tipo='FEICOES' THEN
   IF v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM territorio_previa.versoes_cartograficas q WHERE q.municipio_id=m AND q.id=v AND q.arquivo_sha256=v_hash AND q.parser_versao=v_parser) THEN
     RAISE EXCEPTION 'Versão incompatível com importação do município.' USING ERRCODE='42501';
   END IF;
   SELECT count(*) INTO v_count FROM territorio_previa.contornos c WHERE c.municipio_id=m AND c.arquivo_sha256=v_hash AND c.parser_versao=v_parser;
   SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.entidade_indice),'[]'::jsonb) INTO v_items FROM (
    SELECT c.entidade_indice,c.camada,c.handle,c.status_extracao,c.motivo_revisao,
     CASE WHEN c.original IS NOT NULL THEN extensions.ST_IsValid(c.original) END AS valida,
     CASE WHEN c.original IS NOT NULL THEN extensions.ST_AsGeoJSON(c.original)::jsonb END AS geometria_bruta,
     lo.municipal_lot_id AS lote_id, l.version AS lote_version,l.property_type_code AS lote_uso, eo.municipal_building_id AS edificacao_id,b.version AS edificacao_version,
     f.decisao
    FROM territorio_previa.contornos c
    LEFT JOIN territorio_previa.lote_origens lo USING(municipio_id,arquivo_sha256,parser_versao,entidade_indice)
    LEFT JOIN territorio_previa.edificacao_origens eo USING(municipio_id,arquivo_sha256,parser_versao,entidade_indice)
    LEFT JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(lo.municipio_id,lo.municipal_lot_id)
    LEFT JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(eo.municipio_id,eo.municipal_building_id)
    LEFT JOIN territorio_previa.versao_cartografica_feicoes f ON f.municipio_id=c.municipio_id AND f.versao_id=v AND f.entidade_indice=c.entidade_indice
    WHERE c.municipio_id=m AND c.arquivo_sha256=v_hash AND c.parser_versao=v_parser
    ORDER BY c.entidade_indice LIMIT 100 OFFSET v_offset
   )q;
 ELSIF p_tipo='PUBLICADA' THEN
   SELECT id INTO v FROM territorio_previa.versoes_cartograficas WHERE municipio_id=m AND estado='PUBLICADA';
   SELECT count(*) INTO v_count FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=m AND f.versao_id=v AND f.decisao='INCLUIR';
   SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.entidade_indice),'[]'::jsonb) INTO v_items FROM(
    SELECT f.entidade_indice,f.municipal_lot_id AS lote_id,f.municipal_building_id AS edificacao_id,
       extensions.ST_AsGeoJSON(f.geometria_wgs84)::jsonb AS geometria_wgs84
    FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=m AND f.versao_id=v AND f.decisao='INCLUIR'
    ORDER BY f.entidade_indice LIMIT 100 OFFSET v_offset)q;
 ELSIF p_tipo='IDENTIDADES' THEN
   IF p_filtros->>'tipo'='LOTE' THEN
    SELECT count(*) INTO v_count FROM public.municipal_lots WHERE municipio_id=m AND registration_status<>'INATIVO';
    SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO v_items FROM(
      SELECT id,version,registry_code,property_type_code,registration_status FROM public.municipal_lots WHERE municipio_id=m AND registration_status<>'INATIVO'
      ORDER BY id LIMIT 100 OFFSET v_offset)q;
   ELSIF p_filtros->>'tipo'='EDIFICACAO' THEN
    SELECT count(*) INTO v_count FROM public.municipal_buildings WHERE municipio_id=m AND registration_status<>'INATIVA';
    SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO v_items FROM(
      SELECT id,version,registration_status FROM public.municipal_buildings WHERE municipio_id=m AND registration_status<>'INATIVA'
      ORDER BY id LIMIT 100 OFFSET v_offset)q;
   ELSE RAISE EXCEPTION 'Tipo de identidade inválido.' USING ERRCODE='23514'; END IF;
 ELSIF p_tipo='EDIFICACAO' THEN
   v:=(p_filtros->>'edificacao_id')::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.municipal_buildings b WHERE b.municipio_id=m AND b.id=v) THEN RAISE EXCEPTION 'Edificação fora do município.' USING ERRCODE='42501'; END IF;
   RETURN jsonb_build_object('vinculo',(SELECT to_jsonb(l) FROM public.municipal_building_lot_links l WHERE l.municipio_id=m AND l.municipal_building_id=v),
      'uso',(SELECT to_jsonb(u) FROM public.municipal_building_use_classifications u WHERE u.municipio_id=m AND u.municipal_building_id=v),
      'elegibilidade',territorio_previa.avaliar_uso_acs_edificacao(m,v),
      'candidatos',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM(
       SELECT c.*,l.version AS lote_version,l.registry_code FROM territorio_previa.sugerir_lotes_edificacao(m,v,v_hash,v_parser) c
        JOIN public.municipal_lots l ON l.municipio_id=m AND l.id=c.municipal_lot_id ORDER BY fracao_area_bruta DESC NULLS LAST LIMIT 100)q),'[]'::jsonb));
 ELSIF p_tipo='COMPARAR' THEN
   SELECT base_publicada_id INTO v_base FROM territorio_previa.versoes_cartograficas WHERE municipio_id=m AND id=v;
   IF NOT FOUND THEN RAISE EXCEPTION 'Versão fora do município.' USING ERRCODE='42501'; END IF;
   RETURN jsonb_build_object('comparacao',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (
     SELECT tipo,mudanca,count(*) AS total FROM territorio_previa.comparar_versoes_cartograficas(m,v_base,v) GROUP BY tipo,mudanca ORDER BY tipo,mudanca
   )q),'[]'::jsonb));
 ELSIF p_tipo='OMISSOES' THEN
   SELECT base_publicada_id INTO v_base FROM territorio_previa.versoes_cartograficas WHERE municipio_id=m AND id=v;
   IF NOT FOUND THEN RAISE EXCEPTION 'Versão fora do município.' USING ERRCODE='42501'; END IF;
   SELECT count(*) INTO v_count FROM territorio_previa.versao_cartografica_feicoes a WHERE a.municipio_id=m AND a.versao_id=v_base AND a.decisao='INCLUIR'
    AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes n WHERE n.municipio_id=m AND n.versao_id=v
       AND ((a.municipal_lot_id IS NOT NULL AND n.municipal_lot_id=a.municipal_lot_id) OR (a.municipal_building_id IS NOT NULL AND n.municipal_building_id=a.municipal_building_id)));
   SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.entidade_base_indice),'[]'::jsonb) INTO v_items FROM(
    SELECT a.entidade_indice AS entidade_base_indice,a.municipal_lot_id AS lote_id,a.municipal_building_id AS edificacao_id,
      EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_omissoes o WHERE o.municipio_id=m AND o.versao_id=v AND o.entidade_base_indice=a.entidade_indice) AS revisada
    FROM territorio_previa.versao_cartografica_feicoes a WHERE a.municipio_id=m AND a.versao_id=v_base AND a.decisao='INCLUIR'
    AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes n WHERE n.municipio_id=m AND n.versao_id=v
       AND ((a.municipal_lot_id IS NOT NULL AND n.municipal_lot_id=a.municipal_lot_id) OR (a.municipal_building_id IS NOT NULL AND n.municipal_building_id=a.municipal_building_id)))
    ORDER BY a.entidade_indice LIMIT 100 OFFSET v_offset)q;
 ELSE RAISE EXCEPTION 'Consulta administrativa não reconhecida.' USING ERRCODE='23514';
 END IF;
 RETURN jsonb_build_object('items',v_items,'total',v_count,'offset',v_offset,'versao_id',v);
END $$;
REVOKE ALL ON FUNCTION app_private.territorio_admin_consultar(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.territorio_admin_consultar(text,jsonb) TO authenticated;
CREATE FUNCTION public.territorio_admin_consultar(p_tipo text,p_filtros jsonb)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_admin_consultar(p_tipo,p_filtros) $$;
REVOKE ALL ON FUNCTION public.territorio_admin_consultar(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.territorio_admin_consultar(text,jsonb) TO authenticated;
COMMIT;
