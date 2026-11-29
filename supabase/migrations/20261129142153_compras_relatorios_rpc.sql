-- Central de Fluxos de Compras e Execução — Relatórios, parte 2 (29/11/2026)
-- Builders RISCOS, FORNECEDORES, PEDIDOS, APROVACOES, DIVERGENCIAS, ADITIVOS (v1), HISTORICO e AUDITORIA,
-- RPCs públicas e privilégios. A parte 1 contém helpers, catálogo e os builders de execução/saldos.

create or replace function app_private.rel_riscos(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_hoje date := app_private.rel_hoje(); v_linhas jsonb; v_resumo jsonb;
begin
  with itens as (
    select i.ata_id,
           count(*) filter (where i.contratado_valor > 0 and i.saldo_derivado_valor <= 0.20 * i.contratado_valor) as itens_saldo_critico,
           count(*) filter (where i.reconciliacao_status <> 'CANDIDATO_RECONCILIADO') as itens_divergentes,
           count(*) filter (where i.reconciliacao_status = 'INCONSISTENTE') as itens_inconsistentes,
           coalesce(sum(i.reservas_ativas), 0) as reservas_ativas,
           sum(i.saldo_derivado_valor) as saldo_valor
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     group by i.ata_id
  ), ocorr as (
    select p.ata_id,
           count(*) filter (where not po.resolvida and po.status not in ('RESOLVIDA', 'CANCELADA')) as ocorrencias_abertas,
           count(*) filter (where not po.resolvida and po.status not in ('RESOLVIDA', 'CANCELADA') and po.bloqueante) as ocorrencias_bloqueantes
      from public.pedidos_ocorrencias po
      join public.pedidos p on p.id = po.pedido_id and p.municipio_id = p_municipio
     group by p.ata_id
  ), calc as (
    select a.numero_ata as ata, f.razao_social::text as fornecedor, a.data_fim_vigencia as vigencia_fim,
           (a.data_fim_vigencia - v_hoje) as dias_restantes, a.situacao,
           coalesce(i.itens_saldo_critico, 0) as itens_saldo_critico, coalesce(i.itens_divergentes, 0) as itens_divergentes,
           coalesce(i.itens_inconsistentes, 0) as itens_inconsistentes, coalesce(i.reservas_ativas, 0) as reservas_ativas,
           coalesce(o.ocorrencias_abertas, 0) as ocorrencias_abertas, coalesce(o.ocorrencias_bloqueantes, 0) as ocorrencias_bloqueantes,
           coalesce(i.saldo_valor, 0) as saldo_valor
      from app_private.rel_atas_escopo(p_municipio, p_ata_id, p_orgao_id) a
      left join public.fornecedores f on f.id = a.fornecedor_id
      left join itens i on i.ata_id = a.id
      left join ocorr o on o.ata_id = a.id
     where a.situacao not in ('CANCELADA', 'ENCERRADA', 'RASCUNHO')
  ), nivel as (
    select c.*,
           case when c.itens_inconsistentes > 0 or c.ocorrencias_bloqueantes > 0
                     or (c.dias_restantes < 0 and c.reservas_ativas > 0) then 'CRITICO'
                when c.itens_divergentes > 0 or c.ocorrencias_abertas > 0
                     or (c.dias_restantes between 0 and 30)
                     or (c.itens_saldo_critico > 0 and c.dias_restantes between 0 and 90) then 'ALTO'
                when c.dias_restantes <= 90 or c.itens_saldo_critico > 0 then 'MEDIO'
                else 'BAIXO' end as nivel_risco
      from calc c
  ), base as (
    select n.ata, n.fornecedor, n.vigencia_fim, n.dias_restantes, n.situacao, n.nivel_risco,
           n.itens_saldo_critico, n.itens_divergentes, n.ocorrencias_abertas, n.ocorrencias_bloqueantes, n.saldo_valor,
           array_to_string(array_remove(array[
             case when n.itens_inconsistentes > 0 then n.itens_inconsistentes || ' item(ns) com saldo derivado negativo' end,
             case when n.ocorrencias_bloqueantes > 0 then n.ocorrencias_bloqueantes || ' ocorrência(s) bloqueante(s) aberta(s)' end,
             case when n.dias_restantes < 0 and n.reservas_ativas > 0 then 'ata vencida com reservas ativas' end,
             case when n.dias_restantes < 0 and n.reservas_ativas = 0 then 'ata vencida com saldo remanescente' end,
             case when n.dias_restantes between 0 and 30 then 'vigência termina em até 30 dias' end,
             case when n.dias_restantes between 31 and 90 then 'vigência termina em até 90 dias' end,
             case when n.itens_divergentes > 0 and n.itens_inconsistentes = 0 then n.itens_divergentes || ' item(ns) com saldo divergente' end,
             case when n.ocorrencias_abertas > 0 and n.ocorrencias_bloqueantes = 0 then n.ocorrencias_abertas || ' ocorrência(s) aberta(s)' end,
             case when n.itens_saldo_critico > 0 then n.itens_saldo_critico || ' item(ns) com saldo crítico' end
           ], null), '; ') as motivos
      from nivel n
     where n.nivel_risco <> 'BAIXO'
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by case nivel_risco when 'CRITICO' then 1 when 'ALTO' then 2 else 3 end, dias_restantes, ata limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('atas_avaliadas', 'Atas avaliadas', (select count(*) from calc), 'numero'),
           app_private.rel_kpi('criticas', 'Risco crítico', (select count(*) from nivel where nivel_risco = 'CRITICO'), 'numero'),
           app_private.rel_kpi('altas', 'Risco alto', (select count(*) from nivel where nivel_risco = 'ALTO'), 'numero'),
           app_private.rel_kpi('medias', 'Risco médio', (select count(*) from nivel where nivel_risco = 'MEDIO'), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('fornecedor', 'Fornecedor', 'texto'),
      app_private.rel_col('vigencia_fim', 'Fim da vigência', 'data'), app_private.rel_col('dias_restantes', 'Dias restantes', 'numero'),
      app_private.rel_col('nivel_risco', 'Nível', 'texto'), app_private.rel_col('motivos', 'Motivos', 'texto'),
      app_private.rel_col('itens_saldo_critico', 'Itens críticos', 'numero'), app_private.rel_col('itens_divergentes', 'Itens divergentes', 'numero'),
      app_private.rel_col('ocorrencias_abertas', 'Ocorrências abertas', 'numero'), app_private.rel_col('ocorrencias_bloqueantes', 'Bloqueantes', 'numero'),
      app_private.rel_col('saldo_valor', 'Saldo remanescente', 'moeda')),
    v_linhas, v_resumo, p_limite,
    'Posição atual (o período não se aplica). CRITICO: item com saldo derivado negativo, ocorrência bloqueante aberta ou ata vencida com reservas ativas. ALTO: item divergente, ocorrência aberta, vigência em até 30 dias ou item crítico com vigência em até 90 dias. MEDIO: vigência em até 90 dias (inclui vencidas sem reservas) ou item com saldo crítico (<= 20% do contratado). Atas de risco baixo não são listadas.',
    array['ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_fornecedores(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with ata_valores as (
    select i.ata_id, sum(i.contratado_valor) as contratado, sum(i.reservado_qtd * i.valor_unitario) as reservado,
           sum(i.consumido_valor) as consumido, sum(i.saldo_derivado_valor) as disponivel
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     group by i.ata_id
  ), por_fornecedor as (
    select a.fornecedor_id, count(*) as atas, count(*) filter (where a.situacao in ('ATIVA', 'PROXIMA')) as atas_vigentes,
           coalesce(sum(v.contratado), 0) as contratado_valor, coalesce(sum(v.reservado), 0) as reservado_valor,
           coalesce(sum(v.consumido), 0) as consumido_valor, coalesce(sum(v.disponivel), 0) as disponivel_valor
      from app_private.rel_atas_escopo(p_municipio, p_ata_id, p_orgao_id) a
      left join ata_valores v on v.ata_id = a.id
     where a.fornecedor_id is not null
     group by a.fornecedor_id
  ), pedidos_f as (
    select p.fornecedor_id, count(*) as pedidos
      from public.pedidos p
     where p.municipio_id = p_municipio and (p_ata_id is null or p.ata_id = p_ata_id)
       and (p_orgao_id is null or p.orgao_solicitante_id = p_orgao_id)
     group by p.fornecedor_id
  ), ocorr_f as (
    select p.fornecedor_id, count(*) as ocorrencias_abertas
      from public.pedidos_ocorrencias po
      join public.pedidos p on p.id = po.pedido_id and p.municipio_id = p_municipio
     where not po.resolvida and po.status not in ('RESOLVIDA', 'CANCELADA')
       and (p_ata_id is null or p.ata_id = p_ata_id)
       and (p_orgao_id is null or p.orgao_solicitante_id = p_orgao_id)
     group by p.fornecedor_id
  ), base as (
    select f.razao_social::text as fornecedor, f.cnpj::text as cnpj, pf.atas, pf.atas_vigentes,
           pf.contratado_valor, pf.reservado_valor, pf.consumido_valor, pf.disponivel_valor,
           case when pf.contratado_valor > 0 then round(pf.consumido_valor / pf.contratado_valor * 100, 2) else 0 end as execucao_percentual,
           coalesce(pd.pedidos, 0) as pedidos, coalesce(o.ocorrencias_abertas, 0) as ocorrencias_abertas
      from por_fornecedor pf
      join public.fornecedores f on f.id = pf.fornecedor_id
      left join pedidos_f pd on pd.fornecedor_id = pf.fornecedor_id
      left join ocorr_f o on o.fornecedor_id = pf.fornecedor_id
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by contratado_valor desc, fornecedor limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('fornecedores', 'Fornecedores', (select count(*) from base), 'numero'),
           app_private.rel_kpi('contratado_valor', 'Contratado', (select coalesce(sum(contratado_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('consumido_valor', 'Consumido', (select coalesce(sum(consumido_valor), 0) from base), 'moeda'),
           app_private.rel_kpi('ocorrencias_abertas', 'Ocorrências abertas', (select coalesce(sum(ocorrencias_abertas), 0) from base), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('fornecedor', 'Fornecedor', 'texto'), app_private.rel_col('cnpj', 'CNPJ', 'texto'),
      app_private.rel_col('atas', 'Atas', 'numero'), app_private.rel_col('atas_vigentes', 'Vigentes', 'numero'),
      app_private.rel_col('contratado_valor', 'Contratado', 'moeda'), app_private.rel_col('reservado_valor', 'Reservado', 'moeda'),
      app_private.rel_col('consumido_valor', 'Consumido', 'moeda'), app_private.rel_col('disponivel_valor', 'Disponível', 'moeda'),
      app_private.rel_col('execucao_percentual', 'Execução %', 'percentual'), app_private.rel_col('pedidos', 'Pedidos', 'numero'),
      app_private.rel_col('ocorrencias_abertas', 'Ocorrências abertas', 'numero')),
    v_linhas, v_resumo, p_limite,
    'Posição atual (o período não se aplica). Valores somam os itens das atas do fornecedor com a fórmula canônica (disponível = contratado - reservado ativo - consumido). Pedidos e ocorrências respeitam o escopo autorizado ao usuário.',
    array['ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_pedidos(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_hoje date := app_private.rel_hoje(); v_linhas jsonb; v_resumo jsonb;
begin
  with base as (
    select p.id as pedido_id, p.numero_pedido::text as pedido, a.numero_ata::text as ata,
           o.sigla::text as orgao, u.sigla::text as unidade, f.razao_social::text as fornecedor,
           p.data_solicitacao,
           coalesce(nullif(upper(btrim(p.estado_fluxo)), ''), public.compras_mapear_estado_pedido(p.status, p.status_aprovacao), 'ESTADO_DESCONHECIDO') as estado,
           p.prioridade::text as prioridade, p.valor_total, p.data_prevista_entrega,
           (v_hoje - p.data_solicitacao) as idade_dias
      from public.pedidos p
      left join public.atas a on a.id = p.ata_id
      left join public.orgaos o on o.id = p.orgao_solicitante_id
      left join public.unidades_organizacionais u on u.id = p.unidade_organizacional_id
      left join public.fornecedores f on f.id = p.fornecedor_id
     where p.municipio_id = p_municipio
       and (p_inicio is null or p.data_solicitacao >= p_inicio)
       and (p_fim is null or p.data_solicitacao <= p_fim)
       and (p_ata_id is null or p.ata_id = p_ata_id)
       and (p_orgao_id is null or p.orgao_solicitante_id = p_orgao_id)
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by data_solicitacao desc nulls last, pedido_id desc limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('pedidos', 'Pedidos', (select count(*) from base), 'numero'),
           app_private.rel_kpi('valor_total', 'Valor total', (select coalesce(sum(valor_total), 0) from base), 'moeda'),
           app_private.rel_kpi('rascunhos', 'Rascunhos', (select count(*) from base where estado = 'RASCUNHO'), 'numero'),
           app_private.rel_kpi('em_andamento', 'Em andamento', (select count(*) from base where estado in ('ENVIADO_PARA_ANALISE', 'EM_ANALISE', 'DEVOLVIDO', 'APROVADO', 'EM_RECEBIMENTO', 'PARCIALMENTE_RECEBIDO', 'COM_DIVERGENCIA', 'RECEBIDO')), 'numero'),
           app_private.rel_kpi('encerrados', 'Encerrados', (select count(*) from base where estado = 'ENCERRADO'), 'numero'),
           app_private.rel_kpi('rejeitados_cancelados', 'Rejeitados ou cancelados', (select count(*) from base where estado in ('REJEITADO', 'CANCELADO')), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('pedido', 'Pedido', 'texto'), app_private.rel_col('ata', 'Ata', 'texto'),
      app_private.rel_col('orgao', 'Órgão', 'texto'), app_private.rel_col('unidade', 'Unidade', 'texto'),
      app_private.rel_col('fornecedor', 'Fornecedor', 'texto'), app_private.rel_col('data_solicitacao', 'Solicitação', 'data'),
      app_private.rel_col('estado', 'Estado', 'estado'), app_private.rel_col('prioridade', 'Prioridade', 'texto'),
      app_private.rel_col('valor_total', 'Valor', 'moeda'), app_private.rel_col('data_prevista_entrega', 'Entrega prevista', 'data'),
      app_private.rel_col('idade_dias', 'Idade (dias)', 'numero')),
    v_linhas, v_resumo, p_limite,
    'Pedidos do escopo autorizado, filtrados pela data de solicitação. Estado = estado canônico do fluxo (estado_fluxo; na falta dele, o mapeamento do status legado).',
    array['periodo', 'ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_aprovacoes(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with ciclo as (
    select e.pedido_id,
           min(e.ocorrido_em) filter (where e.evento = 'PEDIDO_ENVIADO_APROVACAO' or e.status_novo = 'ENVIADO_PARA_ANALISE') as primeiro_envio,
           max(e.ocorrido_em) filter (where e.evento = 'PEDIDO_ENVIADO_APROVACAO' or e.status_novo = 'ENVIADO_PARA_ANALISE') as ultimo_envio,
           count(*) filter (where e.status_novo = 'DEVOLVIDO') as devolucoes,
           count(*) filter (where e.status_novo = 'REJEITADO') as rejeicoes
      from public.pedidos_eventos e
     where e.municipio_id = p_municipio
     group by e.pedido_id
  ), decisao as (
    select c.*, d.ocorrido_em as decidido_em, d.status_novo as decisao, d.ator_id as decisor_id
      from ciclo c
      left join lateral (
        select x.ocorrido_em, x.status_novo, x.ator_id
          from public.pedidos_eventos x
         where x.pedido_id = c.pedido_id and x.municipio_id = p_municipio
           and x.status_novo in ('APROVADO', 'REJEITADO', 'DEVOLVIDO')
           and x.ocorrido_em >= c.ultimo_envio
         order by x.ocorrido_em asc
         limit 1) d on true
     where c.ultimo_envio is not null
  ), base as (
    select p.numero_pedido::text as pedido, a.numero_ata::text as ata, o.sigla::text as orgao, p.valor_total,
           d.ultimo_envio as enviado_em,
           case when d.decisao is null then 'NA_FILA' else d.decisao end as decisao,
           d.decidido_em as decidido_em,
           round(extract(epoch from (coalesce(d.decidido_em, now()) - d.ultimo_envio)) / 3600.0, 1) as tempo_fila_horas,
           d.devolucoes, d.rejeicoes,
           coalesce(us.nome::text, case when d.decisor_id is not null then 'Usuário #' || d.decisor_id end) as decisor
      from decisao d
      join public.pedidos p on p.id = d.pedido_id and p.municipio_id = p_municipio
      left join public.atas a on a.id = p.ata_id
      left join public.orgaos o on o.id = p.orgao_solicitante_id
      left join public.usuarios us on us.id = d.decisor_id
     where (p_inicio is null or (d.ultimo_envio at time zone 'America/Sao_Paulo')::date >= p_inicio)
       and (p_fim is null or (d.ultimo_envio at time zone 'America/Sao_Paulo')::date <= p_fim)
       and (p_ata_id is null or p.ata_id = p_ata_id)
       and (p_orgao_id is null or p.orgao_solicitante_id = p_orgao_id)
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by enviado_em desc, pedido limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('pedidos', 'Pedidos enviados à análise', (select count(*) from base), 'numero'),
           app_private.rel_kpi('na_fila', 'Na fila', (select count(*) from base where decisao = 'NA_FILA'), 'numero'),
           app_private.rel_kpi('aprovados', 'Aprovados', (select count(*) from base where decisao = 'APROVADO'), 'numero'),
           app_private.rel_kpi('devolvidos', 'Devolvidos', (select count(*) from base where decisao = 'DEVOLVIDO'), 'numero'),
           app_private.rel_kpi('rejeitados', 'Rejeitados', (select count(*) from base where decisao = 'REJEITADO'), 'numero'),
           app_private.rel_kpi('tempo_medio_horas', 'Tempo médio de decisão (h)', (select coalesce(round(avg(tempo_fila_horas) filter (where decisao <> 'NA_FILA'), 1), 0) from base), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('pedido', 'Pedido', 'texto'), app_private.rel_col('ata', 'Ata', 'texto'),
      app_private.rel_col('orgao', 'Órgão', 'texto'), app_private.rel_col('valor_total', 'Valor', 'moeda'),
      app_private.rel_col('enviado_em', 'Enviado em', 'datahora'), app_private.rel_col('decisao', 'Decisão', 'texto'),
      app_private.rel_col('decidido_em', 'Decidido em', 'datahora'), app_private.rel_col('tempo_fila_horas', 'Tempo de fila (h)', 'numero'),
      app_private.rel_col('devolucoes', 'Devoluções', 'numero'), app_private.rel_col('rejeicoes', 'Rejeições', 'numero'),
      app_private.rel_col('decisor', 'Decidido por', 'texto')),
    v_linhas, v_resumo, p_limite,
    'Calculado a partir dos eventos imutáveis do pedido (pedidos_eventos). Tempo de fila = do último envio à análise até a primeira decisão posterior (APROVADO, REJEITADO ou DEVOLVIDO); sem decisão, até agora. Período filtra a data do último envio. Alçada por valor ainda não está parametrizada no banco e não é calculada.',
    array['periodo', 'ata', 'orgao']);
end;
$$;

create or replace function app_private.rel_divergencias(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_hoje date := app_private.rel_hoje(); v_linhas jsonb; v_resumo jsonb;
begin
  with saldo as (
    select 'SALDO'::text as origem, i.numero_ata || ' · item ' || i.item_numero as referencia, i.numero_ata as ata,
           ('Saldo armazenado ' || trim_scale(round(i.saldo_armazenado_qtd, 4))::text || ' x derivado ' || trim_scale(round(i.saldo_derivado_qtd, 4))::text || ' (' || i.unidade_medida || ')') as descricao,
           case i.reconciliacao_status when 'INCONSISTENTE' then 'CRITICA' else 'NORMAL' end as severidade,
           i.reconciliacao_status as status, i.divergencia_qtd as diferenca_qtd, i.divergencia_valor as diferenca_valor,
           null::date as prazo, (i.reconciliacao_status = 'INCONSISTENTE') as bloqueante, null::date as registrada_em
      from app_private.rel_itens_escopo(p_municipio, p_ata_id, p_orgao_id) i
     where i.reconciliacao_status <> 'CANDIDATO_RECONCILIADO'
  ), ocorr as (
    select 'OCORRENCIA'::text as origem, coalesce(p.numero_pedido::text, 'Pedido #' || p.id) as referencia, a.numero_ata::text as ata,
           (po.tipo || ': ' || po.descricao) as descricao, po.severidade::text as severidade, po.status::text as status,
           null::numeric as diferenca_qtd, null::numeric as diferenca_valor, po.prazo as prazo, po.bloqueante as bloqueante,
           (po.created_at at time zone 'America/Sao_Paulo')::date as registrada_em
      from public.pedidos_ocorrencias po
      join public.pedidos p on p.id = po.pedido_id and p.municipio_id = p_municipio
      left join public.atas a on a.id = p.ata_id
     where (p_inicio is null or (po.created_at at time zone 'America/Sao_Paulo')::date >= p_inicio)
       and (p_fim is null or (po.created_at at time zone 'America/Sao_Paulo')::date <= p_fim)
       and (p_ata_id is null or p.ata_id = p_ata_id)
       and (p_orgao_id is null or p.orgao_solicitante_id = p_orgao_id)
  ), base as (
    select * from saldo union all select * from ocorr
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base
                   order by case severidade when 'CRITICA' then 1 when 'ALTA' then 2 else 3 end, bloqueante desc, origem, referencia
                   limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('divergencias_saldo', 'Divergências de saldo', (select count(*) from base where origem = 'SALDO'), 'numero'),
           app_private.rel_kpi('ocorrencias', 'Ocorrências no período', (select count(*) from base where origem = 'OCORRENCIA'), 'numero'),
           app_private.rel_kpi('ocorrencias_abertas', 'Ocorrências abertas', (select count(*) from base where origem = 'OCORRENCIA' and status not in ('RESOLVIDA', 'CANCELADA')), 'numero'),
           app_private.rel_kpi('bloqueantes', 'Bloqueantes', (select count(*) from base where bloqueante and status not in ('RESOLVIDA', 'CANCELADA')), 'numero'),
           app_private.rel_kpi('vencidas', 'Ocorrências com prazo vencido', (select count(*) from base where origem = 'OCORRENCIA' and prazo is not null and prazo < v_hoje and status not in ('RESOLVIDA', 'CANCELADA')), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('origem', 'Origem', 'texto'), app_private.rel_col('referencia', 'Referência', 'texto'),
      app_private.rel_col('ata', 'Ata', 'texto'), app_private.rel_col('descricao', 'Descrição', 'texto'),
      app_private.rel_col('severidade', 'Severidade', 'texto'), app_private.rel_col('status', 'Status', 'texto'),
      app_private.rel_col('diferenca_qtd', 'Diferença (qtd)', 'numero'), app_private.rel_col('diferenca_valor', 'Diferença (R$)', 'moeda'),
      app_private.rel_col('prazo', 'Prazo', 'data'), app_private.rel_col('bloqueante', 'Bloqueante', 'booleano'),
      app_private.rel_col('registrada_em', 'Registrada em', 'data')),
    v_linhas, v_resumo, p_limite,
    'SALDO: divergência = saldo armazenado - saldo derivado (contratado - reservado ativo - consumido); posição atual, o período não se aplica. OCORRENCIA: ocorrências de pedidos registradas no período, no escopo autorizado ao usuário.',
    array['periodo', 'ata', 'orgao']);
end;
$$;

-- Versão inicial; a migration de aditivos recria esta função com o modelo completo.
create or replace function app_private.rel_aditivos(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with base as (
    select ad.numero::text as aditivo, a.numero_ata::text as ata, ad.tipo::text as tipo, ad.status::text as status,
           ad.data_assinatura, ad.valor_aditivo, ad.applied_at::date as aplicado_em, ad.justificativa
      from public.compras_atas_aditivos ad
      left join public.atas a on a.id = ad.ata_id
     where ad.municipio_id = p_municipio
       and (p_inicio is null or ad.data_assinatura >= p_inicio)
       and (p_fim is null or ad.data_assinatura <= p_fim)
       and (p_ata_id is null or ad.ata_id = p_ata_id)
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by data_assinatura desc nulls last, aditivo limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('aditivos', 'Aditivos', (select count(*) from base), 'numero'),
           app_private.rel_kpi('aplicados', 'Aplicados', (select count(*) from base where status = 'APLICADO'), 'numero'),
           app_private.rel_kpi('valor_aplicado', 'Valor aplicado', (select coalesce(sum(valor_aditivo) filter (where status = 'APLICADO'), 0) from base), 'moeda'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('aditivo', 'Aditivo', 'texto'), app_private.rel_col('ata', 'Ata', 'texto'),
      app_private.rel_col('tipo', 'Tipo', 'texto'), app_private.rel_col('status', 'Status', 'texto'),
      app_private.rel_col('data_assinatura', 'Assinatura', 'data'), app_private.rel_col('valor_aditivo', 'Valor do aditivo', 'moeda'),
      app_private.rel_col('aplicado_em', 'Aplicado em', 'data'), app_private.rel_col('justificativa', 'Justificativa', 'texto')),
    v_linhas, v_resumo, p_limite,
    'Termos aditivos do município, filtrados pela data de assinatura. Valor aplicado soma apenas aditivos com status APLICADO.',
    array['periodo', 'ata']);
end;
$$;

create or replace function app_private.rel_historico(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with base as (
    select (h.created_at at time zone 'UTC') as registrado_em,
           a.numero_ata::text as ata, h.campo_alterado::text as campo,
           h.valor_antigo::text as valor_anterior, h.valor_novo::text as valor_novo,
           coalesce(us.nome::text, case when h.usuario_id is not null then 'Usuário #' || h.usuario_id end) as responsavel
      from public.atas_historico h
      left join public.atas a on a.id = h.ata_id
      left join public.usuarios us on us.id = h.usuario_id
     where h.municipio_id = p_municipio
       and (p_inicio is null or (h.created_at at time zone 'UTC' at time zone 'America/Sao_Paulo')::date >= p_inicio)
       and (p_fim is null or (h.created_at at time zone 'UTC' at time zone 'America/Sao_Paulo')::date <= p_fim)
       and (p_ata_id is null or h.ata_id = p_ata_id)
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by registrado_em desc limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('registros', 'Registros', (select count(*) from base), 'numero'),
           app_private.rel_kpi('atas', 'Atas afetadas', (select count(distinct ata) from base), 'numero'),
           app_private.rel_kpi('responsaveis', 'Responsáveis', (select count(distinct responsavel) from base), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('registrado_em', 'Registrado em', 'datahora'), app_private.rel_col('ata', 'Ata', 'texto'),
      app_private.rel_col('campo', 'Campo', 'texto'), app_private.rel_col('valor_anterior', 'Valor anterior', 'texto'),
      app_private.rel_col('valor_novo', 'Valor novo', 'texto'), app_private.rel_col('responsavel', 'Responsável', 'texto')),
    v_linhas, v_resumo, p_limite,
    'Registros de public.atas_historico visíveis ao usuário (RLS). O período filtra a data de registro.',
    array['periodo', 'ata']);
end;
$$;

create or replace function app_private.rel_auditoria(
  p_municipio uuid, p_inicio date, p_fim date, p_ata_id integer, p_orgao_id integer, p_limite integer
) returns jsonb
language plpgsql stable security invoker
set search_path = pg_catalog, public, app_private
as $$
declare v_linhas jsonb; v_resumo jsonb;
begin
  with eventos as (
    select 'PEDIDO'::text as origem, e.ocorrido_em as quando, coalesce(p.numero_pedido::text, 'Pedido #' || e.pedido_id) as referencia,
           e.evento::text as acao,
           nullif(trim(coalesce(e.status_anterior, '') || case when e.status_anterior is not null or e.status_novo is not null then ' -> ' else '' end || coalesce(e.status_novo, '')), '') as detalhe,
           e.justificativa::text as justificativa, e.ator_id as ator_id
      from public.pedidos_eventos e
      left join public.pedidos p on p.id = e.pedido_id
     where e.municipio_id = p_municipio and (p_ata_id is null or p.ata_id = p_ata_id)
    union all
    select 'ATA', (h.created_at at time zone 'UTC'), coalesce(a.numero_ata::text, 'Ata #' || h.ata_id),
           h.campo_alterado::text, (coalesce(h.valor_antigo, '') || ' -> ' || coalesce(h.valor_novo, '')), null, h.usuario_id
      from public.atas_historico h
      left join public.atas a on a.id = h.ata_id
     where h.municipio_id = p_municipio and (p_ata_id is null or h.ata_id = p_ata_id)
    union all
    select 'SALDO', s.criado_em, (a.numero_ata::text || ' · item ' || ia.item_numero::text), 'AJUSTE_SALDO',
           ('Saldo ' || s.saldo_anterior::text || ' -> ' || s.saldo_novo::text), s.justificativa::text, s.operador_id
      from public.ajustes_saldo_itens s
      join public.itens_ata ia on ia.id = s.item_ata_id
      left join public.atas a on a.id = ia.ata_id
     where s.municipio_id = p_municipio and (p_ata_id is null or ia.ata_id = p_ata_id)
  ), base as (
    select ev.quando as ocorrido_em, ev.origem, ev.referencia, ev.acao, ev.detalhe, ev.justificativa,
           coalesce(us.nome::text, case when ev.ator_id is not null then 'Usuário #' || ev.ator_id end) as ator
      from eventos ev
      left join public.usuarios us on us.id = ev.ator_id
     where (p_inicio is null or (ev.quando at time zone 'America/Sao_Paulo')::date >= p_inicio)
       and (p_fim is null or (ev.quando at time zone 'America/Sao_Paulo')::date <= p_fim)
  )
  select (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
            from (select * from base order by ocorrido_em desc limit p_limite + 1) t),
         jsonb_build_array(
           app_private.rel_kpi('eventos', 'Eventos', (select count(*) from base), 'numero'),
           app_private.rel_kpi('pedidos', 'De pedidos', (select count(*) from base where origem = 'PEDIDO'), 'numero'),
           app_private.rel_kpi('atas', 'De atas', (select count(*) from base where origem = 'ATA'), 'numero'),
           app_private.rel_kpi('saldos', 'Ajustes de saldo', (select count(*) from base where origem = 'SALDO'), 'numero'))
    into v_linhas, v_resumo;

  return app_private.rel_montar(
    jsonb_build_array(
      app_private.rel_col('ocorrido_em', 'Ocorrido em', 'datahora'), app_private.rel_col('origem', 'Origem', 'texto'),
      app_private.rel_col('referencia', 'Referência', 'texto'), app_private.rel_col('acao', 'Ação', 'texto'),
      app_private.rel_col('detalhe', 'Detalhe', 'texto'), app_private.rel_col('justificativa', 'Justificativa', 'texto'),
      app_private.rel_col('ator', 'Responsável', 'texto')),
    v_linhas, v_resumo, p_limite,
    'União dos eventos de pedidos, do histórico de atas e dos ajustes de saldo visíveis ao usuário (RLS), em ordem cronológica decrescente. Eventos são imutáveis. A trilha canônica com cadeia de hash fica restrita à administração.',
    array['periodo', 'ata']);
end;
$$;

-- ----------------------------------------------------------------------------------------
-- 4. RPCs públicas
-- ----------------------------------------------------------------------------------------
create or replace function public.compras_relatorios_catalogo()
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_favoritos jsonb;
begin
  if v_municipio is null or v_usuario is null or not app_private.has_municipio_access(v_municipio) then
    raise exception 'Usuário não autorizado a consultar relatórios' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(f.relatorio_id order by f.relatorio_id), '[]'::jsonb)
    into v_favoritos
    from public.relatorios_favoritos f
   where f.municipio_id = v_municipio and f.usuario_id = v_usuario;

  return jsonb_build_object('relatorios', app_private.relatorios_catalogo(), 'favoritos', v_favoritos);
end;
$$;

create or replace function public.compras_alternar_relatorio_favorito(p_relatorio_id text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_id text := upper(btrim(coalesce(p_relatorio_id, '')));
  v_favorito boolean;
  v_removidos integer;
begin
  if v_municipio is null or v_usuario is null or not app_private.has_municipio_access(v_municipio) then
    raise exception 'Usuário não autorizado a gerenciar favoritos' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements(app_private.relatorios_catalogo()) c where c->>'id' = v_id) then
    raise exception 'Relatório inválido: %', coalesce(nullif(v_id, ''), '(vazio)') using errcode = '22023';
  end if;

  delete from public.relatorios_favoritos
   where municipio_id = v_municipio and usuario_id = v_usuario and relatorio_id = v_id;
  get diagnostics v_removidos = row_count;

  if v_removidos > 0 then
    v_favorito := false;
  else
    insert into public.relatorios_favoritos (municipio_id, usuario_id, relatorio_id)
    values (v_municipio, v_usuario, v_id)
    on conflict do nothing;
    v_favorito := true;
  end if;

  return jsonb_build_object(
    'relatorio_id', v_id,
    'favorito', v_favorito,
    'favoritos', (select coalesce(jsonb_agg(f.relatorio_id order by f.relatorio_id), '[]'::jsonb)
                    from public.relatorios_favoritos f
                   where f.municipio_id = v_municipio and f.usuario_id = v_usuario));
end;
$$;

create or replace function public.compras_relatorio(
  p_relatorio text,
  p_periodo_inicio date default null,
  p_periodo_fim date default null,
  p_ata_id integer default null,
  p_orgao_id integer default null,
  p_limite integer default 2000
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_id text := upper(btrim(coalesce(p_relatorio, '')));
  v_limite integer := greatest(1, least(coalesce(p_limite, 2000), 5000));
  v_meta jsonb;
  v_corpo jsonb;
  v_filtros jsonb;
  v_nome_usuario text;
  v_nome_municipio text;
begin
  if v_municipio is null or v_usuario is null or not app_private.has_municipio_access(v_municipio) then
    raise exception 'Usuário não autorizado a gerar relatórios' using errcode = '42501';
  end if;

  select c into v_meta from jsonb_array_elements(app_private.relatorios_catalogo()) c where c->>'id' = v_id;
  if v_meta is null then
    raise exception 'Relatório inválido: %', coalesce(nullif(v_id, ''), '(vazio)') using errcode = '22023';
  end if;
  if p_periodo_inicio is not null and p_periodo_fim is not null and p_periodo_inicio > p_periodo_fim then
    raise exception 'Período inválido: a data inicial deve preceder a final' using errcode = '22023';
  end if;
  if p_ata_id is not null and not exists (select 1 from public.atas a where a.id = p_ata_id and a.municipio_id = v_municipio) then
    raise exception 'Ata não encontrada ou fora do escopo autorizado' using errcode = 'P0002';
  end if;

  v_corpo := case v_id
    when 'EXECUCAO' then app_private.rel_execucao(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'SALDOS' then app_private.rel_saldos(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'CONSUMO' then app_private.rel_consumo(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'PROJECAO' then app_private.rel_projecao(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'VENCIMENTOS' then app_private.rel_vencimentos(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'RISCOS' then app_private.rel_riscos(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'FORNECEDORES' then app_private.rel_fornecedores(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'PEDIDOS' then app_private.rel_pedidos(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'APROVACOES' then app_private.rel_aprovacoes(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'DIVERGENCIAS' then app_private.rel_divergencias(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'ADITIVOS' then app_private.rel_aditivos(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'HISTORICO' then app_private.rel_historico(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
    when 'AUDITORIA' then app_private.rel_auditoria(v_municipio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, v_limite)
  end;

  -- Somente os filtros que o relatório realmente aplica são ecoados como "aplicados".
  v_filtros := jsonb_build_object(
    'periodo_inicio', case when v_corpo->'filtros_suportados' ? 'periodo' then to_jsonb(p_periodo_inicio) end,
    'periodo_fim', case when v_corpo->'filtros_suportados' ? 'periodo' then to_jsonb(p_periodo_fim) end,
    'ata_id', case when v_corpo->'filtros_suportados' ? 'ata' then to_jsonb(p_ata_id) end,
    'orgao_id', case when v_corpo->'filtros_suportados' ? 'orgao' then to_jsonb(p_orgao_id) end);

  select u.nome::text into v_nome_usuario from public.usuarios u where u.id = v_usuario;
  select m.nome into v_nome_municipio from public.municipios m where m.id = v_municipio;

  return jsonb_build_object(
    'relatorio', v_id,
    'titulo', v_meta->>'titulo',
    'descricao', v_meta->>'descricao',
    'grupo', v_meta->>'grupo',
    'colunas', v_corpo->'colunas',
    'linhas', v_corpo->'linhas',
    'total_linhas', jsonb_array_length(v_corpo->'linhas'),
    'resumo', v_corpo->'resumo',
    'observacao_calculo', v_corpo->>'observacao_calculo',
    'filtros_suportados', v_corpo->'filtros_suportados',
    'filtros', v_filtros,
    'limite_aplicado', v_limite,
    'truncado', (v_corpo->>'truncado')::boolean,
    'gerado_em', to_jsonb(now()),
    'gerado_por', jsonb_build_object('id', v_usuario, 'nome', v_nome_usuario),
    'municipio', jsonb_build_object('id', v_municipio, 'nome', v_nome_municipio));
end;
$$;

-- ----------------------------------------------------------------------------------------
-- 5. Privilégios: somente authenticated (nada para anon/PUBLIC)
-- ----------------------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where p.prokind = 'f'
       and ((n.nspname = 'app_private' and (p.proname like 'rel\_%' escape '\' or p.proname = 'relatorios_catalogo'))
         or (n.nspname = 'public' and p.proname in ('compras_relatorio', 'compras_relatorios_catalogo', 'compras_alternar_relatorio_favorito')))
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end
$$;

comment on function public.compras_relatorio(text, date, date, integer, integer, integer) is
  'Gera relatório da Central de Compras no backend (SECURITY INVOKER, RLS aplicado). Retorna colunas, linhas, resumo, filtros, observação de cálculo, usuário e data de geração.';
