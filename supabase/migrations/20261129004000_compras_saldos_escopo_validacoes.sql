-- Correções do item 10: escopo por órgão, divergência financeira e invariantes de saldo.

create or replace view public.vw_matrixia_atas_saude_itens as
with base as (
  select ia.municipio_id, ia.id as item_ata_id, ia.ata_id, a.numero_ata, a.situacao as situacao_ata,
    a.data_fim_vigencia, ia.item_numero, ia.descricao, ia.unidade_medida,
    coalesce(ia.quantidade_contratada, 0)::numeric as contratado_qtd,
    coalesce(ia.valor_unitario, 0)::numeric as valor_unitario,
    coalesce(ia.valor_total, 0)::numeric as contratado_valor,
    coalesce(ia.saldo_quantidade, 0)::numeric as saldo_armazenado_qtd,
    coalesce(ia.saldo_valor, 0)::numeric as saldo_armazenado_valor,
    ia.situacao as situacao_item
  from public.itens_ata ia join public.atas a on a.id = ia.ata_id and a.municipio_id = ia.municipio_id
  where ia.municipio_id = app_private.current_municipio_id() and coalesce(ia.situacao, '') not in ('CANCELADO', 'INATIVO')
), consumos as (
  select municipio_id, item_ata_id, coalesce(sum(quantidade), 0)::numeric as consumido_qtd,
    coalesce(sum(valor_total), 0)::numeric as consumido_valor, count(*)::bigint as consumos_registrados
  from public.consumos where municipio_id = app_private.current_municipio_id() group by municipio_id, item_ata_id
), reservas as (
  select municipio_id, item_ata_id,
    coalesce(sum(quantidade) filter (where upper(coalesce(status, '')) in ('ATIVA','RESERVADA')), 0)::numeric as reservado_qtd,
    count(*) filter (where upper(coalesce(status, '')) in ('ATIVA','RESERVADA'))::bigint as reservas_ativas
  from public.pedidos_reservas where municipio_id = app_private.current_municipio_id() group by municipio_id, item_ata_id
)
select b.municipio_id, b.item_ata_id, b.ata_id, b.numero_ata, b.situacao_ata, b.data_fim_vigencia,
  b.item_numero, b.descricao, b.unidade_medida, b.contratado_qtd, b.valor_unitario, b.contratado_valor,
  b.saldo_armazenado_qtd, b.saldo_armazenado_valor, b.situacao_item,
  coalesce(r.reservado_qtd, 0)::numeric as reservado_qtd, coalesce(r.reservas_ativas, 0)::bigint as reservas_ativas,
  coalesce(c.consumido_qtd, 0)::numeric as consumido_qtd, coalesce(c.consumido_valor, 0)::numeric as consumido_valor,
  coalesce(c.consumos_registrados, 0)::bigint as consumos_registrados,
  (b.contratado_qtd - coalesce(r.reservado_qtd, 0) - coalesce(c.consumido_qtd, 0))::numeric as saldo_derivado_qtd,
  (b.contratado_valor - coalesce(r.reservado_qtd, 0) * b.valor_unitario - coalesce(c.consumido_valor, 0))::numeric as saldo_derivado_valor,
  (b.saldo_armazenado_qtd - (b.contratado_qtd - coalesce(r.reservado_qtd, 0) - coalesce(c.consumido_qtd, 0)))::numeric as divergencia_qtd,
  (b.saldo_armazenado_valor - (b.contratado_valor - coalesce(r.reservado_qtd, 0) * b.valor_unitario - coalesce(c.consumido_valor, 0)))::numeric as divergencia_valor,
  case
    when b.contratado_qtd - coalesce(r.reservado_qtd, 0) - coalesce(c.consumido_qtd, 0) < 0 then 'INCONSISTENTE'
    when abs(b.saldo_armazenado_qtd - (b.contratado_qtd - coalesce(r.reservado_qtd, 0) - coalesce(c.consumido_qtd, 0))) > 0.0001
      or abs(b.saldo_armazenado_valor - (b.contratado_valor - coalesce(r.reservado_qtd, 0) * b.valor_unitario - coalesce(c.consumido_valor, 0))) > 0.01 then 'PENDENTE_VALIDACAO'
    else 'CANDIDATO_RECONCILIADO'
  end as reconciliacao_status,
  'contratado - reservado_ativo - consumido'::text as formula_aplicada
from base b left join consumos c on c.municipio_id = b.municipio_id and c.item_ata_id = b.item_ata_id
left join reservas r on r.municipio_id = b.municipio_id and r.item_ata_id = b.item_ata_id;

