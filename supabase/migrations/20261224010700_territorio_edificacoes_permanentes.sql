-- Fase 1.3: identidade permanente de edifício independente de contorno e lote.
-- Não inferir endereço, domicílio, família, finalidade, ocupação ou associação.
BEGIN;
DO $$
BEGIN
  IF to_regclass('territorio_previa.lote_origens') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.municipal_lots'::regclass
      AND conname='municipal_lots_municipio_id_id_key') THEN
    RAISE EXCEPTION 'Aplique e homologue a Fase 1.2 antes da Fase 1.3.';
  END IF;
END
$$;

CREATE TABLE public.municipal_buildings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  municipio_id uuid NOT NULL REFERENCES public.municipios(id) ON DELETE RESTRICT,
  -- Estado administrativo da identidade, não determinação de uso nem datum.
  registration_status text NOT NULL DEFAULT 'PENDENTE'
    CHECK (registration_status IN ('PENDENTE','CONFIRMADA','INATIVA')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT municipal_buildings_municipio_id_id_key UNIQUE (municipio_id,id)
);
COMMENT ON TABLE public.municipal_buildings IS
 'Identidade municipal estável de construção, independente do DXF, da associação ao lote e do cadastro domiciliar.';
CREATE INDEX municipal_buildings_tenant_status_idx ON public.municipal_buildings(municipio_id,registration_status);
ALTER TABLE public.municipal_buildings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.municipal_buildings FROM PUBLIC, anon, authenticated, service_role;
-- Não disponibilizar às equipes de campo até existirem microárea/jornada e
-- política específica. A leitura de gestão exige papel e município.
CREATE POLICY municipal_buildings_read_managers ON public.municipal_buildings FOR SELECT TO authenticated
  USING (public.municipal_lot_registry_can_manage() AND app_private.has_municipio_access(municipio_id));
GRANT SELECT ON public.municipal_buildings TO authenticated;

CREATE TABLE territorio_previa.edificacao_origens (
  municipio_id uuid NOT NULL,
  municipal_building_id uuid NOT NULL,
  arquivo_sha256 text NOT NULL,
  parser_versao text NOT NULL,
  entidade_indice integer NOT NULL,
  justificativa text NOT NULL CHECK (length(btrim(justificativa))>0),
  registrado_por_db name NOT NULL DEFAULT session_user,
  registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (municipio_id,arquivo_sha256,parser_versao,entidade_indice),
  UNIQUE (municipio_id,municipal_building_id,arquivo_sha256,parser_versao),
  FOREIGN KEY (municipio_id,municipal_building_id)
    REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (municipio_id,arquivo_sha256,parser_versao,entidade_indice)
    REFERENCES territorio_previa.contornos(municipio_id,arquivo_sha256,parser_versao,entidade_indice) ON DELETE RESTRICT
);
ALTER TABLE territorio_previa.edificacao_origens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.edificacao_origens FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_origens_preservar BEFORE UPDATE OR DELETE ON territorio_previa.edificacao_origens
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE TABLE territorio_previa.edificacao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  municipio_id uuid NOT NULL,
  municipal_building_id uuid NOT NULL,
  acao text NOT NULL CHECK (acao IN ('CRIADA','ATUALIZADA')),
  registro_anterior jsonb,
  registro_novo jsonb NOT NULL,
  registrado_por_db name NOT NULL DEFAULT session_user,
  registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (municipio_id,municipal_building_id)
    REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT
);
CREATE INDEX edificacao_historico_building_time_idx
  ON territorio_previa.edificacao_historico(municipio_id,municipal_building_id,registrado_em DESC);
