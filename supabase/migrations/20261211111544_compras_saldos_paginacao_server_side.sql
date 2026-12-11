-- Consulta de saldos paginada para a Onda 3.
-- A tabela de itens usa offset/count server-side; o resumo é calculado sobre
-- todo o recorte autorizado, nunca apenas sobre a página exibida.
CREATE OR REPLACE FUNCTION public.gestao_atas_consulta_saldos_paginado(
  p_ata_id integer DEFAULT NULL,
  p_item_ata_id integer DEFAULT NULL,
  p_orgao_id integer DEFAULT NULL,
  p_periodo_inicio date DEFAULT NULL,
  p_periodo_fim date DEFAULT NULL,
  p_busca text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_tenant uuid := app_private.current_municipio_id();
  v_page integer;
  v_page_size integer;
  v_offset bigint;
  v_search text;
  v_search_pattern text;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar saldos' USING ERRCODE = '42501';
  END IF;
  IF p_periodo_inicio IS NOT NULL AND p_periodo_fim IS NOT NULL
     AND p_periodo_inicio > p_periodo_fim THEN
    RAISE EXCEPTION 'Período inválido: a data inicial deve preceder a final' USING ERRCODE = '22023';
  END IF;

  v_page := greatest(1, coalesce(p_page, 1));
  v_page_size := greatest(1, least(coalesce(p_page_size, 25), 100));
  v_offset := (v_page - 1)::bigint * v_page_size;
  v_search := nullif(btrim(p_busca), '');
  IF v_search IS NOT NULL THEN
    v_search_pattern := '%' ||
      replace(replace(replace(v_search, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') ||
      '%';
  END IF;

  WITH filtered AS MATERIALIZED (
    SELECT
      v.*,
      coalesce(scope.consumido_qtd, v.consumido_qtd_operacional)::numeric AS consumido_qtd_consulta,
      coalesce(scope.reservado_qtd, v.reservado_qtd)::numeric AS reservado_qtd_consulta,
      coalesce(periodo.consumo_periodo_qtd, 0)::numeric AS consumo_periodo_qtd,
      coalesce(periodo.consumo_periodo_valor, 0)::numeric AS consumo_periodo_valor,
      coalesce(periodo.consumos_periodo, 0)::bigint AS consumos_periodo
    FROM public.vw_matrixia_atas_saude_itens v
    LEFT JOIN LATERAL (
      SELECT
        (SELECT coalesce(sum(c.quantidade), 0)
           FROM public.consumos c
          WHERE c.municipio_id = v.municipio_id
            AND c.item_ata_id = v.item_ata_id
            AND c.orgao_solicitante_id = p_orgao_id
            AND (v.saldo_abertura_quantidade IS NULL OR c.data_consumo > v.data_saldo_abertura)
        ) AS consumido_qtd,
        (SELECT coalesce(sum(
            CASE WHEN v.saldo_abertura_quantidade IS NOT NULL
              THEN greatest(0, r.quantidade - coalesce((
                SELECT sum(c.quantidade)
                  FROM public.consumos c
                 WHERE c.municipio_id = r.municipio_id
                   AND c.item_pedido_id = r.item_pedido_id
                   AND c.data_consumo > v.data_saldo_abertura
              ), 0))
              ELSE r.quantidade
            END
          ), 0)
           FROM public.pedidos_reservas r
           JOIN public.pedidos p ON p.id = r.pedido_id AND p.municipio_id = r.municipio_id
          WHERE r.municipio_id = v.municipio_id
            AND r.item_ata_id = v.item_ata_id
            AND p.orgao_solicitante_id = p_orgao_id
            AND upper(coalesce(r.status, '')) IN ('ATIVA', 'RESERVADA')
        ) AS reservado_qtd
    ) scope ON p_orgao_id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT
        sum(c.quantidade) AS consumo_periodo_qtd,
        sum(c.valor_total) AS consumo_periodo_valor,
        count(*) AS consumos_periodo
      FROM public.consumos c
      WHERE c.municipio_id = v_tenant
        AND c.item_ata_id = v.item_ata_id
        AND (p_periodo_inicio IS NULL OR c.data_consumo >= p_periodo_inicio)
        AND (p_periodo_fim IS NULL OR c.data_consumo <= p_periodo_fim)
        AND (p_orgao_id IS NULL OR c.orgao_solicitante_id = p_orgao_id)
    ) periodo ON true
    WHERE v.municipio_id = v_tenant
      AND (p_ata_id IS NULL OR v.ata_id = p_ata_id)
      AND (p_item_ata_id IS NULL OR v.item_ata_id = p_item_ata_id)
      AND (
        p_orgao_id IS NULL
        OR EXISTS (
          SELECT 1
            FROM public.atas a
           WHERE a.id = v.ata_id
             AND a.municipio_id = v_tenant
             AND (
               a.orgao_responsavel_id = p_orgao_id
               OR EXISTS (
                 SELECT 1
                   FROM public.atas_orgaos_consumidores link
                  WHERE link.ata_id = a.id
                    AND link.orgao_id = p_orgao_id
                    AND link.ativo
               )
             )
        )
      )
      AND (
        v_search IS NULL
        OR concat_ws(' ', v.numero_ata, v.item_numero, v.descricao)
             ILIKE v_search_pattern ESCAPE E'\\'
      )
  ), summary AS (
    SELECT
      count(*)::bigint AS itens_total,
      count(*) FILTER (WHERE reconciliacao_status <> 'CANDIDATO_RECONCILIADO')::bigint AS itens_pendentes,
      count(*) FILTER (WHERE abs(divergencia_qtd) > 0.0001 OR abs(divergencia_valor) > 0.01)::bigint AS itens_divergentes,
      count(*) FILTER (
        WHERE contratado_qtd > 0
          AND saldo_armazenado_qtd / nullif(contratado_qtd, 0) <= 0.2
      )::bigint AS itens_criticos,
      coalesce(sum(reservas_ativas), 0)::bigint AS reservas_ativas,
      coalesce(sum(contratado_qtd), 0)::numeric AS contratado_qtd,
      coalesce(sum(saldo_armazenado_qtd), 0)::numeric AS saldo_armazenado_qtd,
      coalesce(sum(reservado_qtd_consulta), 0)::numeric AS reservado_qtd,
      coalesce(sum(consumido_qtd_consulta), 0)::numeric AS consumido_qtd,
      coalesce(sum(consumo_periodo_qtd), 0)::numeric AS consumo_periodo_qtd,
      coalesce(sum(consumo_periodo_valor), 0)::numeric AS consumo_periodo_valor,
      bool_or(reconciliacao_status = 'INCONSISTENTE') AS tem_inconsistencia,
      bool_or(reconciliacao_status = 'PENDENTE_VALIDACAO') AS tem_pendencia
    FROM filtered
  ), page_rows AS (
    SELECT *
      FROM filtered
     ORDER BY ata_id, item_ata_id
     OFFSET v_offset
     LIMIT v_page_size
  )
  SELECT jsonb_build_object(
    'status', CASE
      WHEN coalesce(summary.tem_inconsistencia, false) THEN 'INCONSISTENTE'
      WHEN coalesce(summary.tem_pendencia, false) THEN 'PENDENTE_VALIDACAO'
      ELSE 'CANDIDATO_RECONCILIADO'
    END,
    'itens', coalesce((
      SELECT jsonb_agg(to_jsonb(row) ORDER BY row.ata_id, row.item_ata_id)
        FROM page_rows row
    ), '[]'::jsonb),
    'resumo', jsonb_build_object(
      'itens_total', summary.itens_total,
      'itens_pendentes', summary.itens_pendentes,
      'itens_divergentes', summary.itens_divergentes,
      'itens_criticos', summary.itens_criticos,
      'reservas_ativas', summary.reservas_ativas,
      'contratado_qtd', summary.contratado_qtd,
      'saldo_armazenado_qtd', summary.saldo_armazenado_qtd,
      'reservado_qtd', summary.reservado_qtd,
      'consumido_qtd', summary.consumido_qtd,
      'consumo_periodo_qtd', summary.consumo_periodo_qtd,
      'consumo_periodo_valor', summary.consumo_periodo_valor
    ),
    'paginacao', jsonb_build_object(
      'page', v_page,
      'page_size', v_page_size,
      'total', summary.itens_total,
      'page_count', greatest(1, ceil(summary.itens_total::numeric / v_page_size)::bigint),
      'has_previous', v_page > 1,
      'has_next', v_page < greatest(1, ceil(summary.itens_total::numeric / v_page_size)::bigint)
    ),
    'filtros', jsonb_build_object(
      'ata_id', p_ata_id,
      'item_ata_id', p_item_ata_id,
      'orgao_id', p_orgao_id,
      'periodo_inicio', p_periodo_inicio,
      'periodo_fim', p_periodo_fim,
      'busca', v_search
    ),
    'formula', 'saldo_abertura - reservado_ativo - consumos_posteriores_a_data_abertura; sem abertura: contratado - reservado_ativo - consumido'
  ) INTO v_result
    FROM summary;

  RETURN v_result;
END
$function$;

REVOKE ALL ON FUNCTION public.gestao_atas_consulta_saldos_paginado(integer, integer, integer, date, date, text, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestao_atas_consulta_saldos_paginado(integer, integer, integer, date, date, text, integer, integer)
  TO authenticated;
