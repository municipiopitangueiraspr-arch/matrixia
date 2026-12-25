BEGIN;
-- Referências brutas de logradouro, meio-fio e limite: sem publicação ou vínculo cadastral.
CREATE TABLE territorio_previa.referencias_auxiliares_dxf(
 municipio_id uuid NOT NULL,arquivo_sha256 text NOT NULL,parser_versao text NOT NULL,
 entidade_indice integer NOT NULL CHECK(entidade_indice>=0),camada text NOT NULL CHECK(camada IN('Sistema_Viario','Perimetro_Urbano_2025','Meio_Fio')),
 tipo text NOT NULL CHECK(tipo='LWPOLYLINE' OR(tipo='MTEXT' AND camada='Sistema_Viario')),
 handle text,fechado boolean NOT NULL,rotulo text CHECK(length(rotulo)<=500),
 pontos_brutos jsonb NOT NULL CHECK(jsonb_typeof(pontos_brutos)='array'),
 geometria jsonb, status_extracao text NOT NULL CHECK(status_extracao IN('extraido','revisao')),motivo_revisao text,
 criado_por uuid NOT NULL,criado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,arquivo_sha256,parser_versao,entidade_indice),
 FOREIGN KEY(municipio_id,arquivo_sha256,parser_versao) REFERENCES territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao) ON DELETE RESTRICT,
 CHECK((status_extracao='extraido' AND geometria IS NOT NULL AND motivo_revisao IS NULL) OR (status_extracao='revisao' AND geometria IS NULL AND motivo_revisao IS NOT NULL))
);
CREATE TABLE territorio_previa.referencias_auxiliares_revisoes(
 municipio_id uuid NOT NULL,arquivo_sha256 text NOT NULL,parser_versao text NOT NULL,entidade_indice integer NOT NULL,
 revisao integer NOT NULL CHECK(revisao>0),operacao_id uuid NOT NULL,
 decisao text NOT NULL CHECK(decisao IN('CONFERIDA','REVISAR')),justificativa text NOT NULL CHECK(length(btrim(justificativa)) BETWEEN 3 AND 500),
 ator uuid NOT NULL,registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,arquivo_sha256,parser_versao,entidade_indice,revisao),UNIQUE(municipio_id,operacao_id),
 FOREIGN KEY(municipio_id,arquivo_sha256,parser_versao,entidade_indice) REFERENCES territorio_previa.referencias_auxiliares_dxf(municipio_id,arquivo_sha256,parser_versao,entidade_indice) ON DELETE RESTRICT
);
ALTER TABLE territorio_previa.referencias_auxiliares_dxf ENABLE ROW LEVEL SECURITY;
ALTER TABLE territorio_previa.referencias_auxiliares_revisoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.referencias_auxiliares_dxf,territorio_previa.referencias_auxiliares_revisoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER referencias_aux_preservar BEFORE UPDATE OR DELETE ON territorio_previa.referencias_auxiliares_dxf FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();
CREATE TRIGGER referencias_aux_revisoes_preservar BEFORE UPDATE OR DELETE ON territorio_previa.referencias_auxiliares_revisoes FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();
CREATE FUNCTION app_private.territorio_aux_importar(p_sha text,p_parser text,p_versao text,p_size bigint,p_srid integer,p_itens jsonb,p_confirmacao text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=app_private.territorio_admin_municipio();v record; coords jsonb; expected jsonb; n integer;
BEGIN
 IF p_confirmacao IS DISTINCT FROM 'REFERENCIAS_NAO_AUTORITATIVAS' OR p_versao IS DISTINCT FROM '1.0.0' OR p_srid IS DISTINCT FROM 0 OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR length(p_itens::text)>4000000 THEN RAISE EXCEPTION 'Contrato auxiliar ou confirmação inválida.' USING ERRCODE='23514';END IF;
 n:=jsonb_array_length(p_itens);IF n NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Quantidade de referências inválida.' USING ERRCODE='23514';END IF;
 PERFORM 1 FROM territorio_previa.importacoes WHERE municipio_id=m AND arquivo_sha256=p_sha AND parser_versao=p_parser AND arquivo_tamanho=p_size FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Importe primeiro a origem correspondente neste município.' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM territorio_previa.referencias_auxiliares_dxf WHERE municipio_id=m AND arquivo_sha256=p_sha AND parser_versao=p_parser) THEN RAISE EXCEPTION 'Referências já importadas; a origem não será sobrescrita.' USING ERRCODE='23505';END IF;
 FOR v IN SELECT * FROM jsonb_to_recordset(p_itens) AS i(entidade_indice integer,camada text,tipo text,handle text,fechado boolean,rotulo text,pontos_brutos jsonb,geometria jsonb,status_extracao text,motivo_revisao text) LOOP
  IF v.entidade_indice IS NULL OR v.entidade_indice<0 OR v.camada IS NULL OR v.tipo IS NULL OR v.fechado IS NULL OR v.status_extracao IS NULL OR coalesce(length(v.handle),0)>80 OR coalesce(length(v.rotulo),0)>500 OR coalesce(length(v.motivo_revisao),0)>100 OR jsonb_typeof(v.pontos_brutos) IS DISTINCT FROM 'array' OR jsonb_array_length(v.pontos_brutos)>5000 THEN RAISE EXCEPTION 'Referência auxiliar inválida.' USING ERRCODE='23514';END IF;
  IF EXISTS(SELECT 1 FROM territorio_previa.contornos c WHERE c.municipio_id=m AND c.arquivo_sha256=p_sha AND c.parser_versao=p_parser AND c.entidade_indice=v.entidade_indice) THEN RAISE EXCEPTION 'Índice auxiliar coincide com contorno cadastral.' USING ERRCODE='23514';END IF;
  IF v.status_extracao='extraido' THEN
   IF nullif(btrim(v.handle),'') IS NULL OR v.motivo_revisao IS NOT NULL OR jsonb_typeof(v.geometria) IS DISTINCT FROM 'object' OR jsonb_array_length(v.pontos_brutos)<(CASE WHEN v.tipo='MTEXT' THEN 1 ELSE 2 END) OR EXISTS(SELECT 1 FROM jsonb_array_elements(v.pontos_brutos) p WHERE jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_typeof(p->0) IS DISTINCT FROM 'number' OR jsonb_typeof(p->1) IS DISTINCT FROM 'number' OR abs((p->>0)::numeric)>1e15 OR abs((p->>1)::numeric)>1e15) THEN RAISE EXCEPTION 'Geometria auxiliar inválida.' USING ERRCODE='23514';END IF;
   SELECT jsonb_agg(jsonb_build_array(p->0,p->1) ORDER BY ord) INTO coords FROM jsonb_array_elements(v.pontos_brutos) WITH ORDINALITY t(p,ord);
   IF v.tipo='MTEXT' THEN
    IF jsonb_array_length(coords)<>1 OR nullif(btrim(v.rotulo),'') IS NULL OR v.fechado THEN RAISE EXCEPTION 'Rótulo auxiliar inválido.' USING ERRCODE='23514';END IF;
    expected:=jsonb_build_object('type','Point','coordinates',coords->0);
   ELSE
    IF v.rotulo IS NOT NULL THEN RAISE EXCEPTION 'Não atribua nome ao traçado automaticamente.' USING ERRCODE='23514';END IF;
    IF v.fechado AND coords->0 IS DISTINCT FROM coords->(jsonb_array_length(coords)-1) THEN coords:=coords||jsonb_build_array(coords->0);END IF;
    expected:=jsonb_build_object('type','LineString','coordinates',coords);
   END IF;
   IF v.geometria IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Prévia diverge das coordenadas brutas.' USING ERRCODE='23514';END IF;
  ELSIF v.status_extracao<>'revisao' OR v.geometria IS NOT NULL OR nullif(btrim(v.motivo_revisao),'') IS NULL THEN RAISE EXCEPTION 'Referência não validada deve permanecer sem geometria.' USING ERRCODE='23514';END IF;
  INSERT INTO territorio_previa.referencias_auxiliares_dxf(municipio_id,arquivo_sha256,parser_versao,entidade_indice,camada,tipo,handle,fechado,rotulo,pontos_brutos,geometria,status_extracao,motivo_revisao,criado_por)
  VALUES(m,p_sha,p_parser,v.entidade_indice,v.camada,v.tipo,v.handle,v.fechado,v.rotulo,v.pontos_brutos,v.geometria,v.status_extracao,v.motivo_revisao,auth.uid());
 END LOOP;
 RETURN n;
END$$;
CREATE FUNCTION app_private.territorio_aux_listar(p_sha text,p_parser text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=app_private.territorio_admin_municipio();r jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM territorio_previa.importacoes WHERE municipio_id=m AND arquivo_sha256=p_sha AND parser_versao=p_parser) THEN RAISE EXCEPTION 'Origem fora do município.' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY entidade_indice),'[]') INTO r FROM(
 SELECT x.entidade_indice,x.camada,x.tipo,x.handle,x.fechado,x.rotulo,x.geometria,x.status_extracao,x.motivo_revisao,coalesce(v.revisao,0) revisao,v.decisao,v.justificativa,v.registrado_em
 FROM territorio_previa.referencias_auxiliares_dxf x LEFT JOIN LATERAL(SELECT y.revisao,y.decisao,y.justificativa,y.registrado_em FROM territorio_previa.referencias_auxiliares_revisoes y WHERE (y.municipio_id,y.arquivo_sha256,y.parser_versao,y.entidade_indice)=(x.municipio_id,x.arquivo_sha256,x.parser_versao,x.entidade_indice) ORDER BY y.revisao DESC LIMIT 1)v ON true
 WHERE x.municipio_id=m AND x.arquivo_sha256=p_sha AND x.parser_versao=p_parser)q;RETURN r;
