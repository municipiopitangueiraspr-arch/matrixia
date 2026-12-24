-- Fase 1.5: classificação operacional explícita, sem presumir domicílio
-- pela identidade do lote, contorno, edificação ou vínculo.
BEGIN;
DO $$
BEGIN
 IF to_regclass('public.municipal_building_lot_links') IS NULL OR to_regclass('public.municipal_lot_types') IS NULL THEN
   RAISE EXCEPTION 'Aplique e homologue a Fase 1.4 antes da Fase 1.5.';
 END IF;
END $$;

-- Reutilizar catálogo municipal existente (não criar tabela concorrente).
-- Não alterar categorias/labels legados nem presumir códigos oficiais e-SUS.
INSERT INTO public.municipal_lot_types(code,label,display_order)
 VALUES('USO_MISTO','Uso misto',140) ON CONFLICT(code) DO NOTHING;
CREATE TABLE territorio_previa.regras_uso_acs (
  property_type_code text PRIMARY KEY REFERENCES public.municipal_lot_types(code) ON DELETE RESTRICT,
  categoria_acs text NOT NULL CHECK(categoria_acs IN ('RESIDENCIAL_POTENCIAL','NAO_RESIDENCIAL','USO_MISTO','REVISAR')),
  permite_edificacao boolean NOT NULL,
  justificativa text NOT NULL CHECK(length(btrim(justificativa))>0)
);
INSERT INTO territorio_previa.regras_uso_acs(property_type_code,categoria_acs,permite_edificacao,justificativa) VALUES
 ('DOMICILIO','RESIDENCIAL_POTENCIAL',true,'Uso residencial potencial; ocupação e domicílios exigem cadastro próprio.'),
 ('COMERCIO','NAO_RESIDENCIAL',true,'Uso comercial confirmado; verificar eventual uso misto antes de concluir.'),
 ('TERRENO_BALDIO','NAO_RESIDENCIAL',false,'Lote sem construção; se houver edificação vinculada revisar divergência.'),
 ('PONTO_ESTRATEGICO','NAO_RESIDENCIAL',true,'Ponto operacional não residencial, sem inferir domicílio.'),
 ('ESCOLA','NAO_RESIDENCIAL',true,'Uso escolar confirmado.'),
 ('CRECHE','NAO_RESIDENCIAL',true,'Uso de creche confirmado.'),
 ('ABRIGO','REVISAR',true,'Uso coletivo exige avaliação específica, sem excluir nem contar automaticamente.'),
 ('INSTITUICAO_LONGA_PERMANENCIA','REVISAR',true,'Uso coletivo exige avaliação específica, sem excluir nem contar automaticamente.'),
 ('UNIDADE_PRISIONAL','REVISAR',true,'Uso coletivo exige avaliação específica, sem excluir nem contar automaticamente.'),
 ('DELEGACIA','NAO_RESIDENCIAL',true,'Uso institucional confirmado.'),
 ('ESTABELECIMENTO_RELIGIOSO','NAO_RESIDENCIAL',true,'Uso institucional confirmado.'),
 ('PREDIO_PUBLICO','NAO_RESIDENCIAL',true,'Uso público confirmado.'),
 ('OUTRO','REVISAR',true,'Outro uso precisa de avaliação explícita; não assumir residencial ou excluir.'),
 ('USO_MISTO','USO_MISTO',true,'Pode conter residência e outro uso; revisar unidades/domícilios separadamente.');
ALTER TABLE territorio_previa.regras_uso_acs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.regras_uso_acs FROM PUBLIC,anon,authenticated,service_role;

