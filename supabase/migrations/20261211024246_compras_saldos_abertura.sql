-- Saldo importado é uma fotografia de abertura que já incorpora execução legada.
-- Consumos anteriores/na data de extração permanecem em histórico, mas não reduzem
-- novamente o saldo disponível. Itens sem abertura preservam a fórmula anterior.

CREATE OR REPLACE VIEW public.vw_matrixia_atas_saude_itens AS
WITH base AS (
  SELECT ia.municipio_id, ia.id AS item_ata_id, ia.ata_id, a.numero_ata,
    a.situacao AS situacao_ata, a.data_fim_vigencia, ia.item_numero, ia.descricao,
    ia.unidade_medida, coalesce(ia.quantidade_contratada,0)::numeric AS contratado_qtd,
    coalesce(ia.valor_unitario,0)::numeric AS valor_unitario,
    coalesce(ia.valor_total,0)::numeric AS contratado_valor,
    coalesce(ia.saldo_quantidade,0)::numeric AS saldo_armazenado_qtd,
    coalesce(ia.saldo_valor,0)::numeric AS saldo_armazenado_valor,
    ia.situacao AS situacao_item, ia.saldo_abertura_quantidade,
    ia.data_saldo_abertura, ia.quantidade_executada_legada
  FROM public.itens_ata ia
  JOIN public.atas a ON a.id=ia.ata_id AND a.municipio_id=ia.municipio_id
  WHERE ia.municipio_id=app_private.current_municipio_id()
    AND coalesce(ia.situacao,'') NOT IN ('CANCELADO','INATIVO')
), consumos AS (
  SELECT c.municipio_id,c.item_ata_id,
    coalesce(sum(c.quantidade),0)::numeric AS consumido_qtd,
    coalesce(sum(c.valor_total),0)::numeric AS consumido_valor,
    count(*)::bigint AS consumos_registrados,
    coalesce(sum(c.quantidade) FILTER (WHERE b.saldo_abertura_quantidade IS NULL OR c.data_consumo>b.data_saldo_abertura),0)::numeric AS consumido_qtd_operacional,
    coalesce(sum(c.valor_total) FILTER (WHERE b.saldo_abertura_quantidade IS NULL OR c.data_consumo>b.data_saldo_abertura),0)::numeric AS consumido_valor_operacional
  FROM public.consumos c
  JOIN base b ON b.municipio_id=c.municipio_id AND b.item_ata_id=c.item_ata_id
  GROUP BY c.municipio_id,c.item_ata_id
), reservas AS (
  SELECT r.municipio_id,r.item_ata_id,
    coalesce(sum(greatest(0,r.quantidade-CASE WHEN b.saldo_abertura_quantidade IS NOT NULL
      THEN coalesce(c.consumido_vinculado,0) ELSE 0 END))
      FILTER (WHERE upper(coalesce(r.status,'')) IN ('ATIVA','RESERVADA')),0)::numeric AS reservado_qtd,
    count(*) FILTER (WHERE upper(coalesce(r.status,'')) IN ('ATIVA','RESERVADA'))::bigint AS reservas_ativas
  FROM public.pedidos_reservas r
  JOIN base b ON b.municipio_id=r.municipio_id AND b.item_ata_id=r.item_ata_id
  LEFT JOIN LATERAL (
    SELECT coalesce(sum(consumo.quantidade),0)::numeric AS consumido_vinculado
    FROM public.consumos consumo
    WHERE consumo.municipio_id=r.municipio_id
      AND consumo.item_pedido_id=r.item_pedido_id
      AND (b.saldo_abertura_quantidade IS NULL OR consumo.data_consumo>b.data_saldo_abertura)
  ) c ON true
  WHERE r.municipio_id=app_private.current_municipio_id()
  GROUP BY r.municipio_id,r.item_ata_id
), ajustes AS (
  SELECT a.municipio_id,a.item_ata_id,
    coalesce(sum((a.metadados->>'saldo_abertura_delta')::numeric)
      FILTER (WHERE nullif(a.metadados->>'saldo_abertura_delta','') IS NOT NULL),0)::numeric AS ajuste_abertura_qtd
  FROM public.ajustes_saldo_itens a
  JOIN base b ON b.municipio_id=a.municipio_id AND b.item_ata_id=a.item_ata_id
  WHERE b.saldo_abertura_quantidade IS NOT NULL
  GROUP BY a.municipio_id,a.item_ata_id
), derived AS (
  SELECT b.*,
    coalesce(r.reservado_qtd,0)::numeric AS reservado_qtd,
    coalesce(r.reservas_ativas,0)::bigint AS reservas_ativas,
    coalesce(c.consumido_qtd,0)::numeric AS consumido_qtd,
    coalesce(c.consumido_valor,0)::numeric AS consumido_valor,
    coalesce(c.consumos_registrados,0)::bigint AS consumos_registrados,
    coalesce(c.consumido_qtd_operacional,0)::numeric AS consumido_qtd_operacional,
    coalesce(c.consumido_valor_operacional,0)::numeric AS consumido_valor_operacional,
    coalesce(a.ajuste_abertura_qtd,0)::numeric AS ajuste_abertura_qtd,
    (coalesce(b.saldo_abertura_quantidade,b.contratado_qtd)
      - coalesce(r.reservado_qtd,0) - coalesce(c.consumido_qtd_operacional,0)
      + CASE WHEN b.saldo_abertura_quantidade IS NOT NULL THEN coalesce(a.ajuste_abertura_qtd,0) ELSE 0 END)::numeric AS saldo_derivado_qtd,
    ((CASE WHEN b.saldo_abertura_quantidade IS NOT NULL
        THEN b.saldo_abertura_quantidade*b.valor_unitario ELSE b.contratado_valor END)
      - coalesce(r.reservado_qtd,0)*b.valor_unitario
      - coalesce(c.consumido_valor_operacional,0)
      + CASE WHEN b.saldo_abertura_quantidade IS NOT NULL THEN coalesce(a.ajuste_abertura_qtd,0)*b.valor_unitario ELSE 0 END)::numeric AS saldo_derivado_valor
  FROM base b
  LEFT JOIN consumos c ON c.municipio_id=b.municipio_id AND c.item_ata_id=b.item_ata_id
  LEFT JOIN reservas r ON r.municipio_id=b.municipio_id AND r.item_ata_id=b.item_ata_id
  LEFT JOIN ajustes a ON a.municipio_id=b.municipio_id AND a.item_ata_id=b.item_ata_id
)
SELECT d.municipio_id,d.item_ata_id,d.ata_id,d.numero_ata,d.situacao_ata,d.data_fim_vigencia,
  d.item_numero,d.descricao,d.unidade_medida,d.contratado_qtd,d.valor_unitario,d.contratado_valor,
  d.saldo_armazenado_qtd,d.saldo_armazenado_valor,d.situacao_item,
  d.reservado_qtd,d.reservas_ativas,d.consumido_qtd,d.consumido_valor,d.consumos_registrados,
  d.saldo_derivado_qtd,d.saldo_derivado_valor,
  (d.saldo_armazenado_qtd-d.saldo_derivado_qtd
    -CASE WHEN d.saldo_abertura_quantidade IS NOT NULL THEN d.reservado_qtd ELSE 0 END)::numeric AS divergencia_qtd,
  (d.saldo_armazenado_valor-d.saldo_derivado_valor
    -CASE WHEN d.saldo_abertura_quantidade IS NOT NULL THEN d.reservado_qtd*d.valor_unitario ELSE 0 END)::numeric AS divergencia_valor,
  CASE
    WHEN d.saldo_derivado_qtd < -0.0001 THEN 'INCONSISTENTE'
    WHEN abs(d.saldo_armazenado_qtd-d.saldo_derivado_qtd
        -CASE WHEN d.saldo_abertura_quantidade IS NOT NULL THEN d.reservado_qtd ELSE 0 END)>0.0001
      OR abs(d.saldo_armazenado_valor-d.saldo_derivado_valor
        -CASE WHEN d.saldo_abertura_quantidade IS NOT NULL THEN d.reservado_qtd*d.valor_unitario ELSE 0 END)>0.01 THEN 'PENDENTE_VALIDACAO'
    ELSE 'CANDIDATO_RECONCILIADO'
  END AS reconciliacao_status,
  CASE WHEN d.saldo_abertura_quantidade IS NOT NULL
    THEN 'saldo_abertura - reservado_ativo - consumos_posteriores_a_data_abertura'
    ELSE 'contratado - reservado_ativo - consumido'
  END::text AS formula_aplicada,
  d.saldo_abertura_quantidade,d.data_saldo_abertura,d.quantidade_executada_legada,
  d.consumido_qtd_operacional,d.consumido_valor_operacional,
  d.ajuste_abertura_qtd
