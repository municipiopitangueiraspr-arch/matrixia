-- Item 11: finalização atômica do carrinho, inclusive com itens de várias atas.
-- Se qualquer grupo falhar, toda a transação da RPC é revertida.

create or replace function public.compras_finalizar_carrinho(p_pedidos jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public, app_private
as $$
declare
  v_pedido jsonb;
  v_criado jsonb;
  v_result jsonb := '[]'::jsonb;
  v_data_prevista date;
  v_count integer := 0;
begin
  if p_pedidos is null or jsonb_typeof(p_pedidos) is distinct from 'array' then
    raise exception 'Informe os grupos do carrinho em uma lista.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_pedidos) = 0 then
    raise exception 'O carrinho precisa conter ao menos um grupo de pedido.' using errcode = '22023';
  end if;

  for v_pedido in select value from jsonb_array_elements(p_pedidos)
  loop
    if jsonb_typeof(v_pedido) is distinct from 'object'
       or jsonb_typeof(v_pedido->'itens') is distinct from 'array'
       or jsonb_array_length(v_pedido->'itens') = 0 then
      raise exception 'Cada grupo do carrinho precisa conter dados do pedido e itens.' using errcode = '22023';
    end if;

    v_criado := public.compras_criar_pedido_rascunho_com_itens(
      v_pedido->>'numero_pedido',
      (v_pedido->>'ata_id')::integer,
      (v_pedido->>'orgao_solicitante_id')::integer,
      nullif(v_pedido->>'fornecedor_id', '')::integer,
      coalesce(nullif(v_pedido->>'data_solicitacao', '')::date, current_date),
      (v_pedido->>'unidade_id')::uuid,
      (v_pedido->>'unidade_organizacional_id')::uuid,
      v_pedido->'itens',
      nullif(v_pedido->>'numero_requisicao', ''),
      nullif(v_pedido->>'observacoes', ''),
      nullif(v_pedido->>'justificativa', ''),
      nullif(v_pedido->>'local_entrega', '')
    );

    v_data_prevista := nullif(v_pedido->>'data_prevista_entrega', '')::date;
    if v_data_prevista is not null then
      perform public.compras_atualizar_data_prevista_entrega((v_criado->>'id')::integer, v_data_prevista);
    end if;

    v_result := v_result || jsonb_build_array(v_criado);
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'pedidos', v_result, 'pedidos_criados', v_count, 'transacional', true);
end;
$$;

revoke all on function public.compras_finalizar_carrinho(jsonb) from public, anon;
grant execute on function public.compras_finalizar_carrinho(jsonb) to authenticated;
