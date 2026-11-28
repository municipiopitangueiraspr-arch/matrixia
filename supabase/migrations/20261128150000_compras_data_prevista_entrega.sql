ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS data_prevista_entrega date;

COMMENT ON COLUMN public.pedidos.data_prevista_entrega IS 'Data prevista de entrega informada no pedido; usada para identificar atrasos operacionais.';

CREATE OR REPLACE FUNCTION public.compras_atualizar_data_prevista_entrega(
  p_pedido_id integer,
  p_data_prevista_entrega date
)
RETURNS public.pedidos
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos;
BEGIN
  UPDATE public.pedidos
     SET data_prevista_entrega = p_data_prevista_entrega,
         updated_at = CURRENT_TIMESTAMP
   WHERE id = p_pedido_id
     AND municipio_id = app_private.current_municipio_id()
  RETURNING * INTO v_pedido;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado ou sem permissão para atualização.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_pedido;
END;
$$;

REVOKE ALL ON FUNCTION public.compras_atualizar_data_prevista_entrega(integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.compras_atualizar_data_prevista_entrega(integer, date) TO authenticated;
