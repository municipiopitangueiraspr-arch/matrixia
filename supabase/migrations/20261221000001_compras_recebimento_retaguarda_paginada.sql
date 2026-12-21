-- Fase 5/6: retaguarda server-side de histórico e ocorrências do recebimento.
-- Não expõe tabelas diretamente ao navegador; a RPC aplica tenant, escopo e paginação.
CREATE OR REPLACE FUNCTION public.compras_recebimento_retaguarda_pagina(
  p_recurso text DEFAULT 'HISTORICO',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_busca text DEFAULT NULL,
  p_periodo_dias integer DEFAULT NULL,
  p_filtro text DEFAULT 'TODOS'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 25), 100));
  v_offset bigint := (v_page - 1)::bigint * v_page_size;
  v_resource text := upper(nullif(btrim(p_recurso), ''));
  v_search text := nullif(btrim(p_busca), '');
  v_pattern text;
  v_period integer := nullif(greatest(1, p_periodo_dias), 0);
  v_filter text := upper(coalesce(nullif(btrim(p_filtro), ''), 'TODOS'));
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a retaguarda de recebimento' USING ERRCODE = '42501';
  END IF;
  IF v_resource NOT IN ('HISTORICO', 'OCORRENCIAS') THEN
    RAISE EXCEPTION 'Recurso de retaguarda inválido' USING ERRCODE = '22023';
  END IF;
  IF v_search IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  END IF;

  IF v_resource = 'HISTORICO' THEN
    WITH filtered AS MATERIALIZED (
      SELECT e.id AS entrega_id, e.pedido_id, e.numero, e.data_entrega, e.tipo,
             e.documento_referencia, e.observacao AS observacao_entrega,
             ei.id AS item_id, ei.item_pedido_id, ei.quantidade, ei.observacao,
             ei.quantidade_fisica, ei.quantidade_equivalente, ei.divergencia_composicao,
             ei.diferenca_equivalencia, p.numero_pedido, p.local_entrega,
             coalesce(f.nome_fantasia, f.razao_social, 'Fornecedor não informado') AS fornecedor,
             ia.item_numero, ia.descricao AS item_descricao
        FROM public.pedidos_entregas e
        JOIN public.pedidos p ON p.id = e.pedido_id AND p.municipio_id = e.municipio_id
        JOIN public.pedidos_entregas_itens ei ON ei.entrega_id = e.id AND ei.pedido_id = p.id AND ei.municipio_id = e.municipio_id
        LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
        LEFT JOIN public.itens_pedido ip ON ip.id = ei.item_pedido_id AND ip.pedido_id = p.id AND ip.municipio_id = p.municipio_id
        LEFT JOIN public.itens_ata ia ON ia.id = ip.item_ata_id AND ia.municipio_id = p.municipio_id
       WHERE p.municipio_id = v_tenant
         AND (v_period IS NULL OR e.data_entrega >= current_date - v_period)
         AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega,
              coalesce(f.nome_fantasia, f.razao_social),
              e.documento_referencia, ia.item_numero, ia.descricao) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT * FROM filtered ORDER BY data_entrega DESC, entrega_id DESC, item_id DESC OFFSET v_offset LIMIT v_page_size
    )
    SELECT count(*), coalesce(jsonb_agg(jsonb_build_object(
      'entrega_id', entrega_id, 'pedido_id', pedido_id, 'numero', numero,
      'data_entrega', data_entrega, 'tipo', tipo, 'documento_referencia', documento_referencia,
      'observacao_entrega', observacao_entrega, 'item_id', item_id, 'item_pedido_id', item_pedido_id,
      'quantidade', quantidade, 'observacao', observacao, 'quantidade_fisica', quantidade_fisica,
      'quantidade_equivalente', quantidade_equivalente, 'divergencia_composicao', divergencia_composicao,
      'diferenca_equivalencia', diferenca_equivalencia, 'numero_pedido', numero_pedido,
      'local_entrega', local_entrega, 'fornecedor', fornecedor, 'item_numero', item_numero,
      'item_descricao', item_descricao
    ) ORDER BY data_entrega DESC, entrega_id DESC, item_id DESC), '[]'::jsonb)
      INTO v_total, v_rows FROM page_rows;
  ELSE
    WITH filtered AS MATERIALIZED (
      SELECT o.id, o.municipio_id, o.pedido_id, o.entrega_id, o.tipo, o.severidade,
             o.descricao, o.resolvida, o.status, o.responsavel_id, o.prazo, o.bloqueante,
             o.instrucao, o.resolucao, o.registrada_por, o.resolvida_por, o.resolvida_em,
             o.created_at, o.updated_at, p.numero_pedido, p.local_entrega,
             coalesce(f.nome_fantasia, f.razao_social, 'Fornecedor não informado') AS fornecedor
        FROM public.pedidos_ocorrencias o
        JOIN public.pedidos p ON p.id = o.pedido_id AND p.municipio_id = o.municipio_id
        LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
       WHERE o.municipio_id = v_tenant
         AND NOT o.resolvida
         AND (v_filter IN ('TODOS', 'DIVERGENCIA') OR upper(o.tipo) = v_filter)
         AND (v_period IS NULL OR o.created_at::date >= current_date - v_period)
         AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega,
              f.nome_fantasia, f.razao_social, o.tipo, o.descricao, o.status) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT * FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
    )
    SELECT count(*), coalesce(jsonb_agg(to_jsonb(page_rows) ORDER BY created_at DESC, id DESC), '[]'::jsonb)
      INTO v_total, v_rows FROM page_rows;
  END IF;

  RETURN jsonb_build_object(
    'rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_page_size,
    'page_count', greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'has_previous', v_page > 1,
    'has_next', v_page < greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'resource', v_resource, 'search', v_search, 'periodo_dias', v_period, 'filtro', v_filter
  );
END
$function$;

REVOKE ALL ON FUNCTION public.compras_recebimento_retaguarda_pagina(text, integer, integer, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_recebimento_retaguarda_pagina(text, integer, integer, text, integer, text) TO authenticated;
COMMENT ON FUNCTION public.compras_recebimento_retaguarda_pagina(text, integer, integer, text, integer, text) IS
  'Retaguarda server-side de histórico de recebimentos e ocorrências abertas, com escopo municipal, busca e paginação.';
