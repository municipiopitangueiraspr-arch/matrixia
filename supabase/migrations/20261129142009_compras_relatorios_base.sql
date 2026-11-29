-- Central de Fluxos de Compras e Execução — Relatórios (item 11 do TODO.md)
-- 29/11/2026
--
-- Objetivo: todo cálculo de relatório passa a existir no backend (contrato técnico §7: não
-- duplicar fórmulas em Overview, Balances, Orders, relatórios e exportações). O navegador só
-- renderiza colunas/linhas/resumo e exporta CSV/PDF exatamente do que o backend devolveu.
--
-- Decisões de segurança:
--   * compras_relatorio e as funções app_private.rel_* são SECURITY INVOKER: o RLS de atas,
--     pedidos, eventos, ocorrências, consumos e histórico continua valendo para o usuário.
--   * Fonte canônica de saldo: public.vw_matrixia_atas_saude_itens (contratado - reservado
--     ativo - consumido). A view é SECURITY DEFINER e só filtra por município, por isso toda
--     leitura passa por app_private.rel_itens_escopo, que exige que a ata seja visível pelo RLS.
--   * Execução somente para authenticated; anon e PUBLIC revogados.
--   * Nenhuma mutação em dados de negócio: a única escrita é a tabela de favoritos do próprio
--     usuário (public.relatorios_favoritos, RLS já existente).

-- ----------------------------------------------------------------------------------------
-- 1. Helpers
-- ----------------------------------------------------------------------------------------
create or replace function app_private.rel_hoje()
returns date
language sql
stable
set search_path = pg_catalog
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function app_private.rel_col(p_chave text, p_rotulo text, p_tipo text)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$ select jsonb_build_object('chave', p_chave, 'rotulo', p_rotulo, 'tipo', p_tipo) $$;

create or replace function app_private.rel_kpi(p_chave text, p_rotulo text, p_valor anyelement, p_tipo text)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$ select jsonb_build_object('chave', p_chave, 'rotulo', p_rotulo, 'valor', to_jsonb(p_valor), 'tipo', p_tipo) $$;

create or replace function app_private.rel_montar(
  p_colunas jsonb, p_linhas jsonb, p_resumo jsonb, p_limite integer, p_observacao text, p_filtros text[]
)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'colunas', coalesce(p_colunas, '[]'::jsonb),
    'linhas', case when jsonb_array_length(coalesce(p_linhas, '[]'::jsonb)) > p_limite
                   then coalesce(p_linhas, '[]'::jsonb) - p_limite
                   else coalesce(p_linhas, '[]'::jsonb) end,
    'truncado', jsonb_array_length(coalesce(p_linhas, '[]'::jsonb)) > p_limite,
    'resumo', coalesce(p_resumo, '[]'::jsonb),
    'observacao_calculo', p_observacao,
    'filtros_suportados', to_jsonb(p_filtros)
  )
$$;

-- Atas visíveis ao usuário (RLS de public.atas) dentro do município e dos filtros.
create or replace function app_private.rel_atas_escopo(p_municipio uuid, p_ata_id integer, p_orgao_id integer)
returns table (
  id integer, numero_ata text, objeto text, fornecedor_id integer, situacao text,
  data_inicio_vigencia date, data_fim_vigencia date, valor_global numeric, orgao_responsavel_id integer
)
language sql
stable
security invoker
set search_path = pg_catalog, public, app_private
as $$
  select a.id, a.numero_ata::text, a.objeto::text, a.fornecedor_id, a.situacao::text,
         a.data_inicio_vigencia::date, a.data_fim_vigencia::date, a.valor_global::numeric, a.orgao_responsavel_id
    from public.atas a
   where a.municipio_id = p_municipio
     and (p_ata_id is null or a.id = p_ata_id)
     and (p_orgao_id is null
          or a.orgao_responsavel_id = p_orgao_id
          or exists (select 1 from public.atas_orgaos_consumidores l
                      where l.ata_id = a.id and l.orgao_id = p_orgao_id and l.ativo))
$$;

