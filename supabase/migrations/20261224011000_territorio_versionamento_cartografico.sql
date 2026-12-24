-- Fase 1.6: base cartográfica versionada e revisada por município.
-- Não muda nem publica o mapa legado do Censo; não certifica SRID do DXF.
BEGIN;
DO $$
BEGIN
 IF to_regclass('territorio_previa.regras_uso_acs') IS NULL OR to_regclass('territorio_previa.edificacao_origens') IS NULL
 THEN RAISE EXCEPTION 'Aplique e homologue a Fase 1.5 antes da Fase 1.6.'; END IF;
END $$;
CREATE TABLE territorio_previa.versoes_cartograficas(
 municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
 id uuid NOT NULL,
 arquivo_sha256 text NOT NULL,
 parser_versao text NOT NULL,
 base_publicada_id uuid,
 srid_confirmado integer REFERENCES extensions.spatial_ref_sys(srid),
 evidencia_crs text,
 estado text NOT NULL DEFAULT 'RASCUNHO' CHECK(estado IN ('RASCUNHO','APROVADA','PUBLICADA','ARQUIVADA','CANCELADA')),
 versao_estado integer NOT NULL DEFAULT 1 CHECK(versao_estado>0),
 justificativa_estado text NOT NULL CHECK(length(btrim(justificativa_estado))>0),
 criado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 modificado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,id),
 UNIQUE(municipio_id,id,arquivo_sha256,parser_versao),
 FOREIGN KEY(municipio_id,arquivo_sha256,parser_versao) REFERENCES territorio_previa.importacoes(municipio_id,arquivo_sha256,parser_versao) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,base_publicada_id) REFERENCES territorio_previa.versoes_cartograficas(municipio_id,id) ON DELETE RESTRICT,
 CHECK((srid_confirmado IS NULL AND evidencia_crs IS NULL) OR
  (srid_confirmado IS NOT NULL AND srid_confirmado>0 AND evidencia_crs IS NOT NULL AND length(btrim(evidencia_crs))>0)),
 CHECK(estado IN ('RASCUNHO','CANCELADA') OR srid_confirmado IS NOT NULL)
);
CREATE UNIQUE INDEX versoes_cartograficas_publicada_uidx ON territorio_previa.versoes_cartograficas(municipio_id) WHERE estado='PUBLICADA';
CREATE INDEX versoes_cartograficas_origem_idx ON territorio_previa.versoes_cartograficas(municipio_id,arquivo_sha256,parser_versao);
ALTER TABLE territorio_previa.versoes_cartograficas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.versoes_cartograficas FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE territorio_previa.versao_cartografica_eventos(
 municipio_id uuid NOT NULL,
 versao_id uuid NOT NULL,
 versao_estado integer NOT NULL,
 estado_anterior text,
 estado_novo text NOT NULL,
 srid_confirmado integer,
 evidencia_crs text,
 justificativa text NOT NULL,
 registrado_por_db name NOT NULL DEFAULT session_user,
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,versao_id,versao_estado),
 FOREIGN KEY(municipio_id,versao_id) REFERENCES territorio_previa.versoes_cartograficas(municipio_id,id) ON DELETE RESTRICT
);
ALTER TABLE territorio_previa.versao_cartografica_eventos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.versao_cartografica_eventos FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versao_cartografica_eventos_preservar BEFORE UPDATE OR DELETE ON territorio_previa.versao_cartografica_eventos
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE TABLE territorio_previa.versao_cartografica_feicoes(
 municipio_id uuid NOT NULL,
 versao_id uuid NOT NULL,
 arquivo_sha256 text NOT NULL,
 parser_versao text NOT NULL,
 entidade_indice integer NOT NULL,
 decisao text NOT NULL CHECK(decisao IN ('INCLUIR','EXCLUIR')),
 municipal_lot_id uuid,
 municipal_building_id uuid,
 geometria_wgs84 extensions.geometry(Polygon,4326),
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
 registrado_por_db name NOT NULL DEFAULT session_user,
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,versao_id,entidade_indice),
 FOREIGN KEY(municipio_id,versao_id,arquivo_sha256,parser_versao) REFERENCES territorio_previa.versoes_cartograficas(municipio_id,id,arquivo_sha256,parser_versao) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,arquivo_sha256,parser_versao,entidade_indice) REFERENCES territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,municipal_lot_id) REFERENCES public.municipal_lots(municipio_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
 CHECK((decisao='INCLUIR' AND (municipal_lot_id IS NULL)<>(municipal_building_id IS NULL) AND geometria_wgs84 IS NOT NULL)
  OR (decisao='EXCLUIR' AND municipal_lot_id IS NULL AND municipal_building_id IS NULL AND geometria_wgs84 IS NULL))
);
CREATE UNIQUE INDEX versao_feicoes_lote_uidx ON territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,municipal_lot_id) WHERE municipal_lot_id IS NOT NULL;
CREATE UNIQUE INDEX versao_feicoes_edificacao_uidx ON territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,municipal_building_id) WHERE municipal_building_id IS NOT NULL;
CREATE INDEX versao_feicoes_geom_gist ON territorio_previa.versao_cartografica_feicoes USING gist(geometria_wgs84) WHERE geometria_wgs84 IS NOT NULL;
ALTER TABLE territorio_previa.versao_cartografica_feicoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.versao_cartografica_feicoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versao_feicoes_preservar BEFORE UPDATE OR DELETE ON territorio_previa.versao_cartografica_feicoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

