-- Fase 1.4: relação administrativa explícita lote–edificação.
-- Um lote pode receber várias edificações; uma edificação tem no máximo
-- um lote operacional de referência, sem inferir domínio, moradia ou ocupação.
BEGIN;
DO $$
BEGIN
  IF to_regclass('territorio_previa.edificacao_origens') IS NULL
    OR to_regclass('territorio_previa.lote_origens') IS NULL
    OR to_regclass('public.municipal_buildings') IS NULL THEN
    RAISE EXCEPTION 'Aplique e homologue a Fase 1.3 antes da Fase 1.4.';
  END IF;
END
$$;

-- Eventos imutáveis: chave de operação para replay e versão por edificação.
CREATE TABLE territorio_previa.edificacao_lote_revisoes (
  municipio_id uuid NOT NULL,
  operacao_id uuid NOT NULL,
  municipal_building_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  acao text NOT NULL CHECK(acao IN ('VINCULAR','TRANSFERIR','DESVINCULAR')),
  lote_anterior_id uuid,
  lote_novo_id uuid,
  versao_edificacao_esperada integer NOT NULL CHECK(versao_edificacao_esperada>0),
  versao_lote_novo_esperada integer CHECK(versao_lote_novo_esperada>0),
  justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
  registrado_por_db name NOT NULL DEFAULT session_user,
  registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(municipio_id,operacao_id),
  UNIQUE(municipio_id,municipal_building_id,version),
  FOREIGN KEY(municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(municipio_id,lote_anterior_id) REFERENCES public.municipal_lots(municipio_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(municipio_id,lote_novo_id) REFERENCES public.municipal_lots(municipio_id,id) ON DELETE RESTRICT,
  CHECK(
    (acao='VINCULAR' AND lote_anterior_id IS NULL AND lote_novo_id IS NOT NULL AND versao_lote_novo_esperada IS NOT NULL)
    OR (acao='TRANSFERIR' AND lote_anterior_id IS NOT NULL AND lote_novo_id IS NOT NULL AND lote_anterior_id<>lote_novo_id AND versao_lote_novo_esperada IS NOT NULL)
    OR (acao='DESVINCULAR' AND lote_anterior_id IS NOT NULL AND lote_novo_id IS NULL AND versao_lote_novo_esperada IS NULL)
  )
);
ALTER TABLE territorio_previa.edificacao_lote_revisoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.edificacao_lote_revisoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_lote_revisoes_preservar
  BEFORE UPDATE OR DELETE ON territorio_previa.edificacao_lote_revisoes
  FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

-- Projeção da última revisão; linha e versão preservadas ao desvincular.
-- Ausência de linha significa "ainda não revisada"; lote nulo significa
-- desvinculação explícita. Não há endereço, domicílio, família ou geometria aqui.
CREATE TABLE public.municipal_building_lot_links (
  municipio_id uuid NOT NULL,
  municipal_building_id uuid NOT NULL,
  municipal_lot_id uuid,
  version integer NOT NULL CHECK(version>0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(municipio_id,municipal_building_id),
  FOREIGN KEY(municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(municipio_id,municipal_lot_id) REFERENCES public.municipal_lots(municipio_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(municipio_id,municipal_building_id,version)
    REFERENCES territorio_previa.edificacao_lote_revisoes(municipio_id,municipal_building_id,version) ON DELETE RESTRICT
);
COMMENT ON TABLE public.municipal_building_lot_links IS
  'Relação operacional revisada, não domínio fundiário ou prova de moradia; uma construção tem no máximo um lote de referência.';
CREATE INDEX municipal_building_lot_links_lote_idx ON public.municipal_building_lot_links(municipio_id,municipal_lot_id)
 WHERE municipal_lot_id IS NOT NULL;
ALTER TABLE public.municipal_building_lot_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.municipal_building_lot_links FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY municipal_building_lot_links_read_manager ON public.municipal_building_lot_links FOR SELECT TO authenticated
  USING(public.municipal_lot_registry_can_manage() AND app_private.has_municipio_access(municipio_id));
GRANT SELECT ON public.municipal_building_lot_links TO authenticated;

-- Nesta fase, revisão é uma operação administrativa do proprietário do DB,
-- sem JWT e sem SET ROLE. Nenhum endpoint de aplicação é exposto.
CREATE FUNCTION territorio_previa.exigir_revisor_lote_edificacao()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF session_user IS DISTINCT FROM (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.municipal_building_lot_links'::regclass)
    OR current_setting('role',true) IS DISTINCT FROM 'none' OR auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Revisão lote–edificação restrita à sessão administrativa do proprietário do banco.' USING ERRCODE='42501';
  END IF;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.exigir_revisor_lote_edificacao() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION territorio_previa.validar_revisao_lote_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  v_building_version integer;
  v_building_status text;
  v_lot_version integer;
  v_lot_status text;
  v_old_lot uuid;
  v_old_version integer;
BEGIN
  PERFORM territorio_previa.exigir_revisor_lote_edificacao();
  IF NOT EXISTS(SELECT 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE) THEN
    RAISE EXCEPTION 'Município explícito e ativo obrigatório.' USING ERRCODE='23503';
  END IF;
  -- Ordem de locks compartilhada: edificação primeiro, lote de destino depois.
  SELECT b.version,b.registration_status INTO v_building_version,v_building_status
    FROM public.municipal_buildings b WHERE b.municipio_id=NEW.municipio_id AND b.id=NEW.municipal_building_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edificação não pertence ao município.' USING ERRCODE='42501'; END IF;
  IF v_building_version IS DISTINCT FROM NEW.versao_edificacao_esperada THEN
    RAISE EXCEPTION 'Versão da edificação mudou.' USING ERRCODE='40001';
  END IF;
  SELECT l.municipal_lot_id,l.version INTO v_old_lot,v_old_version
    FROM public.municipal_building_lot_links l WHERE l.municipio_id=NEW.municipio_id AND l.municipal_building_id=NEW.municipal_building_id;
  IF NEW.version IS DISTINCT FROM coalesce(v_old_version,0)+1 OR NEW.lote_anterior_id IS DISTINCT FROM v_old_lot THEN
    RAISE EXCEPTION 'Vínculo anterior divergente ou versão obsoleta.' USING ERRCODE='40001';
  END IF;
  IF NEW.lote_novo_id IS NOT NULL THEN
    IF v_building_status='INATIVA' THEN
      RAISE EXCEPTION 'Edificação inativa não pode ser vinculada.' USING ERRCODE='23514';
    END IF;
    SELECT l.version,l.registration_status INTO v_lot_version,v_lot_status
      FROM public.municipal_lots l WHERE l.municipio_id=NEW.municipio_id AND l.id=NEW.lote_novo_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lote não pertence ao município.' USING ERRCODE='42501'; END IF;
    IF v_lot_status='INATIVO' THEN RAISE EXCEPTION 'Lote inativo não pode receber edificação.' USING ERRCODE='23514'; END IF;
    IF v_lot_version IS DISTINCT FROM NEW.versao_lote_novo_esperada THEN
      RAISE EXCEPTION 'Versão do lote mudou.' USING ERRCODE='40001';
    END IF;
  END IF;
  NEW.registrado_por_db:=session_user;
  NEW.registrado_em:=clock_timestamp();
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.validar_revisao_lote_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_lote_revisoes_validar BEFORE INSERT ON territorio_previa.edificacao_lote_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_revisao_lote_edificacao();

CREATE FUNCTION territorio_previa.guardar_projecao_lote_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM territorio_previa.exigir_revisor_lote_edificacao();
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Desvincule por revisão; não remova a relação.' USING ERRCODE='23514'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN RAISE EXCEPTION 'A projeção começa na versão 1.' USING ERRCODE='40001'; END IF;
  ELSE
    IF NEW.municipio_id IS DISTINCT FROM OLD.municipio_id OR NEW.municipal_building_id IS DISTINCT FROM OLD.municipal_building_id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Identidade da relação não pode ser alterada.' USING ERRCODE='23514';
    END IF;
    IF NEW.version IS DISTINCT FROM OLD.version+1 THEN
      RAISE EXCEPTION 'A versão da relação deve avançar de forma sequencial.' USING ERRCODE='40001';
    END IF;
    NEW.updated_at:=clock_timestamp();
  END IF;
  IF NOT EXISTS(SELECT 1 FROM territorio_previa.edificacao_lote_revisoes r WHERE r.municipio_id=NEW.municipio_id
    AND r.municipal_building_id=NEW.municipal_building_id AND r.version=NEW.version
    AND r.lote_novo_id IS NOT DISTINCT FROM NEW.municipal_lot_id) THEN
    RAISE EXCEPTION 'Projeção deve corresponder a revisão explícita registrada.' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.guardar_projecao_lote_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_building_lot_links_guard BEFORE INSERT OR UPDATE OR DELETE ON public.municipal_building_lot_links
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.guardar_projecao_lote_edificacao();

-- Evento e projeção sempre na mesma transação, inclusive quando é revisão
-- inserida administrativamente. Não será possível manter evento órfão.
CREATE FUNCTION territorio_previa.projetar_revisao_lote_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.version=1 THEN
    INSERT INTO public.municipal_building_lot_links(municipio_id,municipal_building_id,municipal_lot_id,version)
      VALUES(NEW.municipio_id,NEW.municipal_building_id,NEW.lote_novo_id,NEW.version);
  ELSE
    UPDATE public.municipal_building_lot_links l SET municipal_lot_id=NEW.lote_novo_id,version=NEW.version
      WHERE l.municipio_id=NEW.municipio_id AND l.municipal_building_id=NEW.municipal_building_id AND l.version=NEW.version-1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Projeção anterior não encontrada.' USING ERRCODE='40001'; END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.projetar_revisao_lote_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_lote_revisoes_projetar AFTER INSERT ON territorio_previa.edificacao_lote_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.projetar_revisao_lote_edificacao();

CREATE FUNCTION territorio_previa.revisar_vinculo_lote_edificacao(
  p_municipio_id uuid,p_operacao_id uuid,p_edificacao_id uuid,p_acao text,
  p_lote_destino_id uuid,p_versao_vinculo_esperada integer,p_versao_edificacao_esperada integer,
  p_versao_lote_destino_esperada integer,p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  v_replay territorio_previa.edificacao_lote_revisoes%ROWTYPE;
  v_old_lot uuid;
  v_old_version integer;
  v_new_version integer;
BEGIN
  PERFORM territorio_previa.exigir_revisor_lote_edificacao();
  IF p_operacao_id IS NULL OR p_edificacao_id IS NULL OR p_municipio_id IS NULL
    OR p_versao_vinculo_esperada IS NULL OR p_versao_vinculo_esperada<0
    OR p_versao_edificacao_esperada IS NULL OR p_versao_edificacao_esperada<1
    OR p_acao IS NULL OR p_acao NOT IN ('VINCULAR','TRANSFERIR','DESVINCULAR')
    OR p_justificativa IS NULL OR btrim(p_justificativa)='' THEN
    RAISE EXCEPTION 'Identidades, ação, versões esperadas e justificativa são obrigatórias.' USING ERRCODE='23514';
  END IF;
  -- Serializar decisão por edificação. A PK de operação também impede
  -- reutilização concorrente do mesmo ID para outra edificação.
  PERFORM 1 FROM public.municipal_buildings b WHERE b.municipio_id=p_municipio_id AND b.id=p_edificacao_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edificação fora do município.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_replay FROM territorio_previa.edificacao_lote_revisoes r
    WHERE r.municipio_id=p_municipio_id AND r.operacao_id=p_operacao_id;
  IF FOUND THEN
    IF v_replay.municipal_building_id IS DISTINCT FROM p_edificacao_id OR v_replay.acao IS DISTINCT FROM p_acao
      OR v_replay.lote_novo_id IS DISTINCT FROM p_lote_destino_id OR v_replay.version-1 IS DISTINCT FROM p_versao_vinculo_esperada
      OR v_replay.versao_edificacao_esperada IS DISTINCT FROM p_versao_edificacao_esperada
      OR v_replay.versao_lote_novo_esperada IS DISTINCT FROM p_versao_lote_destino_esperada
      OR v_replay.justificativa IS DISTINCT FROM btrim(p_justificativa) THEN
      RAISE EXCEPTION 'Identificador de operação já usado com outra decisão.' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('operacao_id',v_replay.operacao_id,'municipal_building_id',v_replay.municipal_building_id,
      'municipal_lot_id',v_replay.lote_novo_id,'version',v_replay.version);
  END IF;
  SELECT l.municipal_lot_id,l.version INTO v_old_lot,v_old_version FROM public.municipal_building_lot_links l
    WHERE l.municipio_id=p_municipio_id AND l.municipal_building_id=p_edificacao_id;
  IF coalesce(v_old_version,0) IS DISTINCT FROM p_versao_vinculo_esperada THEN
    RAISE EXCEPTION 'Versão do vínculo mudou; recarregue antes de revisar.' USING ERRCODE='40001';
  END IF;
  v_new_version:=coalesce(v_old_version,0)+1;
  INSERT INTO territorio_previa.edificacao_lote_revisoes(municipio_id,operacao_id,municipal_building_id,version,acao,
     lote_anterior_id,lote_novo_id,versao_edificacao_esperada,versao_lote_novo_esperada,justificativa)
    VALUES(p_municipio_id,p_operacao_id,p_edificacao_id,v_new_version,p_acao,
     v_old_lot,p_lote_destino_id,p_versao_edificacao_esperada,p_versao_lote_destino_esperada,btrim(p_justificativa));
  RETURN jsonb_build_object('operacao_id',p_operacao_id,'municipal_building_id',p_edificacao_id,
    'municipal_lot_id',p_lote_destino_id,'version',v_new_version);
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.revisar_vinculo_lote_edificacao(uuid,uuid,uuid,text,uuid,integer,integer,integer,text)
 FROM PUBLIC,anon,authenticated,service_role;

-- Não permitir inativação com relação vigente. A troca/remoção é
-- revisão expressa anterior; não apagar relação silenciosamente.
CREATE FUNCTION territorio_previa.impedir_inativacao_com_vinculo()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME='municipal_buildings' AND NEW.registration_status='INATIVA' AND OLD.registration_status IS DISTINCT FROM NEW.registration_status THEN
    IF EXISTS(SELECT 1 FROM public.municipal_building_lot_links l WHERE l.municipio_id=NEW.municipio_id AND l.municipal_building_id=NEW.id AND l.municipal_lot_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Desvincule a edificação por revisão antes de inativá-la.' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='municipal_lots' AND NEW.registration_status='INATIVO' AND OLD.registration_status IS DISTINCT FROM NEW.registration_status THEN
    IF EXISTS(SELECT 1 FROM public.municipal_building_lot_links l WHERE l.municipio_id=NEW.municipio_id AND l.municipal_lot_id=NEW.id) THEN
      RAISE EXCEPTION 'Revise os vínculos de edificações antes de inativar o lote.' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION territorio_previa.impedir_inativacao_com_vinculo() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_buildings_guard_inativacao BEFORE UPDATE OF registration_status ON public.municipal_buildings
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.impedir_inativacao_com_vinculo();
CREATE TRIGGER municipal_lots_guard_inativacao_edificacoes BEFORE UPDATE OF registration_status ON public.municipal_lots
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.impedir_inativacao_com_vinculo();

-- Sugestões espaciais estritamente privadas e por versão comum de origem.
-- Interseção bruta SRID 0 não confirma datum, propriedade, destino ou
-- vínculo. Pode produzir múltiplos candidatos e nunca grava relações.
CREATE FUNCTION territorio_previa.sugerir_lotes_edificacao(
 p_municipio_id uuid,p_edificacao_id uuid,p_arquivo_sha256 text,p_parser_versao text
) RETURNS TABLE(municipal_lot_id uuid,relacao_geometrica text,fracao_area_bruta double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT l.id,
     CASE WHEN extensions.ST_Covers(lc.original,bc.original) THEN 'COBRE'
          WHEN extensions.ST_Touches(lc.original,bc.original) THEN 'TOCA'
          ELSE 'INTERSECTA' END,
     extensions.ST_Area(extensions.ST_Intersection(lc.original,bc.original))/nullif(extensions.ST_Area(bc.original),0)
  FROM territorio_previa.edificacao_origens bo
  JOIN public.municipal_buildings b ON (b.municipio_id,b.id)=(bo.municipio_id,bo.municipal_building_id)
  JOIN territorio_previa.contornos bc ON (bc.municipio_id,bc.arquivo_sha256,bc.parser_versao,bc.entidade_indice)
    =(bo.municipio_id,bo.arquivo_sha256,bo.parser_versao,bo.entidade_indice)
  JOIN territorio_previa.lote_origens lo ON (lo.municipio_id,lo.arquivo_sha256,lo.parser_versao)
    =(bo.municipio_id,bo.arquivo_sha256,bo.parser_versao)
  JOIN public.municipal_lots l ON (l.municipio_id,l.id)=(lo.municipio_id,lo.municipal_lot_id)
  JOIN territorio_previa.contornos lc ON (lc.municipio_id,lc.arquivo_sha256,lc.parser_versao,lc.entidade_indice)
    =(lo.municipio_id,lo.arquivo_sha256,lo.parser_versao,lo.entidade_indice)
  WHERE bo.municipio_id=p_municipio_id AND bo.municipal_building_id=p_edificacao_id
    AND bo.arquivo_sha256=p_arquivo_sha256 AND bo.parser_versao=p_parser_versao
    AND b.registration_status<>'INATIVA' AND l.registration_status<>'INATIVO'
    AND bc.original IS NOT NULL AND lc.original IS NOT NULL
    AND extensions.ST_IsValid(bc.original) AND extensions.ST_IsValid(lc.original)
    AND extensions.ST_Intersects(lc.original,bc.original)
  ORDER BY 3 DESC NULLS LAST,l.id
$$;
REVOKE ALL ON FUNCTION territorio_previa.sugerir_lotes_edificacao(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
