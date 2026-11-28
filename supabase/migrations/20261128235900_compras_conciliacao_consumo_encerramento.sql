-- MatrixIA — Fase 2: consumo conciliado por pedido/entrega e encerramento seguro.
-- Migration aditiva: consumos legados permanecem válidos; novos consumos do fluxo de pedidos
-- passam a carregar referências auditáveis ao pedido, item e entrega.

ALTER TABLE public.consumos
  ADD COLUMN IF NOT EXISTS pedido_id integer,
  ADD COLUMN IF NOT EXISTS entrega_id uuid,
  ADD COLUMN IF NOT EXISTS item_pedido_id integer,
  ADD COLUMN IF NOT EXISTS entrega_item_id uuid;

CREATE INDEX IF NOT EXISTS consumos_pedido_idx
  ON public.consumos (municipio_id, pedido_id, item_pedido_id, data_consumo DESC);
CREATE INDEX IF NOT EXISTS consumos_entrega_idx
  ON public.consumos (municipio_id, entrega_id, entrega_item_id);

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consumos_pedido_fkey') THEN
    ALTER TABLE public.consumos ADD CONSTRAINT consumos_pedido_fkey FOREIGN KEY (pedido_id) REFERENCES public.pedidos(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consumos_entrega_fkey') THEN
    ALTER TABLE public.consumos ADD CONSTRAINT consumos_entrega_fkey FOREIGN KEY (entrega_id) REFERENCES public.pedidos_entregas(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consumos_item_pedido_fkey') THEN
    ALTER TABLE public.consumos ADD CONSTRAINT consumos_item_pedido_fkey FOREIGN KEY (item_pedido_id) REFERENCES public.itens_pedido(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consumos_entrega_item_fkey') THEN
    ALTER TABLE public.consumos ADD CONSTRAINT consumos_entrega_item_fkey FOREIGN KEY (entrega_item_id) REFERENCES public.pedidos_entregas_itens(id);
  END IF;
END;
$constraints$;

CREATE OR REPLACE FUNCTION public.compras_conciliar_consumo_pedido(
  p_pedido_id integer,
  p_lancamentos jsonb,
  p_observacao text DEFAULT NULL,
  p_data_consumo date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_user_id integer := app_private.current_user_id();
  v_tenant_id uuid := app_private.current_municipio_id();
  v_pedido public.pedidos;
  v_item public.itens_pedido;
  v_ata_item public.itens_ata;
  v_entrega_item public.pedidos_entregas_itens;
  v_reserva public.pedidos_reservas;
  v_row jsonb;
  v_item_pedido_id integer;
  v_entrega_item_id uuid;
  v_quantidade numeric;
  v_entregue numeric;
  v_consumido numeric;
  v_consumo_id integer;
  v_ids jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL OR v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501';
  END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO') OR NOT app_private.can_access_pedido(p_pedido_id) THEN
    RAISE EXCEPTION 'Usuário sem escopo para conciliar este pedido' USING ERRCODE = '42501';
  END IF;
  IF p_data_consumo IS NULL OR p_data_consumo > current_date THEN
    RAISE EXCEPTION 'Data de consumo inválida' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_lancamentos, '[]'::jsonb)) <> 'array' OR jsonb_array_length(p_lancamentos) = 0 THEN
    RAISE EXCEPTION 'Conciliação sem lançamentos' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pedido
    FROM public.pedidos
   WHERE id = p_pedido_id AND municipio_id = v_tenant_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_pedido.status_aprovacao <> 'APROVADO' THEN
    RAISE EXCEPTION 'Somente pedidos aprovados podem ter consumo conciliado' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pedidos_ocorrencias o
     WHERE o.pedido_id = p_pedido_id AND o.municipio_id = v_tenant_id
       AND NOT o.resolvida AND o.bloqueante
  ) THEN
    RAISE EXCEPTION 'Resolva as pendências bloqueantes antes de conciliar o consumo' USING ERRCODE = '55000';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_lancamentos)
  LOOP
    v_item_pedido_id := (v_row->>'item_pedido_id')::integer;
    v_entrega_item_id := nullif(v_row->>'entrega_item_id', '')::uuid;
    v_quantidade := (v_row->>'quantidade')::numeric;
    IF v_quantidade IS NULL OR v_quantidade <= 0 THEN
      RAISE EXCEPTION 'Quantidade de consumo inválida' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_item
      FROM public.itens_pedido
     WHERE id = v_item_pedido_id AND pedido_id = p_pedido_id AND municipio_id = v_tenant_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item de pedido inválido' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO v_ata_item
      FROM public.itens_ata
     WHERE id = v_item.item_ata_id AND ata_id = v_pedido.ata_id AND municipio_id = v_tenant_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item da ata não localizado' USING ERRCODE = 'P0002';
    END IF;

    IF v_entrega_item_id IS NOT NULL THEN
      SELECT * INTO v_entrega_item
        FROM public.pedidos_entregas_itens
       WHERE id = v_entrega_item_id AND pedido_id = p_pedido_id AND item_pedido_id = v_item.id AND municipio_id = v_tenant_id
       FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item de entrega não pertence ao item do pedido' USING ERRCODE = '22023';
      END IF;
    ELSE
      SELECT dei.* INTO v_entrega_item
        FROM public.pedidos_entregas_itens dei
        JOIN public.pedidos_entregas de ON de.id = dei.entrega_id
       WHERE dei.pedido_id = p_pedido_id AND dei.item_pedido_id = v_item.id AND dei.municipio_id = v_tenant_id
       ORDER BY de.numero DESC, dei.created_at DESC
       LIMIT 1
       FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item ainda não possui entrega registrada' USING ERRCODE = '22023';
      END IF;
    END IF;

    SELECT coalesce(sum(dei.quantidade), 0) INTO v_entregue
      FROM public.pedidos_entregas_itens dei
     WHERE dei.pedido_id = p_pedido_id AND dei.item_pedido_id = v_item.id AND dei.municipio_id = v_tenant_id;
    SELECT coalesce(sum(c.quantidade), 0) INTO v_consumido
      FROM public.consumos c
     WHERE c.pedido_id = p_pedido_id AND c.item_pedido_id = v_item.id AND c.municipio_id = v_tenant_id;
    IF v_consumido + v_quantidade > v_entregue THEN
      RAISE EXCEPTION 'Consumo do item excede a quantidade recebida' USING ERRCODE = '22023';
    END IF;
    IF v_consumido + v_quantidade > v_item.quantidade_solicitada THEN
      RAISE EXCEPTION 'Consumo do item excede a quantidade solicitada' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.consumos (
      usuario_id, ata_id, item_ata_id, orgao_solicitante_id, quantidade,
      valor_unitario, valor_total, data_consumo, observacao, municipio_id,
      unidade_id, unidade_organizacional_id, pedido_id, entrega_id,
      item_pedido_id, entrega_item_id
    ) VALUES (
      v_user_id, v_pedido.ata_id, v_item.item_ata_id, v_pedido.orgao_solicitante_id,
      v_quantidade, v_ata_item.valor_unitario, v_quantidade * v_ata_item.valor_unitario,
      p_data_consumo, nullif(btrim(coalesce(p_observacao, '')), ''), v_tenant_id,
      v_pedido.unidade_id, v_pedido.unidade_organizacional_id, p_pedido_id,
      v_entrega_item.entrega_id, v_item.id, v_entrega_item.id
    ) RETURNING id INTO v_consumo_id;
    v_ids := v_ids || to_jsonb(v_consumo_id);

    SELECT * INTO v_reserva
      FROM public.pedidos_reservas
     WHERE pedido_id = p_pedido_id AND item_pedido_id = v_item.id
       AND municipio_id = v_tenant_id AND status = 'ATIVA'
     FOR UPDATE;
    IF FOUND AND v_consumido + v_quantidade >= v_item.quantidade_solicitada THEN
      UPDATE public.pedidos_reservas
         SET status = 'CONSUMIDA', liberada_em = now(), motivo_liberacao = 'Consumo conciliado por pedido/entrega.'
       WHERE id = v_reserva.id;
    END IF;
  END LOOP;

  PERFORM app_private.registrar_evento_pedido(
    p_pedido_id, 'CONSUMO_CONCILIADO', v_pedido.estado_fluxo, v_pedido.estado_fluxo,
    p_observacao, jsonb_build_object('consumo_ids', v_ids, 'data_consumo', p_data_consumo)
  );
  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'consumo_ids', v_ids, 'idempotente', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_conciliar_consumo_pedido(integer, jsonb, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_conciliar_consumo_pedido(integer, jsonb, text, date) TO authenticated, service_role;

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
  v_pedido public.pedidos;
  v_item record;
  v_entregue numeric;
  v_consumido numeric;
BEGIN
  IF v_user_id IS NULL OR v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Usuário ou tenant não identificado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_pedido FROM public.pedidos
   WHERE id = p_pedido_id AND municipio_id = v_tenant_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado' USING ERRCODE = 'P0002'; END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN', 'SECRETARIO') OR NOT app_private.can_access_pedido(p_pedido_id) THEN
    RAISE EXCEPTION 'Usuário sem escopo para encerrar este pedido' USING ERRCODE = '42501';
  END IF;
  IF v_pedido.status_aprovacao <> 'APROVADO' THEN
    RAISE EXCEPTION 'Somente pedidos aprovados podem ser encerrados' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT id, quantidade_solicitada FROM public.itens_pedido WHERE pedido_id = p_pedido_id AND municipio_id = v_tenant_id
  LOOP
    SELECT coalesce(sum(di.quantidade), 0) INTO v_entregue
      FROM public.pedidos_entregas_itens di
      JOIN public.pedidos_entregas d ON d.id = di.entrega_id
     WHERE di.item_pedido_id = v_item.id AND d.pedido_id = p_pedido_id AND d.municipio_id = v_tenant_id;
    IF v_entregue < v_item.quantidade_solicitada THEN RAISE EXCEPTION 'Item ainda possui entrega pendente' USING ERRCODE = '22023'; END IF;
    SELECT coalesce(sum(c.quantidade), 0) INTO v_consumido
      FROM public.consumos c
     WHERE c.pedido_id = p_pedido_id AND c.item_pedido_id = v_item.id AND c.municipio_id = v_tenant_id;
    IF v_consumido < v_item.quantidade_solicitada THEN
      RAISE EXCEPTION 'Item ainda possui consumo não conciliado' USING ERRCODE = '55000';
    END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM public.pedidos_ocorrencias o
     WHERE o.pedido_id = p_pedido_id AND o.municipio_id = v_tenant_id AND NOT o.resolvida AND o.bloqueante
  ) THEN
    RAISE EXCEPTION 'Pedido possui pendência bloqueante em aberto' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pedidos_reservas r
     WHERE r.pedido_id = p_pedido_id AND r.municipio_id = v_tenant_id AND r.status = 'ATIVA'
  ) THEN
    RAISE EXCEPTION 'Pedido ainda possui reserva ativa; concilie o consumo antes do encerramento.' USING ERRCODE = '55000';
  END IF;

  UPDATE public.pedidos
     SET status = 'ENCERRADO', status_aprovacao = 'ENCERRADO', updated_at = now()
   WHERE id = p_pedido_id AND municipio_id = v_tenant_id;
  INSERT INTO public.pedidos_eventos (municipio_id, pedido_id, evento, ator_id, metadados)
  VALUES (v_tenant_id, p_pedido_id, 'PEDIDO_ENCERRADO', v_user_id, jsonb_build_object('observacao', p_observacao));
  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'status', 'ENCERRADO');
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_encerrar_pedido(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_encerrar_pedido(integer, text) TO authenticated, service_role;
