-- Onda 2 — busca contextual para início da conferência de recebimento.
-- A fila continua protegida pelo tenant atual e pela RPC transacional existente.

CREATE OR REPLACE FUNCTION public.compras_onda3_pagina(
  p_recurso text,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_busca text DEFAULT NULL,
  p_estado text DEFAULT NULL,
  p_only_open boolean DEFAULT false,
  p_fornecedor_id integer DEFAULT NULL,
  p_only_late boolean DEFAULT false,
  p_only_balance_insufficient boolean DEFAULT false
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
  v_resource text := lower(nullif(btrim(p_recurso), ''));
  v_states text[];
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar a Central de Compras' USING ERRCODE = '42501';
  END IF;
  IF v_resource <> 'pedidos' THEN
    RETURN public.compras_onda3_pagina(v_resource, v_page, v_page_size, p_busca, p_estado, p_only_open);
  END IF;
  IF v_search IS NOT NULL THEN
    v_pattern := '%' || replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
  END IF;
  v_states := CASE WHEN nullif(btrim(p_estado), '') IS NULL THEN NULL ELSE string_to_array(upper(regexp_replace(p_estado, '\\s+', '', 'g')), ',') END;

  WITH filtered AS MATERIALIZED (
    SELECT p.*
      FROM public.pedidos p
      LEFT JOIN public.fornecedores f ON f.id = p.fornecedor_id AND f.municipio_id = p.municipio_id
     WHERE p.municipio_id = v_tenant
       AND (v_states IS NULL OR upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) = ANY(v_states))
       AND (p_fornecedor_id IS NULL OR p.fornecedor_id = p_fornecedor_id)
       AND (v_pattern IS NULL OR concat_ws(' ', p.numero_pedido, p.numero_requisicao, p.correlacao_id, p.local_entrega, f.razao_social, f.nome_fantasia, f.cnpj) ILIKE v_pattern ESCAPE E'\\')
       AND (NOT p_only_late OR (
         p.data_prevista_entrega < current_date
         AND upper(coalesce(p.estado_fluxo, p.status_aprovacao, p.status, '')) IN ('APROVADO','EM_RECEBIMENTO','PARCIALMENTE_RECEBIDO','COM_DIVERGENCIA')
         AND EXISTS (
           SELECT 1 FROM public.itens_pedido ip
            WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant
              AND ip.quantidade_solicitada > coalesce((
                SELECT sum(ei.quantidade) FROM public.pedidos_entregas_itens ei
                 WHERE ei.pedido_id = p.id AND ei.item_pedido_id = ip.id AND ei.municipio_id = v_tenant
              ), 0)
         )
       ))
       AND (NOT p_only_balance_insufficient OR EXISTS (
         SELECT 1
           FROM public.itens_pedido ip
           JOIN public.itens_ata ia ON ia.id = ip.item_ata_id AND ia.municipio_id = v_tenant
          WHERE ip.pedido_id = p.id AND ip.municipio_id = v_tenant
            AND ip.quantidade_solicitada > coalesce(ia.saldo_quantidade, 0)
       ))
  ), page_rows AS (
    SELECT id, numero_pedido, ata_id, fornecedor_id, status, status_aprovacao, estado_fluxo,
           prioridade, responsavel_id, correlacao_id, versao, valor_total, data_solicitacao,
           data_prevista_entrega, local_entrega, orgao_solicitante_id, unidade_organizacional_id, unidade_id,
           created_at, updated_at
      FROM filtered ORDER BY created_at DESC, id DESC OFFSET v_offset LIMIT v_page_size
  )
  SELECT (SELECT count(*) FROM filtered), coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x), '[]'::jsonb)
    INTO v_total, v_rows;

  RETURN jsonb_build_object(
    'rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_page_size,
    'page_count', greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'has_previous', v_page > 1,
    'has_next', v_page < greatest(1, ceil(v_total::numeric / v_page_size)::bigint),
    'resource', v_resource, 'search', v_search, 'states', v_states,
    'only_open', p_only_open, 'fornecedor_id', p_fornecedor_id,
    'only_late', p_only_late, 'only_balance_insufficient', p_only_balance_insufficient
  );
END
$function$;

REVOKE ALL ON FUNCTION public.compras_onda3_pagina(text, integer, integer, text, text, boolean, integer, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_onda3_pagina(text, integer, integer, text, text, boolean, integer, boolean, boolean) TO authenticated;

COMMENT ON FUNCTION public.compras_onda3_pagina(text, integer, integer, text, text, boolean, integer, boolean, boolean) IS
  'Fila server-side de Compras com busca contextual por pedido, fornecedor e local de entrega.';
