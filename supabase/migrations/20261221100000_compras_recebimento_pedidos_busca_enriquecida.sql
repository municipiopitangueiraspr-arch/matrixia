-- Lacuna 2, passo 3: busca de pedidos para recebimento sem catálogo amplo no navegador.
CREATE OR REPLACE FUNCTION public.compras_recebimento_pedidos_pagina(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 8,
  p_busca text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 8), 50));
  v_offset bigint := (v_page - 1)::bigint * v_page_size;
  v_search text := nullif(btrim(p_busca), '');
  v_pattern text;
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar pedidos de recebimento' USING ERRCODE = '42501';
  END IF;
  IF v_search IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  END IF;
  WITH base AS MATERIALIZED (
    SELECT p.id, p.numero_pedido, p.ata_id, p.fornecedor_id, p.status, p.status_aprovacao, p.estado_fluxo,
           p.prioridade, p.responsavel_id, p.correlacao_id, p.versao, p.valor_total, p.data_solicitacao,
           p.data_prevista_entrega, p.local_entrega, p.orgao_solicitante_id, p.unidade_organizacional_id,
           p.unidade_id, p.created_at, f.nome_fantasia AS fornecedor_nome_fantasia,
           f.razao_social AS fornecedor_razao_social, u.nome AS unidade_nome,
           coalesce((SELECT sum(ip.quantidade_solicitada) FROM public.itens_pedido ip WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant), 0) AS requested_units,
           coalesce((SELECT sum(ei.quantidade) FROM public.pedidos_entregas_itens ei WHERE ei.pedido_id = p.id AND ei.municipio_id = v_tenant), 0) AS delivered_units
      FROM public.pedidos p
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id AND f.municipio_id = p.municipio_id
      LEFT JOIN public.unidades_organizacionais u ON u.id = p.unidade_organizacional_id AND u.municipio_id = p.municipio_id
     WHERE p.municipio_id = v_tenant
       AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('APROVADO', 'EM_RECEBIMENTO', 'PARCIALMENTE_RECEBIDO', 'COM_DIVERGENCIA')
       AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega, f.nome_fantasia, f.razao_social, f.cnpj, u.nome) ILIKE v_pattern ESCAPE E'\\')
  ), filtered AS MATERIALIZED (
    SELECT * FROM base WHERE requested_units > delivered_units
  ), page_rows AS (
    SELECT * FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
  )
  SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id', id, 'numero_pedido', numero_pedido, 'ata_id', ata_id, 'fornecedor_id', fornecedor_id,
    'status', status, 'status_aprovacao', status_aprovacao, 'estado_fluxo', estado_fluxo, 'prioridade', prioridade,
    'responsavel_id', responsavel_id, 'correlacao_id', correlacao_id, 'versao', versao, 'valor_total', valor_total,
    'data_solicitacao', data_solicitacao, 'data_prevista_entrega', data_prevista_entrega, 'local_entrega', local_entrega,
    'orgao_solicitante_id', orgao_solicitante_id, 'unidade_organizacional_id', unidade_organizacional_id,
    'unidade_id', unidade_id, 'created_at', created_at, 'fornecedor_nome', coalesce(fornecedor_nome_fantasia, fornecedor_razao_social, 'Fornecedor não informado'),
    'unidade_nome', unidade_nome, 'requested_units', requested_units, 'delivered_units', delivered_units,
    'pending_units', greatest(0, requested_units - delivered_units)
  ) ORDER BY created_at DESC, id DESC) FROM page_rows), '[]'::jsonb)
    INTO v_total, v_rows;
  RETURN jsonb_build_object('rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_page_size,
    'page_count', greatest(1, ceil(v_total::numeric / v_page_size)::bigint), 'has_previous', v_page > 1,
    'has_next', v_page < greatest(1, ceil(v_total::numeric / v_page_size)::bigint), 'search', v_search);
END
$function$;

REVOKE ALL ON FUNCTION public.compras_recebimento_pedidos_pagina(integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_recebimento_pedidos_pagina(integer, integer, text) TO authenticated;
COMMENT ON FUNCTION public.compras_recebimento_pedidos_pagina(integer, integer, text) IS
  'Busca paginada de pedidos de recebimento com fornecedor, unidade e saldo pendente server-side.';