END$$;
CREATE FUNCTION app_private.territorio_aux_revisar(p_sha text,p_parser text,p_index integer,p_revision integer,p_operation uuid,p_decision text,p_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=app_private.territorio_admin_municipio();v integer;prior territorio_previa.referencias_auxiliares_revisoes%ROWTYPE;
BEGIN
 IF p_revision IS NULL OR p_revision<0 OR p_operation IS NULL OR p_decision IS NULL OR p_decision NOT IN('CONFERIDA','REVISAR') OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Informe a decisão e justificativa.' USING ERRCODE='23514';END IF;
 PERFORM 1 FROM territorio_previa.referencias_auxiliares_dxf WHERE municipio_id=m AND arquivo_sha256=p_sha AND parser_versao=p_parser AND entidade_indice=p_index FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Referência fora do município.' USING ERRCODE='42501';END IF;
 SELECT * INTO prior FROM territorio_previa.referencias_auxiliares_revisoes WHERE municipio_id=m AND operacao_id=p_operation;
 IF FOUND THEN IF (prior.arquivo_sha256,prior.parser_versao,prior.entidade_indice,prior.revisao,prior.decisao,prior.justificativa,prior.ator) IS DISTINCT FROM(p_sha,p_parser,p_index,p_revision+1,p_decision,btrim(p_reason),auth.uid()) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='23505';END IF;RETURN jsonb_build_object('revision',prior.revisao,'replay',true);END IF;
 SELECT coalesce(max(revisao),0) INTO v FROM territorio_previa.referencias_auxiliares_revisoes WHERE municipio_id=m AND arquivo_sha256=p_sha AND parser_versao=p_parser AND entidade_indice=p_index;
 IF v<>p_revision THEN RAISE EXCEPTION 'Revisão alterada.' USING ERRCODE='40001';END IF;
 INSERT INTO territorio_previa.referencias_auxiliares_revisoes VALUES(m,p_sha,p_parser,p_index,v+1,p_operation,p_decision,btrim(p_reason),auth.uid(),clock_timestamp());
 RETURN jsonb_build_object('revision',v+1,'replay',false);
END$$;
CREATE FUNCTION public.territorio_aux_importar(p_sha text,p_parser text,p_versao text,p_size bigint,p_srid integer,p_itens jsonb,p_confirmacao text) RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_aux_importar(p_sha,p_parser,p_versao,p_size,p_srid,p_itens,p_confirmacao) $$;
CREATE FUNCTION public.territorio_aux_listar(p_sha text,p_parser text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_aux_listar(p_sha,p_parser) $$;
CREATE FUNCTION public.territorio_aux_revisar(p_sha text,p_parser text,p_index integer,p_revision integer,p_operation uuid,p_decision text,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT app_private.territorio_aux_revisar(p_sha,p_parser,p_index,p_revision,p_operation,p_decision,p_reason) $$;
REVOKE ALL ON FUNCTION app_private.territorio_aux_importar(text,text,text,bigint,integer,jsonb,text),app_private.territorio_aux_listar(text,text),app_private.territorio_aux_revisar(text,text,integer,integer,uuid,text,text),public.territorio_aux_importar(text,text,text,bigint,integer,jsonb,text),public.territorio_aux_listar(text,text),public.territorio_aux_revisar(text,text,integer,integer,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.territorio_aux_importar(text,text,text,bigint,integer,jsonb,text),app_private.territorio_aux_listar(text,text),app_private.territorio_aux_revisar(text,text,integer,integer,uuid,text,text),public.territorio_aux_importar(text,text,text,bigint,integer,jsonb,text),public.territorio_aux_listar(text,text),public.territorio_aux_revisar(text,text,integer,integer,uuid,text,text) TO authenticated;
COMMIT;
