-- Detalhe sob demanda do recebimento: pedido, contexto de cadastro e vínculos operacionais.
CREATE OR REPLACE FUNCTION public.compras_onda3_detalhe_pedido(
  p_pedido_id integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_pedido jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar o detalhe do pedido' USING ERRCODE = '42501';
  END IF;

  SELECT to_jsonb(p) INTO v_pedido
  FROM public.pedidos p
  WHERE p.id = p_pedido_id
    AND p.municipio_id = v_tenant;

  IF v_pedido IS NULL THEN
    RAISE EXCEPTION 'Pedido não encontrado no município autorizado' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'pedido', v_pedido,
    'ata', COALESCE((SELECT to_jsonb(a) FROM public.atas a WHERE a.id = (v_pedido->>'ata_id')::integer AND a.municipio_id = v_tenant), 'null'::jsonb),
    'fornecedor', COALESCE((SELECT to_jsonb(f) FROM public.fornecedores f WHERE f.id = (v_pedido->>'fornecedor_id')::integer AND f.municipio_id = v_tenant), 'null'::jsonb),
    'orgao', COALESCE((SELECT to_jsonb(o) FROM public.orgaos o WHERE o.id = (v_pedido->>'orgao_solicitante_id')::integer AND o.municipio_id = v_tenant), 'null'::jsonb),
    'unidade', COALESCE((SELECT to_jsonb(u) FROM public.unidades_organizacionais u WHERE u.id = v_pedido->>'unidade_organizacional_id' AND u.municipio_id = v_tenant), 'null'::jsonb),
    'itens_ata', COALESCE((SELECT jsonb_agg(to_jsonb(ia) ORDER BY ia.id) FROM public.itens_ata ia WHERE ia.ata_id = (v_pedido->>'ata_id')::integer AND ia.municipio_id = v_tenant AND ia.id IN (SELECT ip.item_ata_id FROM public.itens_pedido ip WHERE ip.pedido_id = p_pedido_id AND ip.municipio_id = v_tenant)), '[]'::jsonb),
    'itens', COALESCE((SELECT jsonb_agg(to_jsonb(ip) ORDER BY ip.id) FROM public.itens_pedido ip WHERE ip.pedido_id = p_pedido_id AND ip.municipio_id = v_tenant), '[]'::jsonb),
    'reservas', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.criada_em DESC, r.id DESC) FROM public.pedidos_reservas r WHERE r.pedido_id = p_pedido_id AND r.municipio_id = v_tenant), '[]'::jsonb),
    'entregas', COALESCE((SELECT jsonb_agg(jsonb_build_object('entrega', to_jsonb(e), 'itens', COALESCE((SELECT jsonb_agg(to_jsonb(ei) ORDER BY ei.id) FROM public.pedidos_entregas_itens ei WHERE ei.entrega_id = e.id AND ei.pedido_id = p_pedido_id AND ei.municipio_id = v_tenant), '[]'::jsonb)) ORDER BY e.data_entrega DESC, e.numero DESC, e.id DESC) FROM public.pedidos_entregas e WHERE e.pedido_id = p_pedido_id AND e.municipio_id = v_tenant), '[]'::jsonb),
    'ocorrencias', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC, o.id DESC) FROM public.pedidos_ocorrencias o WHERE o.pedido_id = p_pedido_id AND o.municipio_id = v_tenant), '[]'::jsonb),
    'consumos', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.data_consumo DESC, c.id DESC) FROM public.consumos c WHERE c.pedido_id = p_pedido_id AND c.municipio_id = v_tenant), '[]'::jsonb)
  );
END
$function$;

REVOKE ALL ON FUNCTION public.compras_onda3_detalhe_pedido(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_onda3_detalhe_pedido(integer) TO authenticated;
COMMENT ON FUNCTION public.compras_onda3_detalhe_pedido(integer) IS 'Detalhe server-side sob demanda de pedido, contexto de recebimento e vínculos operacionais autorizados.';
