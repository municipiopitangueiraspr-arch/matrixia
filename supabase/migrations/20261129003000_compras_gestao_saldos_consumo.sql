-- Item 10: consulta canônica de saldos e consumo por ata, item, órgão e período.
-- A leitura respeita o município da sessão; mutações continuam exclusivas das RPCs autorizadas.

create or replace function public.gestao_atas_consulta_saldos(
  p_ata_id integer default null,
  p_item_ata_id integer default null,
  p_orgao_id integer default null,
  p_periodo_inicio date default null,
  p_periodo_fim date default null,
  p_limite integer default 2000
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_limite integer := greatest(1, least(coalesce(p_limite, 2000), 5000));
  v_result jsonb;
begin
  if v_municipio is null or not app_private.has_municipio_access(v_municipio) then
    raise exception 'Usuário não autorizado a consultar saldos' using errcode = '42501';
  end if;
  if p_periodo_inicio is not null and p_periodo_fim is not null and p_periodo_inicio > p_periodo_fim then
    raise exception 'Período inválido: a data inicial deve preceder a data final' using errcode = '22023';
  end if;

  with filtered as (
    select
      v.*,
      coalesce(periodo.consumo_periodo_qtd, 0)::numeric as consumo_periodo_qtd,
      coalesce(periodo.consumo_periodo_valor, 0)::numeric as consumo_periodo_valor,
      coalesce(periodo.consumos_periodo, 0)::bigint as consumos_periodo
    from public.vw_matrixia_atas_saude_itens v
    left join lateral (
      select
        sum(c.quantidade) as consumo_periodo_qtd,
        sum(c.valor_total) as consumo_periodo_valor,
        count(*) as consumos_periodo
      from public.consumos c
      where c.municipio_id = v_municipio
        and c.item_ata_id = v.item_ata_id
        and (p_periodo_inicio is null or c.data_consumo >= p_periodo_inicio)
        and (p_periodo_fim is null or c.data_consumo <= p_periodo_fim)
        and (p_orgao_id is null or c.orgao_solicitante_id = p_orgao_id)
    ) periodo on true
    where v.municipio_id = v_municipio
      and (p_ata_id is null or v.ata_id = p_ata_id)
      and (p_item_ata_id is null or v.item_ata_id = p_item_ata_id)
      and (
        p_orgao_id is null
        or exists (
          select 1 from public.atas a
          where a.id = v.ata_id and a.municipio_id = v_municipio
            and (
              a.orgao_responsavel_id = p_orgao_id
              or exists (
                select 1 from public.atas_orgaos_consumidores link
                where link.ata_id = a.id and link.orgao_id = p_orgao_id and link.ativo
              )
            )
        )
      )
    order by v.ata_id, v.item_ata_id
    limit v_limite
  )
  select jsonb_build_object(
    'status', case
      when exists (select 1 from filtered where reconciliacao_status = 'INCONSISTENTE') then 'INCONSISTENTE'
      when exists (select 1 from filtered where reconciliacao_status = 'PENDENTE_VALIDACAO') then 'PENDENTE_VALIDACAO'
      else 'CANDIDATO_RECONCILIADO'
    end,
    'itens', coalesce((select jsonb_agg(to_jsonb(row) order by row.ata_id, row.item_ata_id) from filtered row), '[]'::jsonb),
    'resumo', jsonb_build_object(
      'itens_total', (select count(*) from filtered),
      'itens_pendentes', (select count(*) from filtered where reconciliacao_status <> 'CANDIDATO_RECONCILIADO'),
      'itens_divergentes', (select count(*) from filtered where abs(divergencia_qtd) > 0.0001 or abs(divergencia_valor) > 0.01),
      'reservas_ativas', (select coalesce(sum(reservas_ativas), 0) from filtered),
      'consumido_qtd', (select coalesce(sum(consumido_qtd), 0) from filtered),
      'consumo_periodo_qtd', (select coalesce(sum(consumo_periodo_qtd), 0) from filtered),
      'consumo_periodo_valor', (select coalesce(sum(consumo_periodo_valor), 0) from filtered)
    ),
    'filtros', jsonb_build_object('ata_id', p_ata_id, 'item_ata_id', p_item_ata_id, 'orgao_id', p_orgao_id, 'periodo_inicio', p_periodo_inicio, 'periodo_fim', p_periodo_fim),
    'limite_aplicado', v_limite,
    'formula', 'contratado - reservado_ativo - consumido'
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.gestao_atas_consulta_saldos(integer, integer, integer, date, date, integer) from public, anon;
grant execute on function public.gestao_atas_consulta_saldos(integer, integer, integer, date, date, integer) to authenticated;