-- Uso da edificação é revisão independente da identidade, vínculo e do tipo
-- do lote. A ocupação é uma observação explícita, não inferência.
CREATE TABLE territorio_previa.edificacao_uso_revisoes (
 municipio_id uuid NOT NULL,
 operacao_id uuid NOT NULL,
 municipal_building_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 property_type_code text REFERENCES public.municipal_lot_types(code) ON DELETE RESTRICT,
 ocupacao text NOT NULL CHECK(ocupacao IN ('NAO_VERIFICADA','OCUPADA','DESOCUPADA')),
 versao_edificacao_esperada integer NOT NULL CHECK(versao_edificacao_esperada>0),
 justificativa text NOT NULL CHECK(length(btrim(justificativa))>0),
 registrado_por_db name NOT NULL DEFAULT session_user,
 registrado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,operacao_id),
 UNIQUE(municipio_id,municipal_building_id,version),
 FOREIGN KEY(municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
 CHECK(property_type_code IS NOT NULL OR ocupacao='NAO_VERIFICADA')
);
ALTER TABLE territorio_previa.edificacao_uso_revisoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON territorio_previa.edificacao_uso_revisoes FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_uso_revisoes_preservar BEFORE UPDATE OR DELETE ON territorio_previa.edificacao_uso_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.bloquear_reescrita_origem();

CREATE TABLE public.municipal_building_use_classifications (
 municipio_id uuid NOT NULL,
 municipal_building_id uuid NOT NULL,
 property_type_code text REFERENCES public.municipal_lot_types(code) ON DELETE RESTRICT,
 ocupacao text NOT NULL CHECK(ocupacao IN ('NAO_VERIFICADA','OCUPADA','DESOCUPADA')),
 version integer NOT NULL CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(municipio_id,municipal_building_id),
 FOREIGN KEY(municipio_id,municipal_building_id) REFERENCES public.municipal_buildings(municipio_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(municipio_id,municipal_building_id,version) REFERENCES territorio_previa.edificacao_uso_revisoes(municipio_id,municipal_building_id,version) ON DELETE RESTRICT,
 CHECK(property_type_code IS NOT NULL OR ocupacao='NAO_VERIFICADA')
);
COMMENT ON TABLE public.municipal_building_use_classifications IS
 'Uso operacional e observação de ocupação; não cria domicílio/família/pessoa nem qualifica automaticamente indicadores ACS.';
ALTER TABLE public.municipal_building_use_classifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.municipal_building_use_classifications FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY municipal_building_use_read_manager ON public.municipal_building_use_classifications FOR SELECT TO authenticated
 USING(public.municipal_lot_registry_can_manage() AND app_private.has_municipio_access(municipio_id));
GRANT SELECT ON public.municipal_building_use_classifications TO authenticated;

CREATE FUNCTION territorio_previa.exigir_revisor_uso_edificacao()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF session_user IS DISTINCT FROM (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid='public.municipal_building_use_classifications'::regclass)
  OR current_setting('role',true) IS DISTINCT FROM 'none' OR auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Revisão de uso ainda restrita ao proprietário do banco em sessão administrativa.' USING ERRCODE='42501';
 END IF;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.exigir_revisor_uso_edificacao() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION territorio_previa.validar_edificacao_uso_revisao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_version integer; v_status text; v_prev integer;
BEGIN
 PERFORM territorio_previa.exigir_revisor_uso_edificacao();
 IF NOT EXISTS(SELECT 1 FROM public.municipios m WHERE m.id=NEW.municipio_id AND m.ativo IS TRUE) THEN
   RAISE EXCEPTION 'Município explícito e ativo obrigatório.' USING ERRCODE='23503';
 END IF;
 SELECT b.version,b.registration_status INTO v_version,v_status FROM public.municipal_buildings b
 WHERE b.municipio_id=NEW.municipio_id AND b.id=NEW.municipal_building_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Edificação fora do município.' USING ERRCODE='42501'; END IF;
 IF v_status='INATIVA' THEN RAISE EXCEPTION 'Edificação inativa não admite revisão de uso.' USING ERRCODE='23514'; END IF;
 IF v_version IS DISTINCT FROM NEW.versao_edificacao_esperada THEN RAISE EXCEPTION 'Versão da edificação mudou.' USING ERRCODE='40001'; END IF;
 SELECT u.version INTO v_prev FROM public.municipal_building_use_classifications u
  WHERE u.municipio_id=NEW.municipio_id AND u.municipal_building_id=NEW.municipal_building_id;
 IF NEW.version IS DISTINCT FROM coalesce(v_prev,0)+1 THEN RAISE EXCEPTION 'Versão de classificação mudou.' USING ERRCODE='40001'; END IF;
 IF NEW.property_type_code IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM public.municipal_lot_types t JOIN territorio_previa.regras_uso_acs r ON r.property_type_code=t.code
    WHERE t.code=NEW.property_type_code AND t.is_active IS TRUE AND r.permite_edificacao
 ) THEN RAISE EXCEPTION 'Tipo inexistente, inativo, não revisado ou incompatível com edificação.' USING ERRCODE='23514'; END IF;
 NEW.registrado_por_db:=session_user; NEW.registrado_em:=clock_timestamp();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.validar_edificacao_uso_revisao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_uso_revisoes_validar BEFORE INSERT ON territorio_previa.edificacao_uso_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.validar_edificacao_uso_revisao();