-- Reconhecer explicitamente as identidades do mapa anterior que não aparecem
-- na nova versão. A omissão cartográfica jamais apaga identidade/vínculo.
CREATE TABLE territorio_previa.versao_cartografica_omissoes(
 municipio_id uuid NOT NULL,
 versao_id uuid NOT NULL,
 versao_base_id uuid NOT NULL,
 entidade_base_indice integer NOT NULL,
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
 registrado_por_db name NOT NULL DEFAULT session_user,
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,versao_id,entidade_base_indice),
 FOREIGN KEY(municipio_id,versao_id) REFERENCES territorio_previa.versoes_cartograficas(municipio_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,versao_base_id,entidade_base_indice) REFERENCES territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,entidade_indice) ON DELETE RESTRICT
);
ALTER TABLE territorio_previa.versao_cartografica_omissoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.versao_cartografica_omissoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versao_omissoes_preservar BEFORE UPDATE OR DELETE ON territorio_previa.versao_cartografica_omissoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE FUNCTION territorio_previa.exigir_revisor_cartografia()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user IS DISTINCT FROM (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='territorio_previa.versoes_cartograficas'::regclass)
    OR current_setting('role',true) IS DISTINCT FROM 'none' OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Revisão cartográfica restrita à sessão administrativa do proprietário.' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.exigir_revisor_cartografia() FROM PUBLIC,anon,authenticated,service_role;

-- Após abrir uma versão, o universo integral (inclusive contornos excluídos)
-- fica congelado. O lock da importação serializa criação de versão com
-- inserção/revisão concorrente de contornos.
CREATE FUNCTION territorio_previa.congelar_contornos_com_versao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN
   PERFORM 1 FROM territorio_previa.importacoes i
     WHERE (i.municipio_id,i.arquivo_sha256,i.parser_versao)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao) FOR SHARE;
   IF EXISTS(SELECT 1 FROM territorio_previa.versoes_cartograficas v
      WHERE (v.municipio_id,v.arquivo_sha256,v.parser_versao)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao)) THEN
     RAISE EXCEPTION 'Contornos de uma versão cartográfica são imutáveis; use nova importação.' USING ERRCODE='23514';
   END IF;
 END IF;
 IF TG_OP<>'DELETE' THEN
   PERFORM 1 FROM territorio_previa.importacoes i
     WHERE (i.municipio_id,i.arquivo_sha256,i.parser_versao)=(NEW.municipio_id,NEW.arquivo_sha256,NEW.parser_versao) FOR SHARE;
   IF EXISTS(SELECT 1 FROM territorio_previa.versoes_cartograficas v
      WHERE (v.municipio_id,v.arquivo_sha256,v.parser_versao)=(NEW.municipio_id,NEW.arquivo_sha256,NEW.parser_versao)) THEN
     RAISE EXCEPTION 'Universo de contornos da versão cartográfica já congelado.' USING ERRCODE='23514';
   END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.congelar_contornos_com_versao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER contornos_congelar_versao BEFORE INSERT OR UPDATE OR DELETE ON territorio_previa.contornos
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.congelar_contornos_com_versao();
CREATE FUNCTION territorio_previa.congelar_importacao_com_versao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM territorio_previa.versoes_cartograficas v
   WHERE (v.municipio_id,v.arquivo_sha256,v.parser_versao)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao)) THEN
   RAISE EXCEPTION 'Importação já congelada por versão cartográfica; registre nova origem.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.congelar_importacao_com_versao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER importacoes_congelar_versao BEFORE UPDATE OR DELETE ON territorio_previa.importacoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.congelar_importacao_com_versao();

