-- Item 2 das pendências da Central de Gestão de Saldos, Pedidos e Entregas.
-- Decisão de auditoria: inserções e mudanças reais do conteúdo da staging vão para
-- auditoria_eventos; mudanças apenas de status continuam no histórico legado
-- atas_historico. Se status e conteúdo mudam juntos, somente o evento canônico registra
-- a operação completa. A chave de retry evita repetir os efeitos transacionais.

-- A trilha canônica já existe e usa os hashes append-only do projeto.
DO $assert_canonical_audit$
BEGIN
  IF to_regprocedure('app_private.registrar_auditoria_canonica()') IS NULL THEN
    RAISE EXCEPTION 'Função de auditoria canônica ausente';
  END IF;
  IF to_regclass('public.compras_atas_importacoes') IS NULL
     OR to_regclass('public.auditoria_eventos') IS NULL THEN
    RAISE EXCEPTION 'Tabela da staging ou trilha canônica ausente';
  END IF;
END
$assert_canonical_audit$;

-- Registros novos e exclusões são sempre auditados. UPDATE é separado para que um
-- no-op/status-only não crie um segundo evento na trilha canônica.
DROP TRIGGER IF EXISTS compras_atas_importacoes_auditoria_canonica_insert_delete
  ON public.compras_atas_importacoes;
CREATE TRIGGER compras_atas_importacoes_auditoria_canonica_insert_delete
AFTER INSERT OR DELETE ON public.compras_atas_importacoes
FOR EACH ROW EXECUTE FUNCTION app_private.registrar_auditoria_canonica();

DROP TRIGGER IF EXISTS compras_atas_importacoes_auditoria_canonica_update
  ON public.compras_atas_importacoes;
CREATE TRIGGER compras_atas_importacoes_auditoria_canonica_update
AFTER UPDATE OF municipio_id, documento_id, ata_id, dados, itens, pendencias, criado_por
ON public.compras_atas_importacoes
FOR EACH ROW
WHEN (
  OLD.municipio_id IS DISTINCT FROM NEW.municipio_id
  OR OLD.documento_id IS DISTINCT FROM NEW.documento_id
  OR OLD.ata_id IS DISTINCT FROM NEW.ata_id
  OR OLD.dados IS DISTINCT FROM NEW.dados
  OR OLD.itens IS DISTINCT FROM NEW.itens
  OR OLD.pendencias IS DISTINCT FROM NEW.pendencias
  OR OLD.criado_por IS DISTINCT FROM NEW.criado_por
)
EXECUTE FUNCTION app_private.registrar_auditoria_canonica();

-- Mantém atas_historico para transição isolada de status (consumida pela interface
-- legada). Se os dados revisados mudarem na mesma gravação, o evento canônico acima
-- contém o estado completo e este trigger não duplica a mesma operação.
CREATE OR REPLACE FUNCTION public.compras_auditar_revisao_ata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_usuario integer := app_private.current_user_id();
  v_conteudo_alterado boolean;
BEGIN
  v_conteudo_alterado :=
    OLD.municipio_id IS DISTINCT FROM NEW.municipio_id
    OR OLD.documento_id IS DISTINCT FROM NEW.documento_id
    OR OLD.ata_id IS DISTINCT FROM NEW.ata_id
    OR OLD.dados IS DISTINCT FROM NEW.dados
    OR OLD.itens IS DISTINCT FROM NEW.itens
    OR OLD.pendencias IS DISTINCT FROM NEW.pendencias
    OR OLD.criado_por IS DISTINCT FROM NEW.criado_por;

  IF NEW.ata_id IS NOT NULL
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NOT v_conteudo_alterado THEN
    INSERT INTO public.atas_historico (
      municipio_id, ata_id, usuario_id, campo_alterado,
      valor_antigo, valor_novo, created_at
    ) VALUES (
      NEW.municipio_id, NEW.ata_id,
      coalesce(v_usuario, NEW.revisado_por, NEW.criado_por),
      'REVISAO_IMPORTACAO',
      jsonb_build_object('status', OLD.status, 'importacao_id', NEW.id)::text,
      jsonb_build_object(
        'status', NEW.status,
        'importacao_id', NEW.id,
        'documento_id', NEW.documento_id
      )::text,
      now()
    );
  END IF;
  RETURN NEW;
