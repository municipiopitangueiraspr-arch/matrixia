-- Recebimento e Almoxarifado — retaguarda paginada server-side.
-- A consulta é somente leitura e não substitui as RPCs transacionais de recebimento/resolução.
CREATE OR REPLACE FUNCTION public.compras_recebimento_retaguarda_pagina(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_busca text DEFAULT NULL,
  p_data_inicio date DEFAULT NULL,
  p_data_fim date DEFAULT NULL,
  p_situacao text DEFAULT NULL,
  p_filtro text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := greatest(1, least(coalesce(p_page_size, 25), 100));
  v_offset bigint := (v_page - 1)::bigint * v_size;
  v_pattern text := nullif(btrim(p_busca), '');
  v_history_total bigint := 0;
  v_occurrence_total bigint := 0;
  v_history jsonb := '[]'::jsonb;
  v_occurrences jsonb := '[]'::jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a retaguarda de recebimento' USING ERRCODE = '42501';
  END IF;
  IF p_data_inicio IS NOT NULL AND p_data_fim IS NOT NULL AND p_data_inicio > p_data_fim THEN
    RAISE EXCEPTION 'Período de consulta inválido' USING ERRCODE = '22023';
  END IF;

  WITH filtered AS MATERIALIZED (
    SELECT ei.id
      FROM public.pedidos_entregas_itens ei
      JOIN public.pedidos_entregas e ON e.id = ei.entrega_id AND e.municipio_id = v_tenant
      JOIN public.pedidos p ON p.id = ei.pedido_id AND p.municipio_id = v_tenant
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
     WHERE ei.municipio_id = v_tenant
       AND app_private.can_access_pedido(p.id)
       AND (p_data_inicio IS NULL OR e.data_entrega >= p_data_inicio)
       AND (p_data_fim IS NULL OR e.data_entrega <= p_data_fim)
       AND (p_situacao IS NULL OR (p_situacao = 'DIVERGENCIA' AND ei.divergencia_composicao IS NOT NULL) OR (p_situacao = 'COMPOSICAO' AND ei.composicao_recebida IS NOT NULL))
       AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega, f.razao_social, f.nome_fantasia) ILIKE '%' || v_pattern || '%')
       AND (p_filtro IS NULL OR p_filtro NOT IN ('ATRASO', 'PARCIAL', 'DIVERGENCIA') OR (p_filtro = 'DIVERGENCIA' AND (p.estado_fluxo = 'COM_DIVERGENCIA' OR ei.divergencia_composicao IS NOT NULL)) OR (p_filtro = 'PARCIAL' AND p.estado_fluxo = 'PARCIALMENTE_RECEBIDO') OR (p_filtro = 'ATRASO' AND p.data_prevista_entrega < current_date AND p.estado_fluxo <> 'RECEBIDO'))
  ), page_rows AS (
    SELECT ei.*, e AS entrega_row, p AS pedido_row,
           coalesce(f.razao_social, f.nome_fantasia) AS fornecedor_nome,
           u.nome AS unidade_nome,
           ia.descricao AS item_descricao
      FROM public.pedidos_entregas_itens ei
      JOIN filtered x ON x.id = ei.id
      JOIN public.pedidos_entregas e ON e.id = ei.entrega_id
      JOIN public.pedidos p ON p.id = ei.pedido_id
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
      LEFT JOIN public.unidades_organizacionais u ON u.id = p.unidade_organizacional_id
      LEFT JOIN public.itens_pedido ip ON ip.id = ei.item_pedido_id
      LEFT JOIN public.itens_ata ia ON ia.id = ip.item_ata_id
      ORDER BY e.data_entrega DESC, ei.id DESC
      OFFSET v_offset LIMIT v_size
  )
  SELECT (SELECT count(*) FROM filtered), coalesce(jsonb_agg(
    to_jsonb(r) - 'entrega_row' - 'pedido_row' || jsonb_build_object('entrega', to_jsonb(r.entrega_row), 'pedido', to_jsonb(r.pedido_row))
  ), '[]'::jsonb) INTO v_history_total, v_history FROM page_rows r;

  WITH filtered AS MATERIALIZED (
    SELECT o.id
      FROM public.pedidos_ocorrencias o
      JOIN public.pedidos p ON p.id = o.pedido_id AND p.municipio_id = v_tenant
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
     WHERE o.municipio_id = v_tenant AND NOT o.resolvida AND app_private.can_access_pedido(p.id)
       AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega, f.razao_social, f.nome_fantasia, o.tipo, o.descricao) ILIKE '%' || v_pattern || '%')
       AND (p_data_inicio IS NULL OR o.created_at::date >= p_data_inicio)
       AND (p_data_fim IS NULL OR o.created_at::date <= p_data_fim)
       AND (p_filtro IS NULL OR p_filtro NOT IN ('ATRASO', 'PARCIAL', 'DIVERGENCIA') OR p_filtro = 'DIVERGENCIA' OR (p_filtro = 'ATRASO' AND o.tipo = 'ATRASO'))
  ), page_rows AS (
    SELECT o.*, p AS pedido_row, coalesce(f.razao_social, f.nome_fantasia) AS fornecedor_nome, u.nome AS unidade_nome
      FROM public.pedidos_ocorrencias o
      JOIN filtered x ON x.id = o.id
      JOIN public.pedidos p ON p.id = o.pedido_id
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id
      LEFT JOIN public.unidades_organizacionais u ON u.id = p.unidade_organizacional_id
      ORDER BY o.created_at DESC, o.id DESC
      OFFSET v_offset LIMIT v_size
  )
  SELECT (SELECT count(*) FROM filtered), coalesce(jsonb_agg(
    to_jsonb(r) - 'pedido_row' || jsonb_build_object('pedido', to_jsonb(r.pedido_row))
  ), '[]'::jsonb) INTO v_occurrence_total, v_occurrences FROM page_rows r;

  RETURN jsonb_build_object(
    'history', jsonb_build_object('rows', v_history, 'total', v_history_total, 'page', v_page, 'page_size', v_size, 'page_count', greatest(1, ceil(v_history_total::numeric / v_size)::bigint), 'has_previous', v_page > 1, 'has_next', v_page < greatest(1, ceil(v_history_total::numeric / v_size)::bigint)),
    'occurrences', jsonb_build_object('rows', v_occurrences, 'total', v_occurrence_total, 'page', v_page, 'page_size', v_size, 'page_count', greatest(1, ceil(v_occurrence_total::numeric / v_size)::bigint), 'has_previous', v_page > 1, 'has_next', v_page < greatest(1, ceil(v_occurrence_total::numeric / v_size)::bigint))
  );
END
$function$;

REVOKE ALL ON FUNCTION public.compras_recebimento_retaguarda_pagina(integer, integer, text, date, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_recebimento_retaguarda_pagina(integer, integer, text, date, date, text, text) TO authenticated;
COMMENT ON FUNCTION public.compras_recebimento_retaguarda_pagina(integer, integer, text, date, date, text, text) IS
  'Retaguarda server-side de recebimentos e ocorrências abertas, com escopo municipal/organizacional, filtros e paginação.';