-- Itens com saldo canônico, restritos às atas visíveis ao usuário.
create or replace function app_private.rel_itens_escopo(p_municipio uuid, p_ata_id integer, p_orgao_id integer)
returns table (
  item_ata_id integer, ata_id integer, numero_ata text, situacao_ata text, data_fim_vigencia date,
  item_numero text, descricao text, unidade_medida text,
  contratado_qtd numeric, valor_unitario numeric, contratado_valor numeric,
  saldo_armazenado_qtd numeric, saldo_armazenado_valor numeric, situacao_item text,
  reservado_qtd numeric, reservas_ativas bigint, consumido_qtd numeric, consumido_valor numeric,
  saldo_derivado_qtd numeric, saldo_derivado_valor numeric,
  divergencia_qtd numeric, divergencia_valor numeric, reconciliacao_status text
)
language sql
stable
security invoker
set search_path = pg_catalog, public, app_private
as $$
  select v.item_ata_id::integer, v.ata_id::integer, v.numero_ata::text, v.situacao_ata::text, v.data_fim_vigencia::date,
         v.item_numero::text, v.descricao::text, v.unidade_medida::text,
         v.contratado_qtd, v.valor_unitario, v.contratado_valor,
         v.saldo_armazenado_qtd, v.saldo_armazenado_valor, v.situacao_item::text,
         v.reservado_qtd, v.reservas_ativas, v.consumido_qtd, v.consumido_valor,
         v.saldo_derivado_qtd, v.saldo_derivado_valor,
         v.divergencia_qtd, v.divergencia_valor, v.reconciliacao_status::text
    from public.vw_matrixia_atas_saude_itens v
   where v.municipio_id = p_municipio
     and exists (select 1 from app_private.rel_atas_escopo(p_municipio, p_ata_id, p_orgao_id) a where a.id = v.ata_id)
$$;

-- ----------------------------------------------------------------------------------------
-- 2. Catálogo (fonte única do índice de relatórios; usado também para validar favoritos)
-- ----------------------------------------------------------------------------------------
create or replace function app_private.relatorios_catalogo()
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select jsonb_build_array(
    jsonb_build_object('id','EXECUCAO','titulo','Execução por ata','grupo','Execução e saldos','descricao','Contratado, reservado, recebido, consumido, disponível e percentual de execução por ata.','filtros',jsonb_build_array('ata','orgao')),
    jsonb_build_object('id','SALDOS','titulo','Saldos críticos','grupo','Execução e saldos','descricao','Itens de atas vigentes com saldo disponível igual ou inferior a 20% do contratado.','filtros',jsonb_build_array('ata','orgao')),
    jsonb_build_object('id','CONSUMO','titulo','Consumo por item','grupo','Execução e saldos','descricao','Consumo registrado por item no período, com quantidade, valor e último lançamento.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','PROJECAO','titulo','Projeção de esgotamento','grupo','Execução e saldos','descricao','Estimativa linear de esgotamento do saldo de cada item a partir do consumo médio da janela analisada.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','VENCIMENTOS','titulo','Vencimentos de atas','grupo','Vigência e riscos','descricao','Atas vencidas ou com vigência terminando em até 180 dias, com saldo remanescente.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','RISCOS','titulo','Riscos consolidados','grupo','Vigência e riscos','descricao','Nível de risco por ata combinando vigência, saldo crítico, divergências e ocorrências abertas.','filtros',jsonb_build_array('ata','orgao')),
    jsonb_build_object('id','FORNECEDORES','titulo','Fornecedores','grupo','Vigência e riscos','descricao','Valor contratado, comprometido e consumido por fornecedor, com pedidos e ocorrências abertas.','filtros',jsonb_build_array('ata','orgao')),
    jsonb_build_object('id','PEDIDOS','titulo','Pedidos','grupo','Pedidos e aprovações','descricao','Solicitações por estado, órgão, unidade, prioridade e valor.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','APROVACOES','titulo','Aprovações','grupo','Pedidos e aprovações','descricao','Tempo de fila, decisões, devoluções e rejeições a partir dos eventos imutáveis do pedido.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','DIVERGENCIAS','titulo','Divergências e ocorrências','grupo','Pedidos e aprovações','descricao','Divergências de saldo (armazenado x derivado) e ocorrências de recebimento.','filtros',jsonb_build_array('periodo','ata','orgao')),
    jsonb_build_object('id','ADITIVOS','titulo','Aditivos','grupo','Contratos','descricao','Termos aditivos registrados, aplicados e cancelados.','filtros',jsonb_build_array('periodo','ata')),
    jsonb_build_object('id','HISTORICO','titulo','Histórico de atas','grupo','Auditoria','descricao','Alterações registradas no histórico das atas (campo, valor anterior e novo, responsável).','filtros',jsonb_build_array('periodo','ata')),
    jsonb_build_object('id','AUDITORIA','titulo','Trilha de auditoria','grupo','Auditoria','descricao','Eventos de pedidos, histórico de atas e ajustes de saldo em uma única linha do tempo.','filtros',jsonb_build_array('periodo','ata'))
  )
