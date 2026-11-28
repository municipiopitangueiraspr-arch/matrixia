-- MatrixIA — Fase 2: fluxo transacional Solicitação → Aprovação.
-- Migration aditiva: não altera linhas existentes nem faz backfill de reservas/consumos.

-- Os itens não devem criar reservas enquanto o pedido está em edição/análise.
-- A reserva passa a ser criada/confirmada somente pela RPC de aprovação.
DROP TRIGGER IF EXISTS trg_reservar_item_pedido ON public.itens_pedido;

-- Cria cabeçalho e itens na mesma transação de RPC, reaproveitando as validações
-- e os eventos já existentes nas duas operações seguras.
CREATE OR REPLACE FUNCTION public.compras_criar_pedido_rascunho_com_itens(
  p_numero_pedido text,
  p_ata_id integer,
  p_orgao_solicitante_id integer,
  p_fornecedor_id integer,
  p_data_solicitacao date,
  p_unidade_id uuid,
  p_unidade_organizacional_id uuid,
  p_itens jsonb,
  p_numero_requisicao text DEFAULT NULL,
  p_observacoes text DEFAULT NULL,
  p_justificativa text DEFAULT NULL,
  p_local_entrega text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_pedido public.pedidos%ROWTYPE;
  v_itens_result jsonb;
BEGIN
  IF p_itens IS NULL OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Informe os itens do pedido em uma lista.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos um item.' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.compras_criar_pedido_rascunho(
      p_numero_pedido,
      p_ata_id,
      p_orgao_solicitante_id,
      p_fornecedor_id,
      p_data_solicitacao,
      p_unidade_id,
      p_unidade_organizacional_id,
      p_numero_requisicao,
      p_observacoes,
      p_justificativa,
      p_local_entrega
    );

  v_itens_result := public.compras_substituir_itens_pedido(v_pedido.id, p_itens);

  RETURN jsonb_build_object(
    'id', v_pedido.id,
    'pedido_id', v_pedido.id,
    'numero_pedido', v_pedido.numero_pedido,
    'estado_fluxo', v_pedido.estado_fluxo,
    'itens', v_itens_result -> 'itens',
    'valor_total', v_itens_result -> 'valor_total'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_criar_pedido_rascunho_com_itens(
  text, integer, integer, integer, date, uuid, uuid, jsonb, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_criar_pedido_rascunho_com_itens(
  text, integer, integer, integer, date, uuid, uuid, jsonb, text, text, text, text
) TO authenticated, service_role;

-- A aprovação cria/atualiza reservas e não lança consumo nem reduz o saldo.
CREATE OR REPLACE FUNCTION public.compras_aprovar_pedido(p_pedido_id integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_user_id integer;
  v_municipio_id uuid;
  v_pedido public.pedidos%ROWTYPE;
  v_item record;
  v_item_ata public.itens_ata%ROWTYPE;
  v_reservado numeric;
  v_disponivel numeric;
  v_count integer := 0;
  v_total numeric := 0;
BEGIN
  v_user_id := app_private.current_user_id();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário autenticado não encontrado' USING ERRCODE = '42501';
  END IF;

  SELECT p.*
    INTO v_pedido
    FROM public.pedidos AS p
   WHERE p.id = p_pedido_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido % não encontrado', p_pedido_id USING ERRCODE = 'P0002';
  END IF;
  IF NOT app_private.can_access_pedido(v_pedido.id) THEN
    RAISE EXCEPTION 'Pedido fora do escopo organizacional.' USING ERRCODE = '42501';
  END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO') THEN
    RAISE EXCEPTION 'Usuário sem escopo de aprovação para este pedido' USING ERRCODE = '42501';
  END IF;

  PERFORM app_private.require_pedido_action(v_pedido.id, 'pedidos_aprovar');

  IF v_pedido.status_aprovacao = 'APROVADO' THEN
    RETURN jsonb_build_object(
      'pedido_id', v_pedido.id,
      'status', 'APROVADO',
      'estado_fluxo', v_pedido.estado_fluxo,
      'idempotente', true,
      'itens_aprovados', 0,
      'valor_total', coalesce(v_pedido.valor_total, 0)
    );
  END IF;
  IF coalesce(v_pedido.status_aprovacao, '') <> 'AGUARDANDO_APROVACAO' THEN
    RAISE EXCEPTION 'Pedido % não está aguardando aprovação', p_pedido_id USING ERRCODE = '22023';
  END IF;
  v_municipio_id := v_pedido.municipio_id;

  -- Reservas finais de versões anteriores não são reabertas silenciosamente.
  IF EXISTS (
    SELECT 1
      FROM public.pedidos_reservas AS r
     WHERE r.pedido_id = v_pedido.id
       AND r.municipio_id = v_municipio_id
       AND r.status IN ('LIBERADA', 'CONSUMIDA', 'CANCELADA')
  ) THEN
    RAISE EXCEPTION 'Pedido possui histórico de reserva final e precisa de reconciliação antes da aprovação.'
      USING ERRCODE = '55000';
  END IF;

  -- Validar o total por item da ata (incluindo linhas repetidas) sob lock ordenado.
  FOR v_item IN
    SELECT ip.item_ata_id, sum(ip.quantidade_solicitada) AS quantidade_solicitada
      FROM public.itens_pedido AS ip
     WHERE ip.pedido_id = v_pedido.id
       AND ip.municipio_id = v_municipio_id
     GROUP BY ip.item_ata_id
     ORDER BY ip.item_ata_id
  LOOP
    IF coalesce(v_item.quantidade_solicitada, 0) <= 0 THEN
      RAISE EXCEPTION 'Quantidade inválida no item da ata %', v_item.item_ata_id USING ERRCODE = '22023';
    END IF;

    SELECT ia.*
      INTO v_item_ata
      FROM public.itens_ata AS ia
     WHERE ia.id = v_item.item_ata_id
       AND ia.ata_id = v_pedido.ata_id
       AND ia.municipio_id = v_municipio_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item da ata % não encontrado no tenant/pedido', v_item.item_ata_id USING ERRCODE = 'P0002';
    END IF;

    SELECT coalesce(sum(r.quantidade), 0)
      INTO v_reservado
      FROM public.pedidos_reservas AS r
     WHERE r.item_ata_id = v_item.item_ata_id
       AND r.municipio_id = v_municipio_id
       AND r.status = 'ATIVA'
       AND r.pedido_id <> v_pedido.id;

    v_disponivel := greatest(0, coalesce(v_item_ata.saldo_quantidade, 0) - v_reservado);
    IF v_item.quantidade_solicitada > v_disponivel THEN
      RAISE EXCEPTION 'Saldo utilizável insuficiente para o item %: disponível %, solicitado %',
        v_item_ata.descricao, v_disponivel, v_item.quantidade_solicitada USING ERRCODE = '23514';
    END IF;
  END LOOP;

  -- Cada linha aprovada ganha uma reserva ativa auditável. Não há INSERT em consumos
  -- nem UPDATE em itens_ata nesta operação.
  FOR v_item IN
    SELECT ip.*
      FROM public.itens_pedido AS ip
     WHERE ip.pedido_id = v_pedido.id
       AND ip.municipio_id = v_municipio_id
     ORDER BY ip.item_ata_id, ip.id
  LOOP
    INSERT INTO public.pedidos_reservas (
      pedido_id,
      item_pedido_id,
      item_ata_id,
      municipio_id,
      quantidade,
      valor,
      status,
      criada_por,
      unidade_organizacional_id
    ) VALUES (
      v_pedido.id,
      v_item.id,
      v_item.item_ata_id,
      v_municipio_id,
      v_item.quantidade_solicitada,
      coalesce(v_item.valor_total, 0),
      'ATIVA',
      v_user_id,
      v_pedido.unidade_organizacional_id
    )
    ON CONFLICT (pedido_id, item_pedido_id) DO UPDATE
      SET quantidade = EXCLUDED.quantidade,
          valor = EXCLUDED.valor,
          status = 'ATIVA',
          liberada_em = NULL,
          motivo_liberacao = NULL;

    PERFORM app_private.registrar_evento_pedido(
      v_pedido.id,
      'SALDO_RESERVADO',
      v_pedido.estado_fluxo,
      'APROVADO',
      NULL,
      jsonb_build_object(
        'item_pedido_id', v_item.id,
        'item_ata_id', v_item.item_ata_id,
        'quantidade', v_item.quantidade_solicitada,
        'origem', 'compras_aprovar_pedido'
      )
    );
    v_count := v_count + 1;
    v_total := v_total + coalesce(v_item.valor_total, 0);
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Pedido % não possui itens para aprovação', p_pedido_id USING ERRCODE = '22023';
  END IF;

  UPDATE public.pedidos
     SET status_aprovacao = 'APROVADO',
         aprovado_por = v_user_id,
         data_aprovacao = current_date,
         status = 'APROVADO',
         updated_at = now()
   WHERE id = v_pedido.id
     AND municipio_id = v_municipio_id;

  RETURN jsonb_build_object(
    'pedido_id', v_pedido.id,
    'status', 'APROVADO',
    'estado_fluxo', 'APROVADO',
    'idempotente', false,
    'itens_aprovados', v_count,
    'reservas_ativas', v_count,
    'saldo_consumido', false,
    'valor_total', v_total
  );
END;
$function$;

-- A aprovação mantém reservas ativas; devolução, rejeição e cancelamento as liberam.
CREATE OR REPLACE FUNCTION app_private.liberar_reserva_pedido()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
BEGIN
  IF NEW.status_aprovacao IS DISTINCT FROM OLD.status_aprovacao THEN
    IF NEW.status_aprovacao IN ('DEVOLVIDO_AJUSTE', 'REPROVADO', 'CANCELADO') THEN
      UPDATE public.pedidos_reservas
         SET status = 'LIBERADA',
             liberada_em = now(),
             motivo_liberacao = 'Mudança de status do pedido: ' || NEW.status_aprovacao
       WHERE pedido_id = NEW.id
         AND municipio_id = NEW.municipio_id
         AND status = 'ATIVA';
    ELSIF NEW.status_aprovacao = 'ENCERRADO' THEN
      UPDATE public.pedidos_reservas
         SET status = 'CONSUMIDA',
             liberada_em = now(),
             motivo_liberacao = 'Pedido encerrado após conciliação de consumo.'
       WHERE pedido_id = NEW.id
         AND municipio_id = NEW.municipio_id
         AND status = 'ATIVA';
    END IF;

    IF NEW.status_aprovacao IN ('APROVADO', 'REPROVADO', 'CANCELADO') THEN
      PERFORM app_private.registrar_evento_pedido(
        NEW.id,
        'STATUS_ALTERADO',
        OLD.status_aprovacao,
        NEW.status_aprovacao,
        NULL,
        '{}'::jsonb
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Não permitir encerrar um pedido com reserva ativa: a conciliação de consumo
-- ainda é uma etapa própria do fluxo e deve ocorrer antes do encerramento.
CREATE OR REPLACE FUNCTION public.compras_encerrar_pedido(
  p_pedido_id integer,
  p_observacao text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_user_id integer := app_private.current_user_id();
  v_tenant_id uuid := app_private.current_municipio_id();
  v_pedido public.pedidos%ROWTYPE;
  v_item record;
  v_entregue numeric;
BEGIN
  IF v_user_id IS NULL OR v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_pedido
    FROM public.pedidos
   WHERE id = p_pedido_id
     AND municipio_id = v_tenant_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO')
     OR NOT app_private.can_access_pedido(p_pedido_id) THEN
    RAISE EXCEPTION 'Usuário sem escopo para encerrar este pedido' USING ERRCODE = '42501';
  END IF;
  IF v_pedido.status_aprovacao <> 'APROVADO' THEN
    RAISE EXCEPTION 'Somente pedidos aprovados podem ser encerrados' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN
    SELECT id, quantidade_solicitada
      FROM public.itens_pedido
     WHERE pedido_id = p_pedido_id
       AND municipio_id = v_tenant_id
  LOOP
    SELECT coalesce(sum(di.quantidade), 0)
      INTO v_entregue
      FROM public.pedidos_entregas_itens AS di
      JOIN public.pedidos_entregas AS d ON d.id = di.entrega_id
     WHERE di.item_pedido_id = v_item.id
       AND d.pedido_id = p_pedido_id
       AND d.municipio_id = v_tenant_id;
    IF v_entregue < v_item.quantidade_solicitada THEN
      RAISE EXCEPTION 'Item ainda possui entrega pendente' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
      FROM public.pedidos_reservas AS r
     WHERE r.pedido_id = p_pedido_id
       AND r.municipio_id = v_tenant_id
       AND r.status = 'ATIVA'
  ) THEN
    RAISE EXCEPTION 'Pedido ainda possui reserva ativa; concilie o consumo antes do encerramento.'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.pedidos
     SET status = 'ENCERRADO',
         status_aprovacao = 'ENCERRADO',
         updated_at = now()
   WHERE id = p_pedido_id
     AND municipio_id = v_tenant_id;

  INSERT INTO public.pedidos_eventos (
    municipio_id,
    pedido_id,
    evento,
    ator_id,
    metadados
  ) VALUES (
    v_tenant_id,
    p_pedido_id,
    'PEDIDO_ENCERRADO',
    v_user_id,
    jsonb_build_object('observacao', p_observacao)
  );

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'status', 'ENCERRADO');
END;
$function$;