CREATE FUNCTION territorio_previa.guardar_projecao_uso_edificacao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM territorio_previa.exigir_revisor_uso_edificacao();
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Revisar uso; não remover histórico ou projeção.' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.version<>1 THEN RAISE EXCEPTION 'A projeção começa na versão 1.' USING ERRCODE='40001'; END IF;
 ELSE
   IF NEW.municipio_id IS DISTINCT FROM OLD.municipio_id OR NEW.municipal_building_id IS DISTINCT FROM OLD.municipal_building_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Identidade de classificação não pode ser alterada.' USING ERRCODE='23514';
   END IF;
   IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'A versão de uso deve avançar sequencialmente.' USING ERRCODE='40001'; END IF;
   NEW.updated_at:=clock_timestamp();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM territorio_previa.edificacao_uso_revisoes r
   WHERE (r.municipio_id,r.municipal_building_id,r.version)=(NEW.municipio_id,NEW.municipal_building_id,NEW.version)
   AND r.property_type_code IS NOT DISTINCT FROM NEW.property_type_code AND r.ocupacao=NEW.ocupacao) THEN
   RAISE EXCEPTION 'Projeção exige revisão registrada correspondente.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.guardar_projecao_uso_edificacao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER municipal_building_use_guard BEFORE INSERT OR UPDATE OR DELETE ON public.municipal_building_use_classifications
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.guardar_projecao_uso_edificacao();

CREATE FUNCTION territorio_previa.projetar_edificacao_uso_revisao()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.version=1 THEN
   INSERT INTO public.municipal_building_use_classifications(municipio_id,municipal_building_id,property_type_code,ocupacao,version)
    VALUES(NEW.municipio_id,NEW.municipal_building_id,NEW.property_type_code,NEW.ocupacao,NEW.version);
 ELSE
   UPDATE public.municipal_building_use_classifications u
    SET property_type_code=NEW.property_type_code,ocupacao=NEW.ocupacao,version=NEW.version
    WHERE u.municipio_id=NEW.municipio_id AND u.municipal_building_id=NEW.municipal_building_id AND u.version=NEW.version-1;
   IF NOT FOUND THEN RAISE EXCEPTION 'Projeção de uso anterior inexistente.' USING ERRCODE='40001'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION territorio_previa.projetar_edificacao_uso_revisao() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER edificacao_uso_revisoes_projetar AFTER INSERT ON territorio_previa.edificacao_uso_revisoes
 FOR EACH ROW EXECUTE FUNCTION territorio_previa.projetar_edificacao_uso_revisao();