CREATE FUNCTION territorio_previa.guardar_versao_cartografica()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_atual uuid;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Não apagar versões cartográficas.' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
   PERFORM 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Município ativo obrigatório.' USING ERRCODE='23503'; END IF;
   PERFORM 1 FROM territorio_previa.importacoes i WHERE (i.municipio_id,i.arquivo_sha256,i.parser_versao)
     =(NEW.municipio_id,NEW.arquivo_sha256,NEW.parser_versao) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Importação não encontrada.' USING ERRCODE='23503'; END IF;
   IF NOT EXISTS(SELECT 1 FROM territorio_previa.contornos c WHERE (c.municipio_id,c.arquivo_sha256,c.parser_versao)
      =(NEW.municipio_id,NEW.arquivo_sha256,NEW.parser_versao)) THEN
     RAISE EXCEPTION 'Importação sem contornos não pode virar versão.' USING ERRCODE='23514';
   END IF;
   SELECT id INTO v_atual FROM territorio_previa.versoes_cartograficas WHERE municipio_id=NEW.municipio_id AND estado='PUBLICADA';
   IF NEW.base_publicada_id IS DISTINCT FROM v_atual OR NEW.estado<>'RASCUNHO' OR NEW.versao_estado<>1
      OR NEW.srid_confirmado IS NOT NULL THEN
      RAISE EXCEPTION 'Nova versão deve iniciar rascunho, sem CRS confirmado, na base publicada vigente.' USING ERRCODE='23514';
   END IF;
 ELSE
   IF (NEW.municipio_id,NEW.id,NEW.arquivo_sha256,NEW.parser_versao,NEW.criado_em)
      IS DISTINCT FROM (OLD.municipio_id,OLD.id,OLD.arquivo_sha256,OLD.parser_versao,OLD.criado_em)
      OR NEW.base_publicada_id IS DISTINCT FROM OLD.base_publicada_id THEN
     RAISE EXCEPTION 'Fonte, identidade e base não podem ser alteradas.' USING ERRCODE='23514';
   END IF;
   IF NEW.versao_estado IS DISTINCT FROM OLD.versao_estado+1 THEN RAISE EXCEPTION 'Versão de estado deve avançar sequencialmente.' USING ERRCODE='40001'; END IF;
   IF OLD.srid_confirmado IS NOT NULL AND (NEW.srid_confirmado IS DISTINCT FROM OLD.srid_confirmado OR NEW.evidencia_crs IS DISTINCT FROM OLD.evidencia_crs) THEN
      RAISE EXCEPTION 'CRS confirmado é imutável nesta versão; abra nova versão.' USING ERRCODE='23514';
   END IF;
   IF NOT (
     (OLD.estado='RASCUNHO' AND NEW.estado='RASCUNHO' AND OLD.srid_confirmado IS NULL AND NEW.srid_confirmado IS NOT NULL)
     OR (OLD.estado='RASCUNHO' AND NEW.estado IN ('APROVADA','CANCELADA'))
     OR (OLD.estado='APROVADA' AND NEW.estado IN ('PUBLICADA','CANCELADA'))
     OR (OLD.estado='PUBLICADA' AND NEW.estado='ARQUIVADA')
     OR (OLD.estado='ARQUIVADA' AND NEW.estado='PUBLICADA')
   ) THEN RAISE EXCEPTION 'Transição cartográfica inválida.' USING ERRCODE='23514'; END IF;
   -- Defesa em profundidade até para DML administrativo direto. Função
   -- definida abaixo; executada apenas após a migration concluída.
   IF NEW.estado='APROVADA' OR NEW.estado='PUBLICADA' THEN
     PERFORM territorio_previa.validar_publicacao_cartografica(NEW.municipio_id,NEW.id,OLD.estado<>'ARQUIVADA');
   END IF;
   NEW.modificado_em:=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.guardar_versao_cartografica() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versoes_cartograficas_guard BEFORE INSERT OR UPDATE OR DELETE ON territorio_previa.versoes_cartograficas
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.guardar_versao_cartografica();
CREATE FUNCTION territorio_previa.auditar_versao_cartografica()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO territorio_previa.versao_cartografica_eventos(municipio_id,versao_id,versao_estado,estado_anterior,estado_novo,srid_confirmado,evidencia_crs,justificativa)
 VALUES(NEW.municipio_id,NEW.id,NEW.versao_estado,CASE WHEN TG_OP='UPDATE' THEN OLD.estado END,NEW.estado,NEW.srid_confirmado,NEW.evidencia_crs,NEW.justificativa_estado);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.auditar_versao_cartografica() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versoes_cartograficas_audit AFTER INSERT OR UPDATE ON territorio_previa.versoes_cartograficas
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.auditar_versao_cartografica();

