-- Relatório PROJECAO: janela padrão de exatamente 180 dias (hoje - 179 até hoje, inclusive), coerente com a observação de cálculo.

create or replace function app_private.rel_projecao(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_hoje date := app_private.rel_hoje();
  v_fim date := coalesce(p_fim, app_private.rel_hoje());
  v_ini date := coalesce(p_inicio, coalesce(p_fim, app_private.rel_hoje()) - 179);
  v_dias integer;
  v_linhas jsonb; v_resumo jsonb;
begin
  v_dias := greatest(1, (v_fim - v_ini) + 1);

  with consumo as (
    select c.item_ata_id, sum(c.quantidade) as qtd
      from public.consumos c
     where c.municipio_id = p_municipio and c.data_consumo between v_ini and v_fim
     group by c.item_ata_id
  ), itens as (
    select i.*, coalesce(c.qtd, 0) as consumo_janela_qtd
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
      left join consumo c on c.item_ata_id = i.item_ata_id
     where i.situacao_ata in ('ATIVA', 'PROXIMA')
  ), calc as (
    select i.numero_ata as ata, i.item_numero as item, i.descricao, i.unidade_medida as unidade,
           i.saldo_derivado_qtd, i.consumo_janela_qtd,
           round(i.consumo_janela_qtd / v_dias * 30, 4) as consumo_medio_mensal,
           case when i.saldo_derivado_qtd <= 0 then 0
                when (i.saldo_derivado_qtd / (i.consumo_janela_qtd / v_dias)) > 36500 then null
                else floor(i.saldo_derivado_qtd / (i.consumo_janela_qtd / v_dias))::integer end as dias_para_esgotar,
           i.data_fim_vigencia, (i.data_fim_vigencia - v_hoje) as dias_ate_fim
      from itens i
     where i.consumo_janela_qtd > 0
  ), base as (
    select c.ata, c.item, c.descricao, c.unidade, c.saldo_derivado_qtd, c.consumo_janela_qtd, c.consumo_medio_mensal,
           c.dias_para_esgotar,
           case when c.dias_para_esgotar is null then null else v_hoje + c.dias_para_esgotar end as data_esgotamento_prevista,
           c.data_fim_vigencia, c.dias_ate_fim,
           case when c.saldo_derivado_qtd <= 0 then 'ESGOTADO'
                when c.dias_para_esgotar is not null and c.dias_para_esgotar < c.dias_ate_fim then 'ESGOTA_ANTES_DO_FIM'
                else 'SUFICIENTE' end as situacao_projecao
      from calc c
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by (situacao_projecao = 'SUFICIENTE'), dias_para_esgotar nulls last, ata, item limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('janela_dias', 'Janela analisada (dias)', v_dias, 'numero'),
           app_private.rel_kpi('itens_analisados', 'Itens com consumo na janela', (select count(*) from base), 'numero'),
           app_private.rel_kpi('esgotam_antes_do_fim', 'Esgotam antes do fim da vigência', (select count(*) from base where situacao_projecao = 'ESGOTA_ANTES_DO_FIM'), 'numero'),
           app_private.rel_kpi('esgotados', 'Já esgotados', (select count(*) from base where situacao_projecao = 'ESGOTADO'), 'numero'),
           app_private.rel_kpi('sem_consumo', 'Itens vigentes sem consumo na janela', (select count(*) from itens where consumo_janela_qtd = 0), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('item', 'Item', 'texto'),
      app_private.rel_col('descricao', 'Descrição', 'texto'), app_private.rel_col('unidade', 'Un.', 'texto'),
      app_private.rel_col('saldo_derivado_qtd', 'Saldo (qtd)', 'numero'), app_private.rel_col('consumo_janela_qtd', 'Consumo na janela', 'numero'),
      app_private.rel_col('consumo_medio_mensal', 'Consumo médio mensal', 'numero'), app_private.rel_col('dias_para_esgotar', 'Dias para esgotar', 'numero'),
      app_private.rel_col('data_esgotamento_prevista', 'Esgotamento previsto', 'data'), app_private.rel_col('data_fim_vigencia', 'Fim da vigência', 'data'),
      app_private.rel_col('dias_ate_fim', 'Dias até o fim', 'numero'), app_private.rel_col('situacao_projecao', 'Projeção', 'texto')),
    v_linhas, v_resumo, p_limite,
    format('Estimativa linear, não é previsão de demanda: consumo médio diário = consumo da janela (%s a %s, %s dias) / dias; dias para esgotar = saldo derivado / consumo médio diário. Sem período informado a janela é de 180 dias até hoje (inclusive). Apenas atas ATIVA/PROXIMA com consumo na janela; esgotamento acima de 100 anos não é datado.', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fim, 'DD/MM/YYYY'), v_dias),
    array['periodo', 'ata', 'orgao']);
end;
$$;

revoke all on function app_private.rel_projecao(uuid, date, date, integer, integer, integer) from public, anon;
grant execute on function app_private.rel_projecao(uuid, date, date, integer, integer, integer) to authenticated;