CREATE FUNCTION territorio_previa.revisar_uso_edificacao(
 p_municipio_id uuid,p_operacao_id uuid,p_edificacao_id uuid,p_property_type_code text,p_ocupacao text,
 p_versao_uso_esperada integer,p_versao_edificacao_esperada integer,p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_event territorio_previa.edificacao_uso_revisoes%ROWTYPE; v_prev integer; v_new integer;
BEGIN
 PERFORM territorio_previa.exigir_revisor_uso_edificacao();
 IF p_municipio_id IS NULL OR p_operacao_id IS NULL OR p_edificacao_id IS NULL OR p_ocupacao IS NULL
   OR p_versao_uso_esperada IS NULL OR p_versao_uso_esperada<0 OR p_versao_edificacao_esperada IS NULL OR p_versao_edificacao_esperada<1
   OR p_justificativa IS NULL OR btrim(p_justificativa)='' THEN
   RAISE EXCEPTION 'Identidades, ocupação, versões e justificativa obrigatórias.' USING ERRCODE='23514';
 END IF;
 PERFORM 1 FROM public.municipal_buildings b WHERE b.municipio_id=p_municipio_id AND b.id=p_edificacao_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Edificação fora do município.' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_event FROM territorio_previa.edificacao_uso_revisoes r WHERE r.municipio_id=p_municipio_id AND r.operacao_id=p_operacao_id;
 IF FOUND THEN
   IF v_event.municipal_building_id IS DISTINCT FROM p_edificacao_id OR v_event.property_type_code IS DISTINCT FROM p_property_type_code
     OR v_event.ocupacao IS DISTINCT FROM p_ocupacao OR v_event.version-1 IS DISTINCT FROM p_versao_uso_esperada
     OR v_event.versao_edificacao_esperada IS DISTINCT FROM p_versao_edificacao_esperada OR v_event.justificativa IS DISTINCT FROM btrim(p_justificativa) THEN
      RAISE EXCEPTION 'Operação usada com outra decisão.' USING ERRCODE='23505';
   END IF;
   RETURN jsonb_build_object('operacao_id',v_event.operacao_id,'municipal_building_id',v_event.municipal_building_id,
     'property_type_code',v_event.property_type_code,'ocupacao',v_event.ocupacao,'version',v_event.version);
 END IF;
 SELECT u.version INTO v_prev FROM public.municipal_building_use_classifications u WHERE u.municipio_id=p_municipio_id AND u.municipal_building_id=p_edificacao_id;
 IF coalesce(v_prev,0) IS DISTINCT FROM p_versao_uso_esperada THEN RAISE EXCEPTION 'Versão de uso mudou.' USING ERRCODE='40001'; END IF;
 v_new:=coalesce(v_prev,0)+1;
 INSERT INTO territorio_previa.edificacao_uso_revisoes(municipio_id,operacao_id,municipal_building_id,version,property_type_code,ocupacao,versao_edificacao_esperada,justificativa)
 VALUES(p_municipio_id,p_operacao_id,p_edificacao_id,v_new,p_property_type_code,p_ocupacao,p_versao_edificacao_esperada,btrim(p_justificativa));
 RETURN jsonb_build_object('operacao_id',p_operacao_id,'municipal_building_id',p_edificacao_id,
  'property_type_code',p_property_type_code,'ocupacao',p_ocupacao,'version',v_new);
END $$;
REVOKE ALL ON FUNCTION territorio_previa.revisar_uso_edificacao(uuid,uuid,uuid,text,text,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;

-- As funções abaixo informam elegibilidade potencial, nunca numeradores,
-- conclusão de cadastro, famílias, moradores ou códigos oficiais.
CREATE FUNCTION territorio_previa.avaliar_uso_acs_lote(p_municipio_id uuid,p_lote_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE
   WHEN l.registration_status='INATIVO' THEN 'INATIVO'
   WHEN l.registration_status<>'CONFIRMADO' OR t.code IS NULL OR t.is_active IS NOT TRUE OR r.categoria_acs IS NULL THEN 'REVISAR'
   WHEN l.property_type_code='TERRENO_BALDIO' AND EXISTS(
     SELECT 1 FROM public.municipal_building_lot_links bl WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id
   ) THEN 'REVISAR_CONFLITO'
   WHEN r.categoria_acs='NAO_RESIDENCIAL' AND EXISTS(
     SELECT 1 FROM public.municipal_building_lot_links bl JOIN public.municipal_building_use_classifications u
       ON (u.municipio_id,u.municipal_building_id)=(bl.municipio_id,bl.municipal_building_id)
     JOIN territorio_previa.regras_uso_acs ur ON ur.property_type_code=u.property_type_code
     WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id
       AND ur.categoria_acs IN ('RESIDENCIAL_POTENCIAL','USO_MISTO','REVISAR')
   ) THEN 'REVISAR_CONFLITO'
   WHEN r.categoria_acs='RESIDENCIAL_POTENCIAL' AND EXISTS(
     SELECT 1 FROM public.municipal_building_lot_links bl JOIN public.municipal_building_use_classifications u
       ON (u.municipio_id,u.municipal_building_id)=(bl.municipio_id,bl.municipal_building_id)
     JOIN territorio_previa.regras_uso_acs ur ON ur.property_type_code=u.property_type_code
     WHERE bl.municipio_id=l.municipio_id AND bl.municipal_lot_id=l.id
       AND ur.categoria_acs IN ('NAO_RESIDENCIAL','USO_MISTO')
   ) THEN 'REVISAR_CONFLITO'
   ELSE r.categoria_acs END
 FROM public.municipal_lots l LEFT JOIN public.municipal_lot_types t ON t.code=l.property_type_code
 LEFT JOIN territorio_previa.regras_uso_acs r ON r.property_type_code=l.property_type_code
 WHERE l.municipio_id=p_municipio_id AND l.id=p_lote_id
$$;
REVOKE ALL ON FUNCTION territorio_previa.avaliar_uso_acs_lote(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION territorio_previa.avaliar_uso_acs_edificacao(p_municipio_id uuid,p_edificacao_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT CASE
   WHEN b.registration_status='INATIVA' THEN 'INATIVA'
   WHEN u.property_type_code IS NULL OR t.is_active IS NOT TRUE OR r.categoria_acs IS NULL THEN 'REVISAR'
   WHEN r.categoria_acs='NAO_RESIDENCIAL' THEN 'NAO_RESIDENCIAL'
   WHEN r.categoria_acs='USO_MISTO' THEN 'REVISAR_USO_MISTO'
   WHEN r.categoria_acs='REVISAR' THEN 'REVISAR'
   WHEN u.ocupacao='DESOCUPADA' THEN 'SEM_OCUPACAO'
   WHEN u.ocupacao='NAO_VERIFICADA' THEN 'REVISAR_OCUPACAO'
   WHEN bl.municipal_lot_id IS NULL THEN 'REVISAR_VINCULO'
   WHEN territorio_previa.avaliar_uso_acs_lote(b.municipio_id,bl.municipal_lot_id)
      IS DISTINCT FROM 'RESIDENCIAL_POTENCIAL'
     AND territorio_previa.avaliar_uso_acs_lote(b.municipio_id,bl.municipal_lot_id)
      IS DISTINCT FROM 'USO_MISTO' THEN 'REVISAR_LOTE'
   ELSE 'RESIDENCIAL_POTENCIAL' END
 FROM public.municipal_buildings b
 LEFT JOIN public.municipal_building_use_classifications u ON (u.municipio_id,u.municipal_building_id)=(b.municipio_id,b.id)
 LEFT JOIN public.municipal_lot_types t ON t.code=u.property_type_code
 LEFT JOIN territorio_previa.regras_uso_acs r ON r.property_type_code=u.property_type_code
 LEFT JOIN public.municipal_building_lot_links bl ON (bl.municipio_id,bl.municipal_building_id)=(b.municipio_id,b.id)
 WHERE b.municipio_id=p_municipio_id AND b.id=p_edificacao_id
$$;
REVOKE ALL ON FUNCTION territorio_previa.avaliar_uso_acs_edificacao(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
