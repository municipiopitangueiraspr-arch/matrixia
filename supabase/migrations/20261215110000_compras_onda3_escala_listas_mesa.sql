-- Onda 3: escala server-side para listas e indicadores da Central de Compras.
-- As consultas sempre restringem o tenant da sessão e não expõem execução a anon/PUBLIC.
CREATE OR REPLACE FUNCTION public.compras_onda3_pagina(
  p_recurso text,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_busca text DEFAULT NULL,
  p_estado text DEFAULT NULL,
  p_only_open boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 25), 100));
  v_offset bigint;
  v_search text := nullif(btrim(p_busca), '');
  v_pattern text;
  v_resource text := lower(nullif(btrim(p_recurso), ''));
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
  v_states text[];
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a Central de Compras' USING ERRCODE = '42501';
  END IF;
  IF v_resource NOT IN ('atas', 'itens', 'pedidos', 'reservas', 'entregas', 'ocorrencias') THEN
    RAISE EXCEPTION 'Recurso de Compras inválido: %', coalesce(v_resource, '(vazio)') USING ERRCODE = '22023';
  END IF;
  v_offset := (v_page - 1)::bigint * v_page_size;
  IF v_search IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  END IF;
  v_states := CASE WHEN nullif(btrim(p_estado), '') IS NULL THEN NULL ELSE string_to_array(upper(regexp_replace(p_estado, '\\s+', '', 'g')), ',') END;

  IF v_resource = 'atas' THEN
    WITH filtered AS MATERIALIZED (
      SELECT a.* FROM public.atas a
      WHERE a.municipio_id = v_tenant
        AND (v_pattern IS NULL OR concat_ws(' ', a.numero_ata, a.numero_contratacao, a.processo_administrativo, a.numero_pregao, a.objeto) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, municipio_id, numero_ata, numero_contratacao, processo_administrativo, numero_pregao, objeto, data_homologacao, data_assinatura, data_inicio_vigencia, data_fim_vigencia, valor_global, fornecedor_id, situacao, observacoes, modalidade, processo_compras_id, orgao_responsavel_id, created_at, updated_at
      FROM filtered ORDER BY data_fim_vigencia ASC NULLS LAST, id ASC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  ELSIF v_resource = 'itens' THEN
    WITH filtered AS MATERIALIZED (
      SELECT i.*, a.numero_ata FROM public.itens_ata i JOIN public.atas a ON a.id = i.ata_id AND a.municipio_id = i.municipio_id
      WHERE i.municipio_id = v_tenant
        AND (v_pattern IS NULL OR concat_ws(' ', a.numero_ata, i.item_numero, i.descricao, i.especificacao_tecnica) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, ata_id, numero_ata, item_numero, descricao, descricao_detalhada, especificacao_tecnica, unidade_medida, quantidade_contratada, valor_unitario, valor_total, saldo_quantidade, saldo_valor, saldo_abertura_quantidade, data_saldo_abertura, quantidade_executada_legada, situacao, created_at, updated_at
      FROM filtered ORDER BY ata_id ASC, id ASC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  ELSIF v_resource = 'pedidos' THEN
    WITH filtered AS MATERIALIZED (
      SELECT p.* FROM public.pedidos p
      WHERE p.municipio_id = v_tenant
        AND (v_states IS NULL OR upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) = ANY(v_states))
        AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.numero_requisicao, p.correlacao_id) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, numero_pedido, ata_id, fornecedor_id, status, status_aprovacao, estado_fluxo, prioridade, responsavel_id, correlacao_id, versao, valor_total, data_solicitacao, data_prevista_entrega, orgao_solicitante_id, unidade_organizacional_id, unidade_id, created_at, updated_at
      FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  ELSIF v_resource = 'reservas' THEN
    WITH filtered AS MATERIALIZED (
      SELECT r.*, p.numero_pedido FROM public.pedidos_reservas r JOIN public.pedidos p ON p.id = r.pedido_id AND p.municipio_id = r.municipio_id
      WHERE r.municipio_id = v_tenant
        AND (v_states IS NULL OR upper(coalesce(r.status, '')) = ANY(v_states))
        AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, r.item_ata_id::text, r.status) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, pedido_id, numero_pedido, item_pedido_id, item_ata_id, quantidade, valor, status, criada_em, liberada_em, motivo_liberacao
      FROM filtered ORDER BY criada_em DESC, id DESC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  ELSIF v_resource = 'entregas' THEN
    WITH filtered AS MATERIALIZED (
      SELECT e.*, p.numero_pedido FROM public.pedidos_entregas e JOIN public.pedidos p ON p.id = e.pedido_id AND p.municipio_id = e.municipio_id
      WHERE e.municipio_id = v_tenant
        AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, e.documento_referencia, e.tipo) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, pedido_id, numero_pedido, numero, data_entrega, tipo, documento_referencia, observacao, recebido_por, created_at
      FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  ELSE
    WITH filtered AS MATERIALIZED (
      SELECT o.*, p.numero_pedido FROM public.pedidos_ocorrencias o JOIN public.pedidos p ON p.id = o.pedido_id AND p.municipio_id = o.municipio_id
      WHERE o.municipio_id = v_tenant
        AND (NOT p_only_open OR NOT o.resolvida)
        AND (v_states IS NULL OR upper(coalesce(o.severidade, '')) = ANY(v_states))
        AND (v_pattern IS NULL OR concat_ws(' ', o.tipo, o.descricao, p.numero_pedido, o.status) ILIKE v_pattern ESCAPE E'\\')
    ), page_rows AS (
      SELECT id, municipio_id, pedido_id, numero_pedido, entrega_id, tipo, severidade, descricao, resolvida, status, responsavel_id, prazo, bloqueante, instrucao, resolucao, registrada_por, resolvida_por, resolvida_em, created_at, updated_at
      FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
    ) SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb) INTO v_total, v_rows;
  END IF;

  RETURN jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size,
    'page_count', greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'has_previous', v_page > 1,
    'has_next', v_page < greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'resource', v_resource,
    'search', v_search,
    'states', v_states,
    'only_open', p_only_open
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.compras_mesa_resumo()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a Mesa de Compras' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'drafts', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) = 'RASCUNHO'),
    'returned', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) = 'DEVOLVIDO'),
    'approvals', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('ENVIADO_PARA_ANALISE','EM_ANALISE')),
    'receipts', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('APROVADO','EM_RECEBIMENTO','PARCIALMENTE_RECEBIDO','COM_DIVERGENCIA','RECEBIDO')),
    'ready_to_close', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) = 'RECEBIDO'),
    'blocking_issues', (SELECT count(*) FROM public.pedidos_ocorrencias o WHERE o.municipio_id = v_tenant AND NOT o.resolvida AND o.bloqueante),
    'pending_reversals', (SELECT count(*) FROM public.pedidos_estornos e WHERE e.municipio_id = v_tenant AND upper(coalesce(e.status, '')) = 'SOLICITADO'),
    'critical_balances', (SELECT count(*) FROM public.itens_ata i WHERE i.municipio_id = v_tenant AND coalesce(i.quantidade_contratada, 0) > 0 AND coalesce(i.saldo_quantidade, 0) / nullif(i.quantidade_contratada, 0) <= 0.2),
    'total_items', (SELECT count(*) FROM public.itens_ata i WHERE i.municipio_id = v_tenant),
    'available_units', (SELECT coalesce(sum(i.saldo_quantidade), 0) FROM public.itens_ata i WHERE i.municipio_id = v_tenant),
    'late_deliveries', (SELECT count(*) FROM public.pedidos p WHERE p.municipio_id = v_tenant AND p.data_prevista_entrega < current_date AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('APROVADO','EM_RECEBIMENTO','PARCIALMENTE_RECEBIDO','COM_DIVERGENCIA') AND EXISTS (SELECT 1 FROM public.itens_pedido ip WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant AND ip.quantidade_solicitada > coalesce((SELECT sum(ei.quantidade) FROM public.pedidos_entregas_itens ei WHERE ei.pedido_id = p.id AND ei.item_pedido_id = ip.id AND ei.municipio_id = v_tenant), 0))),
    'expiring_minutes', (SELECT count(*) FROM public.atas a WHERE a.municipio_id = v_tenant AND a.data_fim_vigencia >= current_date AND a.data_fim_vigencia <= current_date + 90),
    'generated_at', clock_timestamp()
  ) INTO v_result;
  RETURN v_result;
END
$function$;

REVOKE ALL ON FUNCTION public.compras_onda3_pagina(text, integer, integer, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_onda3_pagina(text, integer, integer, text, text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.compras_mesa_resumo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_mesa_resumo() TO authenticated;
