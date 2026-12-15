-- Fase 4 — Onda 3: operações sensíveis de Compras.
-- Não duplica regras de domínio: envolve RPCs existentes com idempotência e cria
-- somente a operação pública que não existia (liberação manual de reserva).

ALTER TABLE app_private.compras_operacoes_idempotencia
  DROP CONSTRAINT IF EXISTS compras_operacoes_idempotencia_operacao_ck;
ALTER TABLE app_private.compras_operacoes_idempotencia
  ADD CONSTRAINT compras_operacoes_idempotencia_operacao_ck CHECK (
    operacao IN (
      'compras_criar_rascunho_ata_importacao',
      'compras_salvar_rascunho_ata_importacao',
      'compras_publicar_ata_importacao',
      'compras_registrar_entrega',
      'compras_conciliar_consumo_pedido',
      'compras_encerrar_pedido',
      'gestao_atas_ajustar_saldo',
      'compras_solicitar_estorno',
      'compras_aprovar_estorno',
      'compras_ajustar_itens_pedido',
      'compras_substituir_itens_pedido',
      'compras_responder_devolucao',
      'compras_devolver_pedido',
      'compras_liberar_reserva'
    )
  );

CREATE OR REPLACE FUNCTION app_private.compras_idempotencia_claim(
  p_operacao text, p_request_id uuid, p_payload jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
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
    RAISE EXCEPTION 'Usuário ou município não identificado para idempotência' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'A chave de idempotência é obrigatória' USING ERRCODE = '22023';
  END IF;
  IF p_operacao NOT IN (
    'compras_criar_rascunho_ata_importacao','compras_salvar_rascunho_ata_importacao',
    'compras_publicar_ata_importacao','compras_registrar_entrega',
    'compras_conciliar_consumo_pedido','compras_encerrar_pedido',
    'gestao_atas_ajustar_saldo','compras_solicitar_estorno','compras_aprovar_estorno',
    'compras_ajustar_itens_pedido','compras_substituir_itens_pedido',
    'compras_responder_devolucao','compras_devolver_pedido','compras_liberar_reserva'
  ) THEN
    RAISE EXCEPTION 'Operação não habilitada no ledger de idempotência' USING ERRCODE = '22023';
  END IF;
  v_hash := encode(extensions.digest(convert_to(coalesce(p_payload, 'null'::jsonb)::text, 'UTF8'), 'sha256'), 'hex');
  INSERT INTO app_private.compras_operacoes_idempotencia(municipio_id,usuario_id,operacao,request_id,payload_sha256)
  VALUES (v_municipio,v_usuario,p_operacao,p_request_id,v_hash)
  ON CONFLICT (municipio_id,usuario_id,operacao,request_id) DO NOTHING;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  IF v_linhas = 1 THEN RETURN NULL; END IF;
  SELECT payload_sha256,resultado INTO v_hash_existente,v_resultado
    FROM app_private.compras_operacoes_idempotencia
   WHERE municipio_id=v_municipio AND usuario_id=v_usuario AND operacao=p_operacao AND request_id=p_request_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Não foi possível resolver a chave de idempotência concorrente' USING ERRCODE='40001'; END IF;
  IF v_hash_existente IS DISTINCT FROM v_hash THEN RAISE EXCEPTION 'A chave de idempotência já foi usada com outro payload' USING ERRCODE='22023'; END IF;
  IF v_resultado IS NULL THEN RAISE EXCEPTION 'A requisição idempotente anterior não possui resultado confirmado' USING ERRCODE='55000'; END IF;
  RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE FUNCTION public.gestao_atas_ajustar_saldo_idempotente(
  p_request_id uuid, p_item_ata_id integer, p_saldo_novo numeric, p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('gestao_atas_ajustar_saldo',p_request_id,jsonb_build_object('item',p_item_ata_id,'saldo',p_saldo_novo,'justificativa',p_justificativa));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.gestao_atas_ajustar_saldo(p_item_ata_id,p_saldo_novo,p_justificativa);
  PERFORM app_private.compras_idempotencia_finish('gestao_atas_ajustar_saldo',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_solicitar_estorno_idempotente(
  p_request_id uuid, p_pedido_id integer, p_itens jsonb, p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_solicitar_estorno',p_request_id,jsonb_build_object('pedido',p_pedido_id,'itens',p_itens,'justificativa',p_justificativa));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_solicitar_estorno(p_pedido_id,p_itens,p_justificativa);
  PERFORM app_private.compras_idempotencia_finish('compras_solicitar_estorno',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_aprovar_estorno_idempotente(
  p_request_id uuid, p_estorno_id bigint, p_aprovar boolean, p_observacao text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_aprovar_estorno',p_request_id,jsonb_build_object('estorno',p_estorno_id,'aprovar',p_aprovar,'observacao',p_observacao));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_aprovar_estorno(p_estorno_id,p_aprovar,p_observacao);
  PERFORM app_private.compras_idempotencia_finish('compras_aprovar_estorno',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_ajustar_itens_pedido_idempotente(
  p_request_id uuid, p_pedido_id integer, p_itens jsonb, p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_ajustar_itens_pedido',p_request_id,jsonb_build_object('pedido',p_pedido_id,'itens',p_itens,'justificativa',p_justificativa));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_ajustar_itens_pedido(p_pedido_id,p_itens,p_justificativa);
  PERFORM app_private.compras_idempotencia_finish('compras_ajustar_itens_pedido',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_substituir_itens_pedido_idempotente(
  p_request_id uuid, p_pedido_id integer, p_itens jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_substituir_itens_pedido',p_request_id,jsonb_build_object('pedido',p_pedido_id,'itens',p_itens));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_substituir_itens_pedido(p_pedido_id,p_itens);
  PERFORM app_private.compras_idempotencia_finish('compras_substituir_itens_pedido',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_responder_devolucao_idempotente(
  p_request_id uuid, p_pedido_id integer, p_aceitar boolean, p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_responder_devolucao',p_request_id,jsonb_build_object('pedido',p_pedido_id,'aceitar',p_aceitar,'justificativa',p_justificativa));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_responder_devolucao(p_pedido_id,p_aceitar,p_justificativa);
  PERFORM app_private.compras_idempotencia_finish('compras_responder_devolucao',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_devolver_pedido_idempotente(
  p_request_id uuid, p_pedido_id integer, p_itens jsonb, p_justificativa text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_devolver_pedido',p_request_id,jsonb_build_object('pedido',p_pedido_id,'itens',p_itens,'justificativa',p_justificativa));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_devolver_pedido(p_pedido_id,p_itens,p_justificativa);
  PERFORM app_private.compras_idempotencia_finish('compras_devolver_pedido',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_liberar_reserva_idempotente(
  p_request_id uuid, p_reserva_id uuid, p_motivo text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_cache jsonb; v_result jsonb;
BEGIN
  v_cache := app_private.compras_idempotencia_claim('compras_liberar_reserva',p_request_id,jsonb_build_object('reserva',p_reserva_id,'motivo',p_motivo));
  IF v_cache IS NOT NULL THEN RETURN v_cache; END IF;
  v_result := public.compras_liberar_reserva(p_reserva_id,p_motivo);
  PERFORM app_private.compras_idempotencia_finish('compras_liberar_reserva',p_request_id,v_result);
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.compras_liberar_reserva(
  p_reserva_id uuid, p_motivo text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,app_private AS $function$
DECLARE v_reserva public.pedidos_reservas%ROWTYPE; v_user integer := app_private.current_user_id(); v_tenant uuid := app_private.current_municipio_id();
BEGIN
  IF v_user IS NULL OR v_tenant IS NULL OR app_private.current_user_perfil() NOT IN ('ADMIN','SECRETARIO') THEN
    RAISE EXCEPTION 'Usuário sem escopo para liberar reserva' USING ERRCODE='42501';
  END IF;
  IF length(trim(coalesce(p_motivo,''))) < 10 THEN
    RAISE EXCEPTION 'Motivo da liberação deve ter pelo menos 10 caracteres' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_reserva FROM public.pedidos_reservas WHERE id=p_reserva_id AND municipio_id=v_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva não encontrada' USING ERRCODE='P0002'; END IF;
  IF NOT app_private.can_access_pedido(v_reserva.pedido_id) THEN RAISE EXCEPTION 'Reserva fora do escopo organizacional' USING ERRCODE='42501'; END IF;
  IF v_reserva.status <> 'ATIVA' THEN RAISE EXCEPTION 'Somente reservas ativas podem ser liberadas' USING ERRCODE='22023'; END IF;
  UPDATE public.pedidos_reservas SET status='LIBERADA', liberada_em=now(), motivo_liberacao=left(trim(p_motivo),1000) WHERE id=v_reserva.id;
  PERFORM app_private.registrar_evento_pedido(v_reserva.pedido_id,'RESERVA_LIBERADA',NULL,NULL,left(trim(p_motivo),1000),jsonb_build_object('reserva_id',v_reserva.id,'item_pedido_id',v_reserva.item_pedido_id,'quantidade',v_reserva.quantidade,'origem','compras_liberar_reserva'));
  RETURN jsonb_build_object('ok',true,'reserva_id',v_reserva.id,'pedido_id',v_reserva.pedido_id,'status','LIBERADA','quantidade',v_reserva.quantidade);
END; $function$;

REVOKE ALL ON FUNCTION public.gestao_atas_ajustar_saldo_idempotente(uuid,integer,numeric,text), public.compras_solicitar_estorno_idempotente(uuid,integer,jsonb,text), public.compras_aprovar_estorno_idempotente(uuid,bigint,boolean,text), public.compras_ajustar_itens_pedido_idempotente(uuid,integer,jsonb,text), public.compras_substituir_itens_pedido_idempotente(uuid,integer,jsonb), public.compras_responder_devolucao_idempotente(uuid,integer,boolean,text), public.compras_devolver_pedido_idempotente(uuid,integer,jsonb,text), public.compras_liberar_reserva(uuid,text), public.compras_liberar_reserva_idempotente(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestao_atas_ajustar_saldo_idempotente(uuid,integer,numeric,text), public.compras_solicitar_estorno_idempotente(uuid,integer,jsonb,text), public.compras_aprovar_estorno_idempotente(uuid,bigint,boolean,text), public.compras_ajustar_itens_pedido_idempotente(uuid,integer,jsonb,text), public.compras_substituir_itens_pedido_idempotente(uuid,integer,jsonb), public.compras_responder_devolucao_idempotente(uuid,integer,boolean,text), public.compras_devolver_pedido_idempotente(uuid,integer,jsonb,text), public.compras_liberar_reserva(uuid,text), public.compras_liberar_reserva_idempotente(uuid,uuid,text) TO authenticated;
