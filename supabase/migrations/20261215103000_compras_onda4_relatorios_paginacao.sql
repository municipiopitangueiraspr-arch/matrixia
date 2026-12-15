-- Fase 5 — Onda 4: paginação server-side dos relatórios.
-- Mantém compras_relatorio como contrato legado e oferece uma página controlada.
-- A lista nunca é carregada integralmente no navegador; a RPC rejeita offsets
-- além da janela segura do contrato legado quando o resultado estiver truncado.

CREATE OR REPLACE FUNCTION public.compras_relatorio_pagina(
  p_relatorio text,
  p_periodo_inicio date DEFAULT NULL,
  p_periodo_fim date DEFAULT NULL,
  p_ata_id integer DEFAULT NULL,
  p_orgao_id integer DEFAULT NULL,
  p_offset integer DEFAULT 0,
  p_limite integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_limite integer := least(greatest(coalesce(p_limite, 100), 1), 100);
  v_full jsonb;
  v_linhas jsonb;
  v_page jsonb;
  v_total integer;
  v_truncado boolean;
  v_id text := upper(btrim(coalesce(p_relatorio, '')));
  v_count_key text;
BEGIN
  IF p_offset IS NOT NULL AND p_offset < 0 THEN
    RAISE EXCEPTION 'offset inválido' USING ERRCODE = '22023';
  END IF;
  IF p_limite IS NOT NULL AND (p_limite < 1 OR p_limite > 100) THEN
    RAISE EXCEPTION 'limite deve estar entre 1 e 100' USING ERRCODE = '22023';
  END IF;

  -- O contrato legado calcula até 5.000 linhas. A paginação pública não expõe
  -- esse conjunto ao cliente, mas também não promete uma página inexistente
  -- quando a fonte já informou que foi truncada.
  v_full := public.compras_relatorio(
    p_relatorio,
    p_periodo_inicio,
    p_periodo_fim,
    p_ata_id,
    p_orgao_id,
    5000
  );
  v_linhas := coalesce(v_full->'linhas', '[]'::jsonb);
  v_truncado := coalesce((v_full->>'truncado')::boolean, false);

  v_count_key := CASE v_id
    WHEN 'EXECUCAO' THEN 'atas'
    WHEN 'SALDOS' THEN 'itens_criticos'
    WHEN 'CONSUMO' THEN 'itens'
    WHEN 'PROJECAO' THEN 'itens_analisados'
    WHEN 'VENCIMENTOS' THEN 'atas'
    WHEN 'RISCOS' THEN 'atas_avaliadas'
    WHEN 'FORNECEDORES' THEN 'fornecedores'
    WHEN 'PEDIDOS' THEN 'pedidos'
    WHEN 'APROVACOES' THEN 'pedidos'
    WHEN 'HISTORICO' THEN 'registros'
    WHEN 'AUDITORIA' THEN 'eventos'
    ELSE NULL
  END;

  IF v_id = 'DIVERGENCIAS' THEN
    SELECT coalesce(sum((item->>'valor')::integer), 0)
      INTO v_total
      FROM jsonb_array_elements(coalesce(v_full->'resumo', '[]'::jsonb)) item
     WHERE item->>'chave' IN ('divergencias_saldo', 'ocorrencias');
  ELSIF v_count_key IS NOT NULL THEN
    SELECT coalesce((item->>'valor')::integer, 0)
      INTO v_total
      FROM jsonb_array_elements(coalesce(v_full->'resumo', '[]'::jsonb)) item
     WHERE item->>'chave' = v_count_key;
  END IF;
  v_total := coalesce(v_total, jsonb_array_length(v_linhas));

  IF v_offset >= jsonb_array_length(v_linhas) AND v_truncado THEN
    RAISE EXCEPTION 'O relatório excede a janela paginável; refine os filtros para consultar esta página' USING ERRCODE = '54000';
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY ord), '[]'::jsonb)
    INTO v_page
    FROM jsonb_array_elements(v_linhas) WITH ORDINALITY AS rows(item, ord)
   WHERE ord > v_offset AND ord <= v_offset + v_limite;

  RETURN v_full || jsonb_build_object(
    'linhas', v_page,
    'total_linhas', v_total,
    'limite_aplicado', v_limite,
    'offset_aplicado', v_offset,
    'truncado', v_truncado OR v_total > v_offset + v_limite
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.compras_relatorio_pagina(text,date,date,integer,integer,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_relatorio_pagina(text,date,date,integer,integer,integer,integer) TO authenticated;

COMMENT ON FUNCTION public.compras_relatorio_pagina(text,date,date,integer,integer,integer,integer) IS
  'Página server-side de relatório da Central, no máximo 100 linhas, respeitando RLS e informando o total derivado pelo backend.';