$$;

-- ----------------------------------------------------------------------------------------
-- 3. Builders (um por relatório; todos SECURITY INVOKER)
-- ----------------------------------------------------------------------------------------
create or replace function app_private.rel_execucao(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with ata_valores as (
    select i.ata_id, i.numero_ata, i.situacao_ata, i.data_fim_vigencia, count(*) as itens,
           sum(i.contratado_valor) as contratado_valor,
           sum(i.reservado_qtd * i.valor_unitario) as reservado_valor,
           sum(i.consumido_valor) as consumido_valor,
           sum(i.saldo_derivado_valor) as disponivel_valor
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     group by i.ata_id, i.numero_ata, i.situacao_ata, i.data_fim_vigencia
  ), recebido as (
    select p.ata_id, sum(ei.quantidade * ip.valor_unitario) as recebido_valor
      from public.pedidos_entregas_itens ei
      join public.itens_pedido ip on ip.id = ei.item_pedido_id
      join public.pedidos p on p.id = ei.pedido_id and p.municipio_id = p_municipio
     group by p.ata_id
  ), base as (
    select v.numero_ata as ata, f.razao_social::text as fornecedor, v.data_fim_vigencia as vigencia_fim,
           v.situacao_ata as situacao, v.itens, v.contratado_valor, v.reservado_valor,
           coalesce(r.recebido_valor, 0) as recebido_valor, v.consumido_valor, v.disponivel_valor,
           case when v.contratado_valor > 0 then round((v.reservado_valor + v.consumido_valor) / v.contratado_valor * 100, 2) else 0 end as comprometido_percentual,
           case when v.contratado_valor > 0 then round(v.consumido_valor / v.contratado_valor * 100, 2) else 0 end as execucao_percentual
      from ata_valores v
      join public.atas a on a.id = v.ata_id
      left join public.fornecedores f on f.id = a.fornecedor_id
      left join recebido r on r.ata_id = v.ata_id
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by comprometido_percentual desc, ata limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('atas', 'Atas', (select count(*) from base), 'numero'),
           app_private.rel_kpi('contratado_valor', 'Contratado', (select coalesce(sum(contratado_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('reservado_valor', 'Reservado', (select coalesce(sum(reservado_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('consumido_valor', 'Consumido', (select coalesce(sum(consumido_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('disponivel_valor', 'Disponível', (select coalesce(sum(disponivel_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('execucao_percentual', 'Execução (consumido)', (select case when sum(contratado_valor) > 0 then round(sum(consumido_valor) / sum(contratado_valor) * 100, 2) else 0 end from base), 'percentual'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('fornecedor', 'Fornecedor', 'texto'),
      app_private.rel_col('vigencia_fim', 'Fim da vigência', 'data'), app_private.rel_col('situacao', 'Situação', 'texto'),
      app_private.rel_col('itens', 'Itens', 'numero'), app_private.rel_col('contratado_valor', 'Contratado', 'moeda'),
      app_private.rel_col('reservado_valor', 'Reservado', 'moeda'), app_private.rel_col('recebido_valor', 'Recebido (informativo)', 'moeda'),
      app_private.rel_col('consumido_valor', 'Consumido', 'moeda'), app_private.rel_col('disponivel_valor', 'Disponível', 'moeda'),
      app_private.rel_col('comprometido_percentual', 'Comprometido %', 'percentual'), app_private.rel_col('execucao_percentual', 'Execução %', 'percentual')),
    v_linhas, v_resumo, p_limite,
    'Posição atual (o período não se aplica). Disponível = contratado - reservado ativo - consumido, a mesma fórmula da view vw_matrixia_atas_saude_itens. Comprometido % = (reservado + consumido) / contratado. Execução % = consumido / contratado. Recebido é informativo (entregas registradas x valor unitário do pedido) e não entra na fórmula de saldo.',
    array['ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_saldos(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with base as (
    select i.numero_ata as ata, i.item_numero as item, i.descricao, i.unidade_medida as unidade,
           i.contratado_qtd, i.reservado_qtd, i.consumido_qtd, i.saldo_derivado_qtd,
           i.saldo_derivado_valor, round(i.saldo_derivado_valor / nullif(i.contratado_valor, 0) * 100, 2) as saldo_percentual,
           i.situacao_item as situacao, i.reconciliacao_status as reconciliacao, i.divergencia_qtd
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     where i.situacao_ata in ('ATIVA', 'PROXIMA')
       and i.contratado_valor > 0
       and i.saldo_derivado_valor <= 0.20 * i.contratado_valor
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by saldo_percentual asc, ata, item limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('itens_criticos', 'Itens críticos', (select count(*) from base), 'numero'),
           app_private.rel_kpi('itens_sem_saldo', 'Sem saldo', (select count(*) from base where saldo_derivado_qtd <= 0), 'numero'),
           app_private.rel_kpi('atas_afetadas', 'Atas afetadas', (select count(distinct ata) from base), 'numero'),
           app_private.rel_kpi('saldo_valor', 'Saldo remanescente', (select coalesce(sum(greatest(saldo_derivado_valor, 0)), 0) from base), 'moeda'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('item', 'Item', 'texto'),
      app_private.rel_col('descricao', 'Descrição', 'texto'), app_private.rel_col('unidade', 'Un.', 'texto'),
      app_private.rel_col('contratado_qtd', 'Contratado', 'numero'), app_private.rel_col('reservado_qtd', 'Reservado', 'numero'),
      app_private.rel_col('consumido_qtd', 'Consumido', 'numero'), app_private.rel_col('saldo_derivado_qtd', 'Saldo (qtd)', 'numero'),
      app_private.rel_col('saldo_derivado_valor', 'Saldo (R$)', 'moeda'), app_private.rel_col('saldo_percentual', 'Saldo %', 'percentual'),
      app_private.rel_col('situacao', 'Situação do item', 'texto'), app_private.rel_col('reconciliacao', 'Conciliação', 'texto'),
      app_private.rel_col('divergencia_qtd', 'Divergência (qtd)', 'numero')),
    v_linhas, v_resumo, p_limite,
    'Posição atual das atas ATIVA e PROXIMA (o período não se aplica). Crítico = saldo derivado (contratado - reservado ativo - consumido) menor ou igual a 20% do valor contratado do item.',
    array['ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_consumo(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with base as (
    select a.numero_ata::text as ata, ia.item_numero::text as item, ia.descricao::text as descricao,
           ia.unidade_medida::text as unidade, sum(c.quantidade) as quantidade, sum(c.valor_total) as valor,
           count(*) as lancamentos, max(c.data_consumo) as ultimo_consumo
      from public.consumos c
      join public.itens_ata ia on ia.id = c.item_ata_id
      join public.atas a on a.id = c.ata_id
     where c.municipio_id = p_municipio
       and (p_inicio is null or c.data_consumo >= p_inicio)
       and (p_fim is null or c.data_consumo <= p_fim)
       and (p_ata_id is null or c.ata_id = p_ata_id)
       and (p_orgao_id is null or c.orgao_solicitante_id = p_orgao_id)
     group by a.numero_ata, ia.item_numero, ia.descricao, ia.unidade_medida, c.ata_id, c.item_ata_id
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by valor desc, ata, item limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('itens', 'Itens com consumo', (select count(*) from base), 'numero'),
           app_private.rel_kpi('lancamentos', 'Lançamentos', (select coalesce(sum(lancamentos), 0) from base), 'numero'),
           app_private.rel_kpi('valor', 'Valor consumido', (select coalesce(sum(valor), 0) from base), 'moeda'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('item', 'Item', 'texto'),
      app_private.rel_col('descricao', 'Descrição', 'texto'), app_private.rel_col('unidade', 'Un.', 'texto'),
      app_private.rel_col('quantidade', 'Quantidade', 'numero'), app_private.rel_col('valor', 'Valor consumido', 'moeda'),
      app_private.rel_col('lancamentos', 'Lançamentos', 'numero'), app_private.rel_col('ultimo_consumo', 'Último consumo', 'data')),
    v_linhas, v_resumo, p_limite,
    'Soma dos lançamentos da tabela consumos dentro do período (data do consumo), no escopo autorizado ao usuário. Consumo só nasce na conciliação após o recebimento.',
    array['periodo', 'ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_projecao(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_hoje date := app_private.rel_hoje();
  v_fim date := coalesce(p_fim, case when p_inicio is not null then app_private.rel_hoje() end, app_private.rel_hoje());
  v_ini date := coalesce(p_inicio, coalesce(p_fim, app_private.rel_hoje()) - 180);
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
    format('Estimativa linear, não é previsão de demanda: consumo médio diário = consumo da janela (%s a %s, %s dias) / dias; dias para esgotar = saldo derivado / consumo médio diário. Sem período informado a janela é de 180 dias até hoje. Apenas atas ATIVA/PROXIMA com consumo na janela; esgotamento acima de 100 anos não é datado.', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fim, 'DD/MM/YYYY'), v_dias),
    array['periodo', 'ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_vencimentos(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_hoje date := app_private.rel_hoje(); v_linhas jsonb; v_resumo jsonb;
begin
  with itens as (
    select i.ata_id, count(*) as itens, count(*) filter (where i.saldo_derivado_qtd <= 0) as itens_sem_saldo,
           sum(i.saldo_derivado_valor) as saldo_valor
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     group by i.ata_id
  ), base as (
    select a.numero_ata as ata, f.razao_social::text as fornecedor, a.objeto, a.data_fim_vigencia as vigencia_fim,
           (a.data_fim_vigencia - v_hoje) as dias_restantes,
           case when a.data_fim_vigencia < v_hoje then 'VENCIDA'
                when a.data_fim_vigencia - v_hoje <= 30 then 'ATE_30_DIAS'
                when a.data_fim_vigencia - v_hoje <= 90 then 'ATE_90_DIAS'
                else 'ACIMA_90_DIAS' end as faixa,
           a.situacao, a.valor_global, coalesce(i.saldo_valor, 0) as saldo_valor,
           coalesce(i.itens, 0) as itens, coalesce(i.itens_sem_saldo, 0) as itens_sem_saldo
      from app_private.rel_atas_escopo(p_municipio, p_ata_id, p_orgao_id) a
      left join public.fornecedores f on f.id = a.fornecedor_id
      left join itens i on i.ata_id = a.id
     where a.situacao not in ('CANCELADA', 'ENCERRADA', 'RASCUNHO')
       and a.data_fim_vigencia is not null
       and case when p_inicio is not null or p_fim is not null
                then (p_inicio is null or a.data_fim_vigencia >= p_inicio) and (p_fim is null or a.data_fim_vigencia <= p_fim)
                else a.data_fim_vigencia - v_hoje <= 180 end
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by vigencia_fim asc, ata limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('atas', 'Atas no relatório', (select count(*) from base), 'numero'),
           app_private.rel_kpi('vencidas', 'Vencidas', (select count(*) from base where faixa = 'VENCIDA'), 'numero'),
           app_private.rel_kpi('ate_30', 'Vencem em até 30 dias', (select count(*) from base where faixa = 'ATE_30_DIAS'), 'numero'),
           app_private.rel_kpi('ate_90', 'Vencem em 31 a 90 dias', (select count(*) from base where faixa = 'ATE_90_DIAS'), 'numero'),
           app_private.rel_kpi('saldo_valor', 'Saldo remanescente', (select coalesce(sum(greatest(saldo_valor, 0)), 0) from base), 'moeda'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('fornecedor', 'Fornecedor', 'texto'),
      app_private.rel_col('objeto', 'Objeto', 'texto'), app_private.rel_col('vigencia_fim', 'Fim da vigência', 'data'),
      app_private.rel_col('dias_restantes', 'Dias restantes', 'numero'), app_private.rel_col('faixa', 'Faixa', 'texto'),
      app_private.rel_col('situacao', 'Situação', 'texto'), app_private.rel_col('valor_global', 'Valor global', 'moeda'),
      app_private.rel_col('saldo_valor', 'Saldo remanescente', 'moeda'), app_private.rel_col('itens', 'Itens', 'numero'),
      app_private.rel_col('itens_sem_saldo', 'Itens sem saldo', 'numero')),
    v_linhas, v_resumo, p_limite,
    'Sem período: atas com fim de vigência em até 180 dias (inclui as já vencidas). Com período: atas cujo fim de vigência está no intervalo. Saldo remanescente = soma do saldo derivado dos itens (contratado - reservado ativo - consumido). Atas canceladas, encerradas e rascunhos não entram.',
    array['periodo', 'ata', 'orgao']);
end;
$$;