END;
$function$;

-- Ledger privado: resultado e hash do payload são escritos na mesma transação da RPC.
CREATE TABLE IF NOT EXISTS app_private.compras_operacoes_idempotencia (
  municipio_id uuid NOT NULL,
  usuario_id integer NOT NULL,
  operacao text NOT NULL,
  request_id uuid NOT NULL,
  payload_sha256 text NOT NULL,
  resultado jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (municipio_id, usuario_id, operacao, request_id),
  CONSTRAINT compras_operacoes_idempotencia_operacao_ck CHECK (
    operacao IN (
      'compras_criar_rascunho_ata_importacao',
      'compras_salvar_rascunho_ata_importacao',
      'compras_publicar_ata_importacao',
      'compras_registrar_entrega',
      'compras_conciliar_consumo_pedido',
      'compras_encerrar_pedido'
    )
  )
);
ALTER TABLE app_private.compras_operacoes_idempotencia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app_private.compras_operacoes_idempotencia
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.compras_idempotencia_claim(
  p_operacao text,
  p_request_id uuid,
  p_payload jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, extensions
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_hash text;
  v_resultado jsonb;
  v_hash_existente text;
  v_linhas integer;
BEGIN
  IF v_municipio IS NULL OR v_usuario IS NULL THEN
    RAISE EXCEPTION 'Usuário ou município não identificado para idempotência'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'A chave de idempotência é obrigatória' USING ERRCODE = '22023';
  END IF;
  IF p_operacao NOT IN (
    'compras_criar_rascunho_ata_importacao',
    'compras_salvar_rascunho_ata_importacao',
    'compras_publicar_ata_importacao',
    'compras_registrar_entrega',
    'compras_conciliar_consumo_pedido',
    'compras_encerrar_pedido'
  ) THEN
    RAISE EXCEPTION 'Operação não habilitada no ledger de idempotência'
      USING ERRCODE = '22023';
  END IF;

  v_hash := encode(
    extensions.digest(
      convert_to(coalesce(p_payload, 'null'::jsonb)::text, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  INSERT INTO app_private.compras_operacoes_idempotencia (
    municipio_id, usuario_id, operacao, request_id, payload_sha256
  ) VALUES (
    v_municipio, v_usuario, p_operacao, p_request_id, v_hash
  ) ON CONFLICT (municipio_id, usuario_id, operacao, request_id) DO NOTHING;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  IF v_linhas = 1 THEN
    RETURN NULL;
  END IF;

  SELECT payload_sha256, resultado
    INTO v_hash_existente, v_resultado
    FROM app_private.compras_operacoes_idempotencia
   WHERE municipio_id = v_municipio
     AND usuario_id = v_usuario
     AND operacao = p_operacao
     AND request_id = p_request_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível resolver a chave de idempotência concorrente'
      USING ERRCODE = '40001';
  END IF;
  IF v_hash_existente IS DISTINCT FROM v_hash THEN
    RAISE EXCEPTION 'A chave de idempotência já foi usada com outro payload'
      USING ERRCODE = '22023';
  END IF;
  IF v_resultado IS NULL THEN
    RAISE EXCEPTION 'A requisição idempotente anterior não possui resultado confirmado'
      USING ERRCODE = '55000';
  END IF;
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION app_private.compras_idempotencia_finish(
  p_operacao text,
  p_request_id uuid,
  p_resultado jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_linhas integer;
BEGIN
  IF p_resultado IS NULL THEN
    RAISE EXCEPTION 'Não é possível confirmar resultado nulo de idempotência'
      USING ERRCODE = '22023';
  END IF;
  UPDATE app_private.compras_operacoes_idempotencia
     SET resultado = p_resultado
   WHERE municipio_id = v_municipio
     AND usuario_id = v_usuario
     AND operacao = p_operacao
     AND request_id = p_request_id
     AND resultado IS NULL;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  IF v_linhas <> 1 THEN
    RAISE EXCEPTION 'Não foi possível confirmar o resultado da requisição idempotente'
      USING ERRCODE = '55000';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION app_private.compras_idempotencia_claim(text, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.compras_idempotencia_finish(text, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- Wrappers verificam autorização antes de devolver resultado em cache. As RPCs originais
-- continuam como implementação transacional chamada internamente pelo proprietário.
CREATE OR REPLACE FUNCTION public.compras_criar_rascunho_ata_importacao_idempotente(
  p_request_id uuid,
  p_documento_id uuid,
  p_ata_id integer,
  p_dados jsonb,
  p_itens jsonb,
  p_pendencias jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado uuid;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_municipio, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para criar revisão de importação' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_criar_rascunho_ata_importacao', p_request_id,
    jsonb_build_object('p_documento_id',p_documento_id,'p_ata_id',p_ata_id,
      'p_dados',p_dados,'p_itens',p_itens,'p_pendencias',p_pendencias)
  );
  IF v_resultado_cache IS NOT NULL THEN
    RETURN (v_resultado_cache #>> '{}')::uuid;
  END IF;
  v_resultado := public.compras_criar_rascunho_ata_importacao(
    p_documento_id,p_ata_id,p_dados,p_itens,p_pendencias
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_criar_rascunho_ata_importacao',p_request_id,to_jsonb(v_resultado)
  );
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_salvar_rascunho_ata_importacao_idempotente(
  p_request_id uuid,
  p_importacao_id uuid,
  p_dados jsonb,
  p_itens jsonb,
  p_pendencias jsonb,
  p_status text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado jsonb;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_municipio, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para revisar importação' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_salvar_rascunho_ata_importacao', p_request_id,
    jsonb_build_object('p_importacao_id',p_importacao_id,'p_dados',p_dados,
      'p_itens',p_itens,'p_pendencias',p_pendencias,'p_status',p_status)
  );
  IF v_resultado_cache IS NOT NULL THEN RETURN v_resultado_cache; END IF;
  v_resultado := public.compras_salvar_rascunho_ata_importacao(
    p_importacao_id,p_dados,p_itens,p_pendencias,p_status
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_salvar_rascunho_ata_importacao',p_request_id,v_resultado
  );
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_publicar_ata_importacao_idempotente(
  p_request_id uuid,
  p_importacao_id uuid,
  p_confirmar boolean,
  p_conflitos_confirmados jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado jsonb;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.has_municipio_role(v_municipio, ARRAY['tenant_admin','compras_manager']), false) THEN
    RAISE EXCEPTION 'Usuário sem permissão para publicar importação' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_publicar_ata_importacao', p_request_id,
    jsonb_build_object('p_importacao_id',p_importacao_id,'p_confirmar',p_confirmar,
      'p_conflitos_confirmados',p_conflitos_confirmados)
  );
  IF v_resultado_cache IS NOT NULL THEN RETURN v_resultado_cache; END IF;
  v_resultado := public.compras_publicar_ata_importacao(
    p_importacao_id,p_confirmar,p_conflitos_confirmados
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_publicar_ata_importacao',p_request_id,v_resultado
  );
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_registrar_entrega_idempotente(
  p_request_id uuid,
  p_pedido_id integer,
  p_itens jsonb,
  p_tipo text,
  p_data_entrega date,
  p_documento text DEFAULT NULL,
  p_observacao text DEFAULT NULL,
  p_ocorrencia jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado jsonb;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.current_user_perfil() IN ('ADMIN','SECRETARIO'), false)
     OR NOT coalesce(app_private.can_access_pedido(p_pedido_id), false) THEN
    RAISE EXCEPTION 'Usuário sem escopo para registrar entrega neste pedido' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_registrar_entrega', p_request_id,
    jsonb_build_object('p_pedido_id',p_pedido_id,'p_itens',p_itens,'p_tipo',p_tipo,
      'p_data_entrega',p_data_entrega,'p_documento',p_documento,
      'p_observacao',p_observacao,'p_ocorrencia',p_ocorrencia)
  );
  IF v_resultado_cache IS NOT NULL THEN RETURN v_resultado_cache; END IF;
  v_resultado := public.compras_registrar_entrega(
    p_pedido_id,p_itens,p_tipo,p_data_entrega,p_documento,p_observacao,p_ocorrencia
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_registrar_entrega',p_request_id,v_resultado
  );
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_conciliar_consumo_pedido_idempotente(
  p_request_id uuid,
  p_pedido_id integer,
  p_lancamentos jsonb,
  p_observacao text DEFAULT NULL,
  p_data_consumo date DEFAULT CURRENT_DATE
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado jsonb;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.current_user_perfil() IN ('ADMIN','SECRETARIO'), false)
     OR NOT coalesce(app_private.can_access_pedido(p_pedido_id), false) THEN
    RAISE EXCEPTION 'Usuário sem escopo para conciliar este pedido' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_conciliar_consumo_pedido', p_request_id,
    jsonb_build_object('p_pedido_id',p_pedido_id,'p_lancamentos',p_lancamentos,
      'p_observacao',p_observacao,'p_data_consumo',p_data_consumo)
  );
  IF v_resultado_cache IS NOT NULL THEN RETURN v_resultado_cache; END IF;
  v_resultado := public.compras_conciliar_consumo_pedido(
    p_pedido_id,p_lancamentos,p_observacao,p_data_consumo
  );
  PERFORM app_private.compras_idempotencia_finish(
    'compras_conciliar_consumo_pedido',p_request_id,v_resultado
  );
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compras_encerrar_pedido_idempotente(
  p_request_id uuid,
  p_pedido_id integer,
  p_observacao text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_municipio uuid := app_private.current_municipio_id();
  v_resultado_cache jsonb;
  v_resultado jsonb;
BEGIN
  IF v_municipio IS NULL OR app_private.current_user_id() IS NULL
     OR NOT coalesce(app_private.current_user_perfil() IN ('ADMIN','SECRETARIO'), false)
     OR NOT coalesce(app_private.can_access_pedido(p_pedido_id), false) THEN
    RAISE EXCEPTION 'Usuário sem escopo para encerrar este pedido' USING ERRCODE = '42501';
  END IF;
  v_resultado_cache := app_private.compras_idempotencia_claim(
    'compras_encerrar_pedido', p_request_id,
    jsonb_build_object('p_pedido_id',p_pedido_id,'p_observacao',p_observacao)
  );
  IF v_resultado_cache IS NOT NULL THEN RETURN v_resultado_cache; END IF;
  v_resultado := public.compras_encerrar_pedido(p_pedido_id,p_observacao);
  PERFORM app_private.compras_idempotencia_finish(
    'compras_encerrar_pedido',p_request_id,v_resultado
  );
  RETURN v_resultado;
END;
$function$;

-- As operações gravadoras do contrato passam a exigir os wrappers para authenticated;
-- as funções originais continuam existindo para chamada interna e service_role.
REVOKE EXECUTE ON FUNCTION public.compras_criar_rascunho_ata_importacao(uuid,integer,jsonb,jsonb,jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compras_salvar_rascunho_ata_importacao(uuid,jsonb,jsonb,jsonb,text)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compras_publicar_ata_importacao(uuid,boolean,jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compras_registrar_entrega(integer,jsonb,text,date,text,text,jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compras_conciliar_consumo_pedido(integer,jsonb,text,date)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compras_encerrar_pedido(integer,text)
  FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.compras_criar_rascunho_ata_importacao_idempotente(uuid,uuid,integer,jsonb,jsonb,jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_criar_rascunho_ata_importacao_idempotente(uuid,uuid,integer,jsonb,jsonb,jsonb)
  TO authenticated;
REVOKE ALL ON FUNCTION public.compras_salvar_rascunho_ata_importacao_idempotente(uuid,uuid,jsonb,jsonb,jsonb,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_salvar_rascunho_ata_importacao_idempotente(uuid,uuid,jsonb,jsonb,jsonb,text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.compras_publicar_ata_importacao_idempotente(uuid,uuid,boolean,jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_publicar_ata_importacao_idempotente(uuid,uuid,boolean,jsonb)
  TO authenticated;
REVOKE ALL ON FUNCTION public.compras_registrar_entrega_idempotente(uuid,integer,jsonb,text,date,text,text,jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_registrar_entrega_idempotente(uuid,integer,jsonb,text,date,text,text,jsonb)
  TO authenticated;
REVOKE ALL ON FUNCTION public.compras_conciliar_consumo_pedido_idempotente(uuid,integer,jsonb,text,date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_conciliar_consumo_pedido_idempotente(uuid,integer,jsonb,text,date)
  TO authenticated;
REVOKE ALL ON FUNCTION public.compras_encerrar_pedido_idempotente(uuid,integer,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_encerrar_pedido_idempotente(uuid,integer,text)
  TO authenticated;

-- Contrato de catálogo e grant regressivo.
DO $assert_item2$
DECLARE
  v_expected text[] := ARRAY[
    'compras_criar_rascunho_ata_importacao_idempotente(uuid,uuid,integer,jsonb,jsonb,jsonb)',
    'compras_salvar_rascunho_ata_importacao_idempotente(uuid,uuid,jsonb,jsonb,jsonb,text)',
    'compras_publicar_ata_importacao_idempotente(uuid,uuid,boolean,jsonb)',
    'compras_registrar_entrega_idempotente(uuid,integer,jsonb,text,date,text,text,jsonb)',
    'compras_conciliar_consumo_pedido_idempotente(uuid,integer,jsonb,text,date)',
    'compras_encerrar_pedido_idempotente(uuid,integer,text)'
  ];
  v_signature text;
  v_oid regprocedure;
BEGIN
  IF to_regclass('app_private.compras_operacoes_idempotencia') IS NULL THEN
    RAISE EXCEPTION 'Ledger privado de idempotência ausente';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     WHERE t.tgrelid = 'public.compras_atas_importacoes'::regclass
       AND t.tgname = 'compras_atas_importacoes_auditoria_canonica_insert_delete'
       AND NOT t.tgisinternal AND t.tgenabled <> 'D'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_trigger t
     WHERE t.tgrelid = 'public.compras_atas_importacoes'::regclass
       AND t.tgname = 'compras_atas_importacoes_auditoria_canonica_update'
       AND NOT t.tgisinternal AND t.tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Triggers canônicos da staging ausentes ou desabilitados';
  END IF;
  FOREACH v_signature IN ARRAY v_expected LOOP
    v_oid := to_regprocedure('public.' || v_signature);
    IF v_oid IS NULL OR NOT has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Wrapper sem EXECUTE para authenticated: %', v_signature;
    END IF;
  END LOOP;
  IF has_function_privilege('authenticated',
       'public.compras_registrar_entrega(integer,jsonb,text,date,text,text,jsonb)'::regprocedure,
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.compras_conciliar_consumo_pedido(integer,jsonb,text,date)'::regprocedure,
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.compras_encerrar_pedido(integer,text)'::regprocedure,
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.compras_criar_rascunho_ata_importacao(uuid,integer,jsonb,jsonb,jsonb)'::regprocedure,
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.compras_salvar_rascunho_ata_importacao(uuid,jsonb,jsonb,jsonb,text)'::regprocedure,
       'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.compras_publicar_ata_importacao(uuid,boolean,jsonb)'::regprocedure,
       'EXECUTE') THEN
    RAISE EXCEPTION 'RPC operacional antiga ainda executável diretamente por authenticated';
  END IF;
END
$assert_item2$;