ALTER TABLE territorio_previa.edificacao_historico ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.edificacao_historico FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_historico_preservar BEFORE UPDATE OR DELETE ON territorio_previa.edificacao_historico
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE FUNCTION territorio_previa.guardar_identidade_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Identidade permanente da edificação não pode ser apagada.' USING ERRCODE='23514';
  END IF;
  IF session_user IS DISTINCT FROM (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.municipal_buildings'::regclass)
     OR current_setting('role',true) IS DISTINCT FROM 'none' OR auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Gravação da identidade de edificação ainda restrita à revisão administrativa do banco.' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE) THEN
    RAISE EXCEPTION 'Município explícito e ativo obrigatório.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.registration_status<>'PENDENTE' OR NEW.version<>1 THEN
      RAISE EXCEPTION 'Nova identidade inicia pendente na versão 1.' USING ERRCODE='23514';
    END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.municipio_id IS DISTINCT FROM OLD.municipio_id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Identidade permanente e município não podem ser alterados.' USING ERRCODE='23514';
    END IF;
    IF NEW.version IS DISTINCT FROM OLD.version+1 THEN
      RAISE EXCEPTION 'Revisão cadastral exige nova versão sequencial.' USING ERRCODE='40001';
    END IF;
    NEW.updated_at:=clock_timestamp();
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.guardar_identidade_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_buildings_guard BEFORE INSERT OR UPDATE OR DELETE ON public.municipal_buildings
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.guardar_identidade_edificacao();

CREATE FUNCTION territorio_previa.auditar_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO territorio_previa.edificacao_historico(municipio_id,municipal_building_id,acao,registro_novo)
      VALUES(NEW.municipio_id,NEW.id,'CRIADA',to_jsonb(NEW));
  ELSE
    INSERT INTO territorio_previa.edificacao_historico(municipio_id,municipal_building_id,acao,registro_anterior,registro_novo)
      VALUES(NEW.municipio_id,NEW.id,'ATUALIZADA',to_jsonb(OLD),to_jsonb(NEW));
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.auditar_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_buildings_history AFTER INSERT OR UPDATE ON public.municipal_buildings
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.auditar_edificacao();

CREATE FUNCTION territorio_previa.validar_origem_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  -- Ordem dos locks: importação, contorno (igual à fase anterior).
  PERFORM 1 FROM territorio_previa.importacoes i
   WHERE i.municipio_id=NEW.municipio_id AND i.arquivo_sha256=NEW.arquivo_sha256
     AND i.parser_versao=NEW.parser_versao FOR SHARE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Importação de origem inexistente.' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM territorio_previa.contornos c WHERE c.municipio_id=NEW.municipio_id
    AND c.arquivo_sha256=NEW.arquivo_sha256 AND c.parser_versao=NEW.parser_versao
    AND c.entidade_indice=NEW.entidade_indice AND c.camada='Edificacoes'
    AND c.status_extracao='extraido' AND c.original IS NOT NULL
    AND extensions.ST_IsValid(c.original) FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Origem não é contorno de edificação estrutural e geometricamente válido no mesmo município.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.validar_origem_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_origens_validar BEFORE INSERT ON territorio_previa.edificacao_origens
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_origem_edificacao();

CREATE FUNCTION territorio_previa.registrar_edificacao_revisada(
  p_municipio_id uuid,p_arquivo_sha256 text,p_parser_versao text,p_entidade_indice integer,
  p_justificativa text,p_decisao text,p_edificacao_id uuid DEFAULT NULL,p_expected_version integer DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_id uuid; v_version integer; v_status text;
BEGIN
  IF p_decisao IS NULL OR p_decisao NOT IN ('NOVA_EDIFICACAO','MESMA_EDIFICACAO')
    OR (p_decisao='NOVA_EDIFICACAO' AND p_edificacao_id IS NOT NULL)
    OR (p_decisao='MESMA_EDIFICACAO' AND p_edificacao_id IS NULL) THEN
    RAISE EXCEPTION 'Decisão explícita NOVA_EDIFICACAO ou MESMA_EDIFICACAO e identidade coerente obrigatórias.' USING ERRCODE='23514';
  END IF;
  IF p_justificativa IS NULL OR btrim(p_justificativa)='' THEN
    RAISE EXCEPTION 'Informe a justificativa da revisão.' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.municipios m WHERE m.id=p_municipio_id AND m.ativo IS TRUE) THEN
    RAISE EXCEPTION 'Município inexistente ou inativo.' USING ERRCODE='23503';
  END IF;
  PERFORM 1 FROM territorio_previa.importacoes i WHERE i.municipio_id=p_municipio_id AND i.arquivo_sha256=p_arquivo_sha256
     AND i.parser_versao=p_parser_versao FOR SHARE OF i;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Importação revisável não encontrada.' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM territorio_previa.contornos c WHERE c.municipio_id=p_municipio_id AND c.arquivo_sha256=p_arquivo_sha256
     AND c.parser_versao=p_parser_versao AND c.entidade_indice=p_entidade_indice
     AND c.camada='Edificacoes' AND c.status_extracao='extraido' AND c.original IS NOT NULL
     AND extensions.ST_IsValid(c.original) FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contorno válido de edificação não encontrado neste município.' USING ERRCODE='23514';
  END IF;
  SELECT o.municipal_building_id INTO v_id FROM territorio_previa.edificacao_origens o
   WHERE o.municipio_id=p_municipio_id AND o.arquivo_sha256=p_arquivo_sha256
     AND o.parser_versao=p_parser_versao AND o.entidade_indice=p_entidade_indice;
  IF FOUND THEN
    IF p_edificacao_id IS NOT NULL AND v_id IS DISTINCT FROM p_edificacao_id THEN
      RAISE EXCEPTION 'Origem já associada a outra edificação permanente; revisão obrigatória.' USING ERRCODE='23505';
    END IF;
    RETURN v_id;
  END IF;
  IF p_edificacao_id IS NULL THEN
    IF p_expected_version IS NOT NULL THEN
      RAISE EXCEPTION 'Edificação nova não admite versão esperada.' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.municipal_buildings(municipio_id) VALUES (p_municipio_id) RETURNING id INTO v_id;
  ELSE
    SELECT b.id,b.version,b.registration_status INTO v_id,v_version,v_status
      FROM public.municipal_buildings b WHERE b.id=p_edificacao_id AND b.municipio_id=p_municipio_id
      FOR UPDATE OF b;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Edificação não encontrada no município informado.' USING ERRCODE='42501';
    END IF;
    IF p_expected_version IS NULL OR p_expected_version IS DISTINCT FROM v_version THEN
      RAISE EXCEPTION 'Versão cadastral mudou; revise o vínculo.' USING ERRCODE='40001';
    END IF;
    IF v_status='INATIVA' THEN
      RAISE EXCEPTION 'Não vincular nova origem a edificação inativa sem revisão cadastral.' USING ERRCODE='23514';
    END IF;
  END IF;
  INSERT INTO territorio_previa.edificacao_origens(municipio_id,municipal_building_id,arquivo_sha256,parser_versao,entidade_indice,justificativa)
    VALUES (p_municipio_id,v_id,p_arquivo_sha256,p_parser_versao,p_entidade_indice,btrim(p_justificativa));
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.registrar_edificacao_revisada(uuid,text,text,integer,text,text,uuid,integer)
  FROM PUBLIC,anon,authenticated,service_role;

-- O contorno e a metadata originais são imutáveis quando usados por qualquer
-- identidade permanente. Preservar integralmente a guarda de lotes da fase 1.2.
CREATE OR REPLACE FUNCTION territorio_previa.preservar_contorno_referenciado()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM territorio_previa.lote_origens o
    WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao,OLD.entidade_indice)
  ) OR EXISTS (
    SELECT 1 FROM territorio_previa.edificacao_origens o
    WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao,o.entidade_indice)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao,OLD.entidade_indice)
  ) THEN
    RAISE EXCEPTION 'Contorno de origem já referenciado por identidade permanente.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION territorio_previa.preservar_importacao_referenciada()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM territorio_previa.lote_origens o
    WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao)
  ) OR EXISTS (
    SELECT 1 FROM territorio_previa.edificacao_origens o
    WHERE (o.municipio_id,o.arquivo_sha256,o.parser_versao)=(OLD.municipio_id,OLD.arquivo_sha256,OLD.parser_versao)
  ) THEN
    RAISE EXCEPTION 'Importação já referenciada por identidade permanente; registre nova versão.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
COMMIT;
