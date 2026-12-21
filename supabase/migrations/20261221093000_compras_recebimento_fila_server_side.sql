-- Lacuna 2, passo 2: fila operacional e resumo da Mesa server-side.
CREATE OR REPLACE FUNCTION public.compras_recebimento_fila_pagina(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_busca text DEFAULT NULL,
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
  v_search text := nullif(btrim(p_busca), '');
  v_pattern text;
  v_filter text := upper(coalesce(nullif(btrim(p_filtro), ''), 'TODOS'));
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
  v_summary jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a fila de recebimento' USING ERRCODE = '42501';
  END IF;
  IF v_filter NOT IN ('TODOS', 'PARCIAL', 'ATRASO', 'DIVERGENCIA') THEN
    RAISE EXCEPTION 'Filtro de fila inválido' USING ERRCODE = '22023';
  END IF;
  IF v_search IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  END IF;

  WITH base AS MATERIALIZED (
    SELECT p.id, p.numero_pedido, p.ata_id, p.fornecedor_id, p.status, p.status_aprovacao,
           p.estado_fluxo, p.prioridade, p.responsavel_id, p.correlacao_id, p.versao,
           p.valor_total, p.data_solicitacao, p.data_prevista_entrega, p.local_entrega,
           p.orgao_solicitante_id, p.unidade_organizacional_id, p.unidade_id, p.created_at,
           coalesce(f.nome_fantasia, f.razao_social, 'Fornecedor não informado') AS fornecedor_nome,
           u.nome AS unidade_nome,
           coalesce((SELECT sum(ip.quantidade_solicitada) FROM public.itens_pedido ip WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant), 0) AS requested_units,
           coalesce((SELECT sum(ei.quantidade) FROM public.pedidos_entregas_itens ei WHERE ei.pedido_id = p.id AND ei.municipio_id = v_tenant), 0) AS delivered_units,
           (SELECT count(*) FROM public.pedidos_entregas e WHERE e.pedido_id = p.id AND e.municipio_id = v_tenant) AS delivery_count,
           EXISTS (SELECT 1 FROM public.pedidos_ocorrencias o WHERE o.pedido_id = p.id AND o.municipio_id = v_tenant AND NOT o.resolvida) AS has_open_occurrence
      FROM public.pedidos p
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id AND f.municipio_id = p.municipio_id
      LEFT JOIN public.unidades_organizacionais u ON u.id = p.unidade_organizacional_id AND u.municipio_id = p.municipio_id
     WHERE p.municipio_id = v_tenant
       AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('APROVADO', 'EM_RECEBIMENTO', 'PARCIALMENTE_RECEBIDO', 'COM_DIVERGENCIA')
       AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.local_entrega, f.nome_fantasia, f.razao_social, u.nome) ILIKE v_pattern ESCAPE E'\\')
  ), derived AS MATERIALIZED (
    SELECT b.*, (b.delivered_units > 0 AND b.delivered_units < b.requested_units) AS partial,
           (b.data_prevista_entrega < current_date AND b.delivered_units < b.requested_units) AS late,
           (upper(coalesce(b.estado_fluxo, b.status_aprovacao, b.status, '')) = 'COM_DIVERGENCIA' OR b.has_open_occurrence) AS divergence,
           greatest(0, b.requested_units - b.delivered_units) AS pending_units
      FROM base b
  ), filtered AS MATERIALIZED (
    SELECT * FROM derived d
     WHERE d.pending_units > 0
       AND (v_filter = 'TODOS' OR (v_filter = 'PARCIAL' AND d.partial) OR (v_filter = 'ATRASO' AND d.late) OR (v_filter = 'DIVERGENCIA' AND d.divergence))
  ), page_rows AS (
    SELECT * FROM filtered
    ORDER BY divergence DESC, late DESC, data_prevista_entrega ASC NULLS LAST, id ASC
    OFFSET v_offset LIMIT v_page_size
  )
  SELECT total, rows INTO v_total, v_rows FROM (SELECT
    (SELECT count(*) FROM filtered) AS total,
    (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'pedido', jsonb_build_object('id', id, 'numero_pedido', numero_pedido, 'ata_id', ata_id, 'fornecedor_id', fornecedor_id,
      'status', status, 'status_aprovacao', status_aprovacao, 'estado_fluxo', estado_fluxo, 'prioridade', prioridade,
      'responsavel_id', responsavel_id, 'correlacao_id', correlacao_id, 'versao', versao, 'valor_total', valor_total,
      'data_solicitacao', data_solicitacao, 'data_prevista_entrega', data_prevista_entrega, 'local_entrega', local_entrega,
      'orgao_solicitante_id', orgao_solicitante_id, 'unidade_organizacional_id', unidade_organizacional_id,
      'unidade_id', unidade_id, 'created_at', created_at),
      'fornecedor_nome', fornecedor_nome, 'unidade_nome', unidade_nome, 'estado', upper(coalesce(estado_fluxo, status_aprovacao, status, '')),
      'pending_units', pending_units, 'delivered_units', delivered_units, 'requested_units', requested_units,
      'late', late, 'partial', partial, 'divergence', divergence, 'delivery_count', delivery_count
    ) ORDER BY divergence DESC, late DESC, data_prevista_entrega ASC NULLS LAST, id ASC), '[]'::jsonb) FROM page_rows
  ) AS payload(total, rows);

  WITH all_base AS MATERIALIZED (
    SELECT p.id, p.data_prevista_entrega,
      upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) AS estado,
      coalesce((SELECT sum(ip.quantidade_solicitada) FROM public.itens_pedido ip WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant), 0) AS requested_units,
      coalesce((SELECT sum(ei.quantidade) FROM public.pedidos_entregas_itens ei WHERE ei.pedido_id = p.id AND ei.municipio_id = v_tenant), 0) AS delivered_units,
      EXISTS (SELECT 1 FROM public.pedidos_ocorrencias o WHERE o.pedido_id = p.id AND o.municipio_id = v_tenant AND NOT o.resolvida) AS has_open_occurrence
    FROM public.pedidos p WHERE p.municipio_id = v_tenant
  ), d AS (
    SELECT *, greatest(0, requested_units - delivered_units) AS pending_units,
      (delivered_units > 0 AND delivered_units < requested_units) AS partial,
      (data_prevista_entrega < current_date AND delivered_units < requested_units) AS late,
      (estado = 'COM_DIVERGENCIA' OR has_open_occurrence) AS divergence
    FROM all_base
  )
  SELECT jsonb_build_object(
    'awaiting', count(*) FILTER (WHERE pending_units > 0 AND estado IN ('APROVADO','EM_RECEBIMENTO','PARCIALMENTE_RECEBIDO','COM_DIVERGENCIA')),
    'late', count(*) FILTER (WHERE pending_units > 0 AND late),
    'partial', count(*) FILTER (WHERE pending_units > 0 AND partial),
    'divergences', count(*) FILTER (WHERE pending_units > 0 AND divergence),
    'received', count(*) FILTER (WHERE estado = 'RECEBIDO')
  ) INTO v_summary FROM d;

  RETURN jsonb_build_object('rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_page_size,
    'page_count', greatest(1, ceil(v_total::numeric / v_page_size)::bigint), 'has_previous', v_page > 1,
    'has_next', v_page < greatest(1, ceil(v_total::numeric / v_page_size)::bigint), 'summary', v_summary,
    'search', v_search, 'filter', v_filter);
END
$function$;

REVOKE ALL ON FUNCTION public.compras_recebimento_fila_pagina(integer, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_recebimento_fila_pagina(integer, integer, text, text) TO authenticated;
COMMENT ON FUNCTION public.compras_recebimento_fila_pagina(integer, integer, text, text) IS
  'Fila paginada de recebimento com saldos, atraso, parcial, divergência e resumo operacional no escopo municipal.';