create or replace function public.gestao_atas_ajustar_saldo(p_item_ata_id integer, p_saldo_novo numeric, p_justificativa text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_municipio uuid := app_private.current_municipio_id(); v_usuario integer := app_private.current_user_id();
  v_item public.itens_ata; v_diag public.vw_matrixia_atas_saude_itens; v_ajuste_id bigint; v_minimo numeric;
begin
  if v_municipio is null or v_usuario is null or not (app_private.has_municipio_role(v_municipio, array['tenant_admin'::text, 'compras_manager'::text]) or (app_private.current_user_is_admin() and app_private.has_current_module_action('atas','ajustar_saldo',null))) then
    raise exception 'Usuário sem permissão para ajustar saldo' using errcode = '42501';
  end if;
  if p_item_ata_id is null or p_saldo_novo is null or p_saldo_novo < 0 then raise exception 'Item e saldo não negativo são obrigatórios' using errcode = '22023'; end if;
  if length(trim(coalesce(p_justificativa, ''))) < 10 then raise exception 'Justificativa obrigatória com pelo menos 10 caracteres' using errcode = '22023'; end if;
  select * into v_item from public.itens_ata where id = p_item_ata_id and municipio_id = v_municipio for update;
  if not found then raise exception 'Item de ata não encontrado no município da sessão' using errcode = 'P0002'; end if;
  select * into v_diag from public.vw_matrixia_atas_saude_itens where item_ata_id = p_item_ata_id and municipio_id = v_municipio;
  v_minimo := coalesce(v_diag.reservado_qtd, 0) + coalesce(v_diag.consumido_qtd, 0);
  if p_saldo_novo > coalesce(v_item.quantidade_contratada, 0) then raise exception 'Saldo novo não pode superar a quantidade contratada' using errcode = '22023'; end if;
  if p_saldo_novo < v_minimo then raise exception 'Saldo novo não pode ser menor que reservas ativas mais consumo conciliado' using errcode = '22023'; end if;
  insert into public.ajustes_saldo_itens (municipio_id, item_ata_id, operador_id, saldo_anterior, saldo_novo, divergencia_antes, justificativa, metadados)
  values (v_municipio, p_item_ata_id, v_usuario, v_item.saldo_quantidade, p_saldo_novo, v_diag.divergencia_qtd, left(trim(p_justificativa), 1000), jsonb_build_object('origem','gestao-atas','formula_referencia',coalesce(v_diag.formula_aplicada,'indisponível'))) returning id into v_ajuste_id;
  update public.itens_ata set saldo_quantidade = p_saldo_novo, saldo_valor = coalesce(valor_unitario, 0) * p_saldo_novo, situacao = case when p_saldo_novo <= 0 then 'ESGOTADO' else 'DISPONIVEL' end, updated_at = clock_timestamp() where id = p_item_ata_id and municipio_id = v_municipio;
  insert into public.atas_historico (municipio_id, ata_id, usuario_id, campo_alterado, valor_antigo, valor_novo, created_at)
  values (v_municipio, v_item.ata_id, v_usuario, 'AJUSTE_SALDO', jsonb_build_object('item_ata_id', p_item_ata_id, 'saldo_quantidade', v_item.saldo_quantidade, 'saldo_valor', v_item.saldo_valor)::text, jsonb_build_object('item_ata_id', p_item_ata_id, 'saldo_quantidade', p_saldo_novo, 'saldo_valor', coalesce(v_item.valor_unitario,0) * p_saldo_novo, 'ajuste_id', v_ajuste_id, 'justificativa', left(trim(p_justificativa),1000))::text, clock_timestamp());
  return jsonb_build_object('ok', true, 'ajuste_id', v_ajuste_id, 'item_ata_id', p_item_ata_id, 'saldo_anterior', v_item.saldo_quantidade, 'saldo_novo', p_saldo_novo, 'limite_inferior', v_minimo, 'divergencia_antes', v_diag.divergencia_qtd);
end; $$;

create or replace function public.gestao_atas_consulta_saldos(p_ata_id integer default null, p_item_ata_id integer default null, p_orgao_id integer default null, p_periodo_inicio date default null, p_periodo_fim date default null, p_limite integer default 2000)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_municipio uuid := app_private.current_municipio_id(); v_limite integer := greatest(1, least(coalesce(p_limite, 2000), 5000)); v_result jsonb;
begin
  if v_municipio is null or not app_private.has_municipio_access(v_municipio) then raise exception 'Usuário não autorizado a consultar saldos' using errcode = '42501'; end if;
  if p_periodo_inicio is not null and p_periodo_fim is not null and p_periodo_inicio > p_periodo_fim then raise exception 'Período inválido: a data inicial deve preceder a final' using errcode = '22023'; end if;
  with filtered as (
    select v.*, coalesce(scope.consumido_qtd, v.consumido_qtd)::numeric as consumido_qtd_consulta, coalesce(scope.reservado_qtd, v.reservado_qtd)::numeric as reservado_qtd_consulta,
      coalesce(periodo.consumo_periodo_qtd, 0)::numeric as consumo_periodo_qtd, coalesce(periodo.consumo_periodo_valor, 0)::numeric as consumo_periodo_valor, coalesce(periodo.consumos_periodo, 0)::bigint as consumos_periodo
    from public.vw_matrixia_atas_saude_itens v
    left join lateral (
      select
        (select coalesce(sum(c.quantidade), 0) from public.consumos c
          where c.municipio_id = v.municipio_id and c.item_ata_id = v.item_ata_id and c.orgao_solicitante_id = p_orgao_id) as consumido_qtd,
        (select coalesce(sum(r.quantidade), 0) from public.pedidos_reservas r
          join public.pedidos p on p.id = r.pedido_id and p.municipio_id = r.municipio_id
          where r.municipio_id = v.municipio_id and r.item_ata_id = v.item_ata_id
            and p.orgao_solicitante_id = p_orgao_id and upper(coalesce(r.status, '')) in ('ATIVA','RESERVADA')) as reservado_qtd
    ) scope on p_orgao_id is not null
    left join lateral (
      select sum(c.quantidade) as consumo_periodo_qtd, sum(c.valor_total) as consumo_periodo_valor, count(*) as consumos_periodo from public.consumos c
      where c.municipio_id = v_municipio and c.item_ata_id = v.item_ata_id and (p_periodo_inicio is null or c.data_consumo >= p_periodo_inicio) and (p_periodo_fim is null or c.data_consumo <= p_periodo_fim) and (p_orgao_id is null or c.orgao_solicitante_id = p_orgao_id)
    ) periodo on true
    where v.municipio_id = v_municipio and (p_ata_id is null or v.ata_id = p_ata_id) and (p_item_ata_id is null or v.item_ata_id = p_item_ata_id) and (p_orgao_id is null or exists (select 1 from public.atas a where a.id = v.ata_id and a.municipio_id = v_municipio and (a.orgao_responsavel_id = p_orgao_id or exists (select 1 from public.atas_orgaos_consumidores link where link.ata_id = a.id and link.orgao_id = p_orgao_id and link.ativo))))
    order by v.ata_id, v.item_ata_id limit v_limite
  )
  select jsonb_build_object('status', case when exists (select 1 from filtered where reconciliacao_status = 'INCONSISTENTE') then 'INCONSISTENTE' when exists (select 1 from filtered where reconciliacao_status = 'PENDENTE_VALIDACAO') then 'PENDENTE_VALIDACAO' else 'CANDIDATO_RECONCILIADO' end, 'itens', coalesce((select jsonb_agg(to_jsonb(row) order by row.ata_id, row.item_ata_id) from filtered row), '[]'::jsonb), 'resumo', jsonb_build_object('itens_total',(select count(*) from filtered), 'itens_pendentes',(select count(*) from filtered where reconciliacao_status <> 'CANDIDATO_RECONCILIADO'), 'itens_divergentes',(select count(*) from filtered where abs(divergencia_qtd) > 0.0001 or abs(divergencia_valor) > 0.01), 'reservas_ativas',(select coalesce(sum(reservas_ativas),0) from filtered), 'consumido_qtd',(select coalesce(sum(consumido_qtd_consulta),0) from filtered), 'consumo_periodo_qtd',(select coalesce(sum(consumo_periodo_qtd),0) from filtered), 'consumo_periodo_valor',(select coalesce(sum(consumo_periodo_valor),0) from filtered)), 'filtros', jsonb_build_object('ata_id',p_ata_id,'item_ata_id',p_item_ata_id,'orgao_id',p_orgao_id,'periodo_inicio',p_periodo_inicio,'periodo_fim',p_periodo_fim), 'limite_aplicado',v_limite, 'formula','contratado - reservado_ativo - consumido') into v_result;
  return v_result;
end; $$;

revoke all on function public.gestao_atas_consulta_saldos(integer, integer, integer, date, date, integer) from public, anon;
grant execute on function public.gestao_atas_consulta_saldos(integer, integer, integer, date, date, integer) to authenticated;
revoke all on function public.gestao_atas_ajustar_saldo(integer, numeric, text) from public, anon;
grant execute on function public.gestao_atas_ajustar_saldo(integer, numeric, text) to authenticated;