CREATE FUNCTION territorio_previa.validar_feicao_versao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v territorio_previa.versoes_cartograficas%ROWTYPE; c territorio_previa.contornos%ROWTYPE;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 SELECT * INTO v FROM territorio_previa.versoes_cartograficas x WHERE x.municipio_id=NEW.municipio_id AND x.id=NEW.versao_id FOR UPDATE;
 IF NOT FOUND OR v.estado<>'RASCUNHO' OR v.srid_confirmado IS NULL THEN
   RAISE EXCEPTION 'Revisão de feição exige rascunho com CRS explicitamente confirmado.' USING ERRCODE='23514';
 END IF;
 IF (v.arquivo_sha256,v.parser_versao) IS DISTINCT FROM (NEW.arquivo_sha256,NEW.parser_versao) THEN
   RAISE EXCEPTION 'Origem não corresponde à versão.' USING ERRCODE='23514';
 END IF;
 SELECT * INTO c FROM territorio_previa.contornos x
  WHERE (x.municipio_id,x.arquivo_sha256,x.parser_versao,x.entidade_indice)=(NEW.municipio_id,NEW.arquivo_sha256,NEW.parser_versao,NEW.entidade_indice);
 IF NOT FOUND THEN RAISE EXCEPTION 'Contorno não pertence à versão.' USING ERRCODE='23503'; END IF;
 IF NEW.decisao='INCLUIR' THEN
   IF c.status_extracao<>'extraido' OR c.original IS NULL OR NOT extensions.ST_IsValid(c.original) THEN
      RAISE EXCEPTION 'Contorno inválido/revisão obrigatória não pode publicar geometria.' USING ERRCODE='23514';
   END IF;
   IF c.camada='Lotes_Urbanos' THEN
      IF NEW.municipal_lot_id IS NULL OR NEW.municipal_building_id IS NOT NULL OR NOT EXISTS(
        SELECT 1 FROM territorio_previa.lote_origens o JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(o.municipio_id,o.municipal_lot_id)
         WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)=(c.municipio_id,c.arquivo_sha256,c.parser_versao,c.entidade_indice)
          AND o.municipal_lot_id=NEW.municipal_lot_id AND l.registration_status<>'INATIVO'
      ) THEN RAISE EXCEPTION 'Identidade estável de lote não revisada para este contorno.' USING ERRCODE='23514'; END IF;
   ELSE
      IF NEW.municipal_building_id IS NULL OR NEW.municipal_lot_id IS NOT NULL OR NOT EXISTS(
        SELECT 1 FROM territorio_previa.edificacao_origens o JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(o.municipio_id,o.municipal_building_id)
         WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)=(c.municipio_id,c.arquivo_sha256,c.parser_versao,c.entidade_indice)
          AND o.municipal_building_id=NEW.municipal_building_id AND b.registration_status<>'INATIVA'
      ) THEN RAISE EXCEPTION 'Identidade estável de edificação não revisada para este contorno.' USING ERRCODE='23514'; END IF;
   END IF;
   -- Não aceitar geometria fornecida pelo cliente; sempre derivar da origem.
   IF NEW.geometria_wgs84 IS NOT NULL THEN RAISE EXCEPTION 'Geometria de saída não deve ser fornecida.' USING ERRCODE='23514'; END IF;
   NEW.geometria_wgs84:=extensions.ST_Transform(extensions.ST_SetSRID(c.original,v.srid_confirmado),4326);
   IF extensions.ST_IsEmpty(NEW.geometria_wgs84) OR NOT extensions.ST_IsValid(NEW.geometria_wgs84)
     OR extensions.ST_XMin(NEW.geometria_wgs84)<-180 OR extensions.ST_XMax(NEW.geometria_wgs84)>180
     OR extensions.ST_YMin(NEW.geometria_wgs84)<-90 OR extensions.ST_YMax(NEW.geometria_wgs84)>90 THEN
      RAISE EXCEPTION 'Geometria transformada inválida ou fora dos limites; revisar sem reparar automaticamente.' USING ERRCODE='23514';
   END IF;
 ELSE
   IF NEW.municipal_lot_id IS NOT NULL OR NEW.municipal_building_id IS NOT NULL OR NEW.geometria_wgs84 IS NOT NULL THEN
     RAISE EXCEPTION 'Exclusão cartográfica não atribui identidade ou geometria.' USING ERRCODE='23514';
   END IF;
 END IF;
 NEW.registrado_por_db:=session_user; NEW.registrado_em:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.validar_feicao_versao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versao_feicoes_validar BEFORE INSERT ON territorio_previa.versao_cartografica_feicoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_feicao_versao();