FROM derived d;

REVOKE ALL ON public.vw_matrixia_atas_saude_itens FROM PUBLIC,anon;
GRANT SELECT ON public.vw_matrixia_atas_saude_itens TO authenticated;

CREATE OR REPLACE FUNCTION public.gestao_atas_ajustar_saldo(
  p_item_ata_id integer,p_saldo_novo numeric,p_justificativa text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,app_private
AS $function$
DECLARE
  v_tenant uuid:=app_private.current_municipio_id();
  v_user integer:=app_private.current_user_id();
  v_item public.itens_ata;
  v_diag public.vw_matrixia_atas_saude_itens;
  v_diag_depois public.vw_matrixia_atas_saude_itens;
  v_ajuste_id bigint;
  v_minimo numeric;
  v_teto numeric;
  v_delta_abertura numeric;
  v_saldo_armazenado_novo numeric;
BEGIN
  IF v_tenant IS NULL OR v_user IS NULL OR NOT (
    app_private.has_municipio_role(v_tenant,ARRAY['tenant_admin'::text,'compras_manager'::text])
    OR (app_private.current_user_is_admin() AND app_private.has_current_module_action('atas','ajustar_saldo',NULL))
  ) THEN RAISE EXCEPTION 'Usuário sem permissão para ajustar saldo' USING ERRCODE='42501'; END IF;
  IF p_item_ata_id IS NULL OR p_saldo_novo IS NULL OR p_saldo_novo<0 THEN
    RAISE EXCEPTION 'Item e saldo não negativo são obrigatórios' USING ERRCODE='22023';
  END IF;
  IF length(trim(coalesce(p_justificativa,'')))<10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória com pelo menos 10 caracteres' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_item FROM public.itens_ata
   WHERE id=p_item_ata_id AND municipio_id=v_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item de ata não encontrado no município da sessão' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_diag FROM public.vw_matrixia_atas_saude_itens
   WHERE item_ata_id=p_item_ata_id AND municipio_id=v_tenant;
  IF v_item.saldo_abertura_quantidade IS NOT NULL THEN
    v_minimo:=0;
    v_teto:=greatest(0,v_item.saldo_abertura_quantidade
      -coalesce(v_diag.consumido_qtd_operacional,0)-coalesce(v_diag.reservado_qtd,0));
  ELSE
    -- Itens legados continuam recebendo saldo armazenado; apenas impedimos que
    -- ele fique abaixo das reservas ainda ativas ou acima do contratado.
    v_minimo:=coalesce(v_diag.reservado_qtd,0);
    v_teto:=coalesce(v_item.quantidade_contratada,0);
  END IF;
  IF p_saldo_novo>v_teto THEN
    RAISE EXCEPTION 'Saldo novo não pode superar o limite aplicável ao item (máximo %)',v_teto USING ERRCODE='22023';
  END IF;
  IF p_saldo_novo<v_minimo THEN
    RAISE EXCEPTION 'Saldo novo não pode ficar abaixo do piso aplicável ao item (mínimo %)',v_minimo USING ERRCODE='22023';
  END IF;
  IF v_item.saldo_abertura_quantidade IS NOT NULL THEN
    v_delta_abertura:=p_saldo_novo-coalesce(v_diag.saldo_derivado_qtd,0);
    v_saldo_armazenado_novo:=p_saldo_novo+coalesce(v_diag.reservado_qtd,0);
  ELSE
    v_saldo_armazenado_novo:=p_saldo_novo;
  END IF;
  INSERT INTO public.ajustes_saldo_itens(
    municipio_id,item_ata_id,operador_id,saldo_anterior,saldo_novo,divergencia_antes,justificativa,metadados
  ) VALUES (
    v_tenant,p_item_ata_id,v_user,v_item.saldo_quantidade,p_saldo_novo,v_diag.divergencia_qtd,
    left(trim(p_justificativa),1000),jsonb_build_object('origem','gestao-atas',
      'formula_referencia',coalesce(v_diag.formula_aplicada,'indisponível'),
      'saldo_abertura_quantidade',v_item.saldo_abertura_quantidade,
      'data_saldo_abertura',v_item.data_saldo_abertura,
      'quantidade_executada_legada',v_item.quantidade_executada_legada,
      'saldo_abertura_delta',v_delta_abertura)
  ) RETURNING id INTO v_ajuste_id;
  UPDATE public.itens_ata SET saldo_quantidade=v_saldo_armazenado_novo,
    saldo_valor=coalesce(valor_unitario,0)*v_saldo_armazenado_novo,
    situacao=CASE WHEN v_saldo_armazenado_novo<=0 THEN 'ESGOTADO' ELSE 'DISPONIVEL' END,
    updated_at=clock_timestamp()
  WHERE id=p_item_ata_id AND municipio_id=v_tenant;
  SELECT * INTO v_diag_depois FROM public.vw_matrixia_atas_saude_itens
   WHERE item_ata_id=p_item_ata_id AND municipio_id=v_tenant;
  INSERT INTO public.atas_historico(
    municipio_id,ata_id,usuario_id,campo_alterado,valor_antigo,valor_novo,created_at
  ) VALUES (
    v_tenant,v_item.ata_id,v_user,'AJUSTE_SALDO',
    jsonb_build_object('item_ata_id',p_item_ata_id,'saldo_quantidade',v_item.saldo_quantidade,'saldo_valor',v_item.saldo_valor)::text,
    jsonb_build_object('item_ata_id',p_item_ata_id,'saldo_disponivel_novo',p_saldo_novo,
      'saldo_armazenado_novo',v_saldo_armazenado_novo,
      'saldo_valor',coalesce(v_item.valor_unitario,0)*v_saldo_armazenado_novo,'ajuste_id',v_ajuste_id,
      'justificativa',left(trim(p_justificativa),1000))::text,clock_timestamp()
  );
  RETURN jsonb_build_object('ok',true,'ajuste_id',v_ajuste_id,'item_ata_id',p_item_ata_id,
    'saldo_anterior',v_item.saldo_quantidade,'saldo_novo',p_saldo_novo,
    'saldo_canonico_depois',v_diag_depois.saldo_derivado_qtd,
    'divergencia_depois',v_diag_depois.divergencia_qtd,
    'reconciliacao_status_depois',v_diag_depois.reconciliacao_status,
    'limite_inferior',v_minimo,'divergencia_antes',v_diag.divergencia_qtd);
END
$function$;
REVOKE ALL ON FUNCTION public.gestao_atas_ajustar_saldo(integer,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestao_atas_ajustar_saldo(integer,numeric,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gestao_atas_consulta_saldos(
  p_ata_id integer DEFAULT NULL,p_item_ata_id integer DEFAULT NULL,
  p_orgao_id integer DEFAULT NULL,p_periodo_inicio date DEFAULT NULL,
  p_periodo_fim date DEFAULT NULL,p_limite integer DEFAULT 2000
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,app_private
AS $function$
DECLARE
  v_tenant uuid:=app_private.current_municipio_id();
  v_limit integer:=greatest(1,least(coalesce(p_limite,2000),5000));
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL OR NOT app_private.has_municipio_access(v_tenant) THEN
    RAISE EXCEPTION 'Usuário não autorizado a consultar saldos' USING ERRCODE='42501';
  END IF;
  IF p_periodo_inicio IS NOT NULL AND p_periodo_fim IS NOT NULL AND p_periodo_inicio>p_periodo_fim THEN
    RAISE EXCEPTION 'Período inválido: a data inicial deve preceder a final' USING ERRCODE='22023';
  END IF;
  WITH filtered AS (
    SELECT v.*,
      coalesce(scope.consumido_qtd,v.consumido_qtd_operacional)::numeric AS consumido_qtd_consulta,
      coalesce(scope.reservado_qtd,v.reservado_qtd)::numeric AS reservado_qtd_consulta,
      coalesce(periodo.consumo_periodo_qtd,0)::numeric AS consumo_periodo_qtd,
      coalesce(periodo.consumo_periodo_valor,0)::numeric AS consumo_periodo_valor,
      coalesce(periodo.consumos_periodo,0)::bigint AS consumos_periodo
    FROM public.vw_matrixia_atas_saude_itens v
    LEFT JOIN LATERAL (
      SELECT
        (SELECT coalesce(sum(c.quantidade),0) FROM public.consumos c
          WHERE c.municipio_id=v.municipio_id AND c.item_ata_id=v.item_ata_id
            AND c.orgao_solicitante_id=p_orgao_id
            AND (v.saldo_abertura_quantidade IS NULL OR c.data_consumo>v.data_saldo_abertura)) AS consumido_qtd,
        (SELECT coalesce(sum(CASE WHEN v.saldo_abertura_quantidade IS NOT NULL
            THEN greatest(0,r.quantidade-coalesce((SELECT sum(c.quantidade) FROM public.consumos c
              WHERE c.municipio_id=r.municipio_id AND c.item_pedido_id=r.item_pedido_id
                AND c.data_consumo>v.data_saldo_abertura),0))
            ELSE r.quantidade END),0) FROM public.pedidos_reservas r
          JOIN public.pedidos p ON p.id=r.pedido_id AND p.municipio_id=r.municipio_id
          WHERE r.municipio_id=v.municipio_id AND r.item_ata_id=v.item_ata_id
            AND p.orgao_solicitante_id=p_orgao_id AND upper(coalesce(r.status,'')) IN ('ATIVA','RESERVADA')) AS reservado_qtd
    ) scope ON p_orgao_id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT sum(c.quantidade) AS consumo_periodo_qtd,sum(c.valor_total) AS consumo_periodo_valor,count(*) AS consumos_periodo
      FROM public.consumos c
      WHERE c.municipio_id=v_tenant AND c.item_ata_id=v.item_ata_id
        AND (p_periodo_inicio IS NULL OR c.data_consumo>=p_periodo_inicio)
        AND (p_periodo_fim IS NULL OR c.data_consumo<=p_periodo_fim)
        AND (p_orgao_id IS NULL OR c.orgao_solicitante_id=p_orgao_id)
    ) periodo ON true
    WHERE v.municipio_id=v_tenant
      AND (p_ata_id IS NULL OR v.ata_id=p_ata_id)
      AND (p_item_ata_id IS NULL OR v.item_ata_id=p_item_ata_id)
      AND (p_orgao_id IS NULL OR EXISTS (
        SELECT 1 FROM public.atas a WHERE a.id=v.ata_id AND a.municipio_id=v_tenant
          AND (a.orgao_responsavel_id=p_orgao_id OR EXISTS (
            SELECT 1 FROM public.atas_orgaos_consumidores link
             WHERE link.ata_id=a.id AND link.orgao_id=p_orgao_id AND link.ativo
          ))
      ))
    ORDER BY v.ata_id,v.item_ata_id LIMIT v_limit
  )
  SELECT jsonb_build_object(
    'status',CASE WHEN EXISTS(SELECT 1 FROM filtered WHERE reconciliacao_status='INCONSISTENTE') THEN 'INCONSISTENTE'
      WHEN EXISTS(SELECT 1 FROM filtered WHERE reconciliacao_status='PENDENTE_VALIDACAO') THEN 'PENDENTE_VALIDACAO'
      ELSE 'CANDIDATO_RECONCILIADO' END,
    'itens',coalesce((SELECT jsonb_agg(to_jsonb(row) ORDER BY row.ata_id,row.item_ata_id) FROM filtered row),'[]'::jsonb),
    'resumo',jsonb_build_object('itens_total',(SELECT count(*) FROM filtered),
      'itens_pendentes',(SELECT count(*) FROM filtered WHERE reconciliacao_status<>'CANDIDATO_RECONCILIADO'),
      'itens_divergentes',(SELECT count(*) FROM filtered WHERE abs(divergencia_qtd)>0.0001 OR abs(divergencia_valor)>0.01),
      'reservas_ativas',(SELECT coalesce(sum(reservas_ativas),0) FROM filtered),
      'consumido_qtd',(SELECT coalesce(sum(consumido_qtd_consulta),0) FROM filtered),
      'consumo_periodo_qtd',(SELECT coalesce(sum(consumo_periodo_qtd),0) FROM filtered),
      'consumo_periodo_valor',(SELECT coalesce(sum(consumo_periodo_valor),0) FROM filtered)),
    'filtros',jsonb_build_object('ata_id',p_ata_id,'item_ata_id',p_item_ata_id,'orgao_id',p_orgao_id,
      'periodo_inicio',p_periodo_inicio,'periodo_fim',p_periodo_fim),
    'limite_aplicado',v_limit,
    'formula','saldo_abertura - reservado_ativo - consumos_posteriores_a_data_abertura; sem abertura: contratado - reservado_ativo - consumido'
  ) INTO v_result;
  RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.gestao_atas_consulta_saldos(integer,integer,integer,date,date,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.gestao_atas_consulta_saldos(integer,integer,integer,date,date,integer) TO authenticated;