CREATE FUNCTION territorio_previa.validar_omissao_versao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v territorio_previa.versoes_cartograficas%ROWTYPE;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 SELECT * INTO v FROM territorio_previa.versoes_cartograficas x WHERE x.municipio_id=NEW.municipio_id AND x.id=NEW.versao_id FOR UPDATE;
 IF NOT FOUND OR v.estado<>'RASCUNHO' OR v.base_publicada_id IS DISTINCT FROM NEW.versao_base_id THEN
   RAISE EXCEPTION 'Omissão exige versão base publicada do rascunho.' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=NEW.municipio_id
    AND f.versao_id=NEW.versao_base_id AND f.entidade_indice=NEW.entidade_base_indice AND f.decisao='INCLUIR') THEN
   RAISE EXCEPTION 'Feição anterior não foi publicada.' USING ERRCODE='23514';
 END IF;
 NEW.registrado_por_db:=session_user;NEW.registrado_em:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.validar_omissao_versao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER versao_omissoes_validar BEFORE INSERT ON territorio_previa.versao_cartografica_omissoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_omissao_versao();

CREATE FUNCTION territorio_previa.abrir_versao_cartografica(p_municipio_id uuid,p_id uuid,p_hash text,p_parser text,p_justificativa text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_base uuid;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 PERFORM 1 FROM public.municipios m WHERE m.id=p_municipio_id AND m.ativo IS TRUE FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Município ativo obrigatório.' USING ERRCODE='23503'; END IF;
 SELECT id INTO v_base FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND estado='PUBLICADA';
 INSERT INTO territorio_previa.versoes_cartograficas(municipio_id,id,arquivo_sha256,parser_versao,base_publicada_id,justificativa_estado)
 VALUES(p_municipio_id,p_id,p_hash,p_parser,v_base,btrim(p_justificativa));
 RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.abrir_versao_cartografica(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.confirmar_crs_cartografico(p_municipio_id uuid,p_versao_id uuid,p_versao_estado integer,p_srid integer,p_evidencia text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 IF p_srid IS NULL OR p_srid<=0 OR p_evidencia IS NULL OR btrim(p_evidencia)='' THEN
   RAISE EXCEPTION 'CRS explícito confirmado e evidência obrigatórios; candidato não é confirmação.' USING ERRCODE='23514';
 END IF;
 UPDATE territorio_previa.versoes_cartograficas SET srid_confirmado=p_srid,evidencia_crs=btrim(p_evidencia),
   versao_estado=versao_estado+1,justificativa_estado='Confirmação administrativa documentada de CRS'
 WHERE municipio_id=p_municipio_id AND id=p_versao_id AND estado='RASCUNHO'
   AND versao_estado=p_versao_estado AND srid_confirmado IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Versão ausente, obsoleta ou CRS já confirmado.' USING ERRCODE='40001'; END IF;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.confirmar_crs_cartografico(uuid,uuid,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION territorio_previa.revisar_feicao_cartografica(p_municipio_id uuid,p_versao_id uuid,p_indice integer,
 p_decisao text,p_lote_id uuid,p_edificacao_id uuid,p_justificativa text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v territorio_previa.versoes_cartograficas%ROWTYPE;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 SELECT * INTO v FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND id=p_versao_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Versão não encontrada no município.' USING ERRCODE='42501'; END IF;
 INSERT INTO territorio_previa.versao_cartografica_feicoes(municipio_id,versao_id,arquivo_sha256,parser_versao,entidade_indice,decisao,municipal_lot_id,municipal_building_id,justificativa)
  VALUES(p_municipio_id,p_versao_id,v.arquivo_sha256,v.parser_versao,p_indice,p_decisao,p_lote_id,p_edificacao_id,btrim(p_justificativa));
END $$;
REVOKE ALL ON FUNCTION territorio_previa.revisar_feicao_cartografica(uuid,uuid,integer,text,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.registrar_omissao_cartografica(p_municipio_id uuid,p_versao_id uuid,p_indice_base integer,p_justificativa text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_base uuid;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 SELECT base_publicada_id INTO v_base FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND id=p_versao_id FOR UPDATE;
 IF NOT FOUND OR v_base IS NULL THEN RAISE EXCEPTION 'Versão sem base anterior.' USING ERRCODE='23514'; END IF;
 INSERT INTO territorio_previa.versao_cartografica_omissoes(municipio_id,versao_id,versao_base_id,entidade_base_indice,justificativa)
 VALUES(p_municipio_id,p_versao_id,v_base,p_indice_base,btrim(p_justificativa));
END $$;
REVOKE ALL ON FUNCTION territorio_previa.registrar_omissao_cartografica(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;

-- Comparação por UUID de identidade, jamais por handle ou índice DXF.
CREATE FUNCTION territorio_previa.comparar_versoes_cartograficas(p_municipio_id uuid,p_anterior uuid,p_nova uuid)
RETURNS TABLE(identidade_id uuid,tipo text,mudanca text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 WITH a AS (SELECT coalesce(municipal_lot_id,municipal_building_id) AS id, CASE WHEN municipal_lot_id IS NOT NULL THEN 'LOTE' ELSE 'EDIFICACAO' END AS tipo,geometria_wgs84 AS g
  FROM territorio_previa.versao_cartografica_feicoes WHERE municipio_id=p_municipio_id AND versao_id=p_anterior AND decisao='INCLUIR'),
 n AS (SELECT coalesce(municipal_lot_id,municipal_building_id) AS id, CASE WHEN municipal_lot_id IS NOT NULL THEN 'LOTE' ELSE 'EDIFICACAO' END AS tipo,geometria_wgs84 AS g
  FROM territorio_previa.versao_cartografica_feicoes WHERE municipio_id=p_municipio_id AND versao_id=p_nova AND decisao='INCLUIR')
 SELECT coalesce(a.id,n.id),coalesce(a.tipo,n.tipo),
  CASE WHEN a.id IS NULL THEN 'ADICIONADA' WHEN n.id IS NULL THEN 'OMITIDA'
       WHEN extensions.ST_Equals(a.g,n.g) THEN 'INALTERADA' ELSE 'ALTERADA' END
 FROM a FULL JOIN n ON (a.id,a.tipo)=(n.id,n.tipo)
 ORDER BY 2,1
$$;
REVOKE ALL ON FUNCTION territorio_previa.comparar_versoes_cartograficas(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION territorio_previa.validar_publicacao_cartografica(p_municipio_id uuid,p_versao_id uuid,p_verificar_omissoes boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v territorio_previa.versoes_cartograficas%ROWTYPE;
BEGIN
 SELECT * INTO v FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND id=p_versao_id;
 IF NOT FOUND OR v.srid_confirmado IS NULL THEN RAISE EXCEPTION 'Versão/CRS não disponível.' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM territorio_previa.contornos c
   WHERE (c.municipio_id,c.arquivo_sha256,c.parser_versao)=(v.municipio_id,v.arquivo_sha256,v.parser_versao)
     AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f
       WHERE f.municipio_id=v.municipio_id AND f.versao_id=v.id AND f.entidade_indice=c.entidade_indice)) THEN
   RAISE EXCEPTION 'Toda feição precisa de revisão inclusiva ou exclusão justificada.' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=v.municipio_id AND f.versao_id=v.id AND f.municipal_lot_id IS NOT NULL) THEN
   RAISE EXCEPTION 'Versão sem nenhum lote incluído não pode ser publicada.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f
  LEFT JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(f.municipio_id,f.municipal_lot_id)
  LEFT JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(f.municipio_id,f.municipal_building_id)
  WHERE f.municipio_id=v.municipio_id AND f.versao_id=v.id AND f.decisao='INCLUIR'
    AND (l.registration_status='INATIVO' OR b.registration_status='INATIVA')) THEN
   RAISE EXCEPTION 'Versão inclui identidade inativa; revise antes de publicar.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f
   JOIN public.municipal_building_lot_links bl ON (bl.municipio_id,bl.municipal_building_id)=(f.municipio_id,f.municipal_building_id)
    WHERE f.municipio_id=v.municipio_id AND f.versao_id=v.id AND f.decisao='INCLUIR' AND bl.municipal_lot_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes fl WHERE fl.municipio_id=v.municipio_id
       AND fl.versao_id=v.id AND fl.municipal_lot_id=bl.municipal_lot_id)) THEN
   RAISE EXCEPTION 'Edificação incluída refere-se a lote ausente da versão.' USING ERRCODE='23514';
 END IF;
 IF p_verificar_omissoes AND v.base_publicada_id IS NOT NULL AND EXISTS(
  SELECT 1 FROM territorio_previa.versao_cartografica_feicoes a
  WHERE a.municipio_id=v.municipio_id AND a.versao_id=v.base_publicada_id AND a.decisao='INCLUIR'
  AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes n WHERE n.municipio_id=v.municipio_id
    AND n.versao_id=v.id AND n.decisao='INCLUIR' AND ((a.municipal_lot_id IS NOT NULL AND a.municipal_lot_id=n.municipal_lot_id)
      OR (a.municipal_building_id IS NOT NULL AND a.municipal_building_id=n.municipal_building_id)))
  AND NOT EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_omissoes o WHERE o.municipio_id=v.municipio_id
     AND o.versao_id=v.id AND o.versao_base_id=v.base_publicada_id AND o.entidade_base_indice=a.entidade_indice)
 ) THEN RAISE EXCEPTION 'Identidades da versão anterior omitidas sem justificativa.' USING ERRCODE='23514'; END IF;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.validar_publicacao_cartografica(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.aprovar_versao_cartografica(p_municipio_id uuid,p_versao_id uuid,p_versao_estado integer,p_justificativa text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 PERFORM 1 FROM territorio_previa.versoes_cartograficas v WHERE v.municipio_id=p_municipio_id AND v.id=p_versao_id AND v.estado='RASCUNHO' AND v.versao_estado=p_versao_estado FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rascunho ausente ou versão obsoleta.' USING ERRCODE='40001'; END IF;
 PERFORM territorio_previa.validar_publicacao_cartografica(p_municipio_id,p_versao_id,true);
 UPDATE territorio_previa.versoes_cartograficas SET estado='APROVADA',versao_estado=versao_estado+1,justificativa_estado=btrim(p_justificativa)
  WHERE municipio_id=p_municipio_id AND id=p_versao_id;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.aprovar_versao_cartografica(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.cancelar_versao_cartografica(p_municipio_id uuid,p_versao_id uuid,p_versao_estado integer,p_justificativa text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 UPDATE territorio_previa.versoes_cartograficas SET estado='CANCELADA',versao_estado=versao_estado+1,justificativa_estado=btrim(p_justificativa)
 WHERE municipio_id=p_municipio_id AND id=p_versao_id AND estado IN ('RASCUNHO','APROVADA') AND versao_estado=p_versao_estado;
 IF NOT FOUND THEN RAISE EXCEPTION 'Versão não cancelável ou obsoleta.' USING ERRCODE='40001'; END IF;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.cancelar_versao_cartografica(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.publicar_versao_cartografica(
 p_municipio_id uuid,p_versao_id uuid,p_versao_estado integer,p_publicada_esperada uuid,p_restaurar boolean,p_justificativa text
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v territorio_previa.versoes_cartograficas%ROWTYPE; v_atual uuid;
BEGIN
 PERFORM territorio_previa.exigir_revisor_cartografia();
 IF p_restaurar IS NULL OR p_justificativa IS NULL OR btrim(p_justificativa)='' THEN
   RAISE EXCEPTION 'Decisão de publicação/restauração e justificativa obrigatórias.' USING ERRCODE='23514';
 END IF;
 PERFORM 1 FROM public.municipios m WHERE m.id=p_municipio_id AND m.ativo IS TRUE FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Município ativo obrigatório.' USING ERRCODE='23503'; END IF;
 SELECT id INTO v_atual FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND estado='PUBLICADA';
 IF v_atual IS DISTINCT FROM p_publicada_esperada THEN RAISE EXCEPTION 'Versão publicada mudou; revise novamente.' USING ERRCODE='40001'; END IF;
 SELECT * INTO v FROM territorio_previa.versoes_cartograficas WHERE municipio_id=p_municipio_id AND id=p_versao_id FOR UPDATE;
 IF NOT FOUND OR v.versao_estado IS DISTINCT FROM p_versao_estado THEN RAISE EXCEPTION 'Versão não encontrada ou obsoleta.' USING ERRCODE='40001'; END IF;
 IF (NOT p_restaurar AND (v.estado<>'APROVADA' OR v.base_publicada_id IS DISTINCT FROM v_atual))
    OR (p_restaurar AND v.estado<>'ARQUIVADA') THEN
   RAISE EXCEPTION 'Publicação exige versão aprovada contra a base atual; restauração exige arquivada.' USING ERRCODE='23514';
 END IF;
 -- Locks de identidade evitam inativação concorrente durante a troca.
 PERFORM 1 FROM public.municipal_buildings b WHERE b.municipio_id=p_municipio_id
   AND EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=b.municipio_id AND f.versao_id=p_versao_id AND f.municipal_building_id=b.id)
 ORDER BY b.id FOR SHARE;
 PERFORM 1 FROM public.municipal_lots l WHERE l.municipio_id=p_municipio_id
   AND EXISTS(SELECT 1 FROM territorio_previa.versao_cartografica_feicoes f WHERE f.municipio_id=l.municipio_id AND f.versao_id=p_versao_id AND f.municipal_lot_id=l.id)
 ORDER BY l.id FOR SHARE;
 PERFORM territorio_previa.validar_publicacao_cartografica(p_municipio_id,p_versao_id,NOT p_restaurar);
 IF v_atual IS NOT NULL THEN
   UPDATE territorio_previa.versoes_cartograficas SET estado='ARQUIVADA',versao_estado=versao_estado+1,
     justificativa_estado='Substituída pela versão '||p_versao_id::text||': '||btrim(p_justificativa)
    WHERE municipio_id=p_municipio_id AND id=v_atual;
 END IF;
 UPDATE territorio_previa.versoes_cartograficas SET estado='PUBLICADA',versao_estado=versao_estado+1,
   justificativa_estado=(CASE WHEN p_restaurar THEN 'Restauração: ' ELSE 'Publicação: ' END)||btrim(p_justificativa)
  WHERE municipio_id=p_municipio_id AND id=p_versao_id;
 RETURN p_versao_id;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.publicar_versao_cartografica(uuid,uuid,integer,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
