-- Item 8: edição transacional, recálculo protegido e auditoria do cadastro/revisão de atas.
-- Nenhuma edição de ata ou item é realizada diretamente pelo cliente.

create or replace function public.compras_atualizar_ata_com_itens(
  p_ata_id integer,
  p_ata jsonb,
  p_itens jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_ata public.atas;
  v_item public.itens_ata;
  v_payload jsonb;
  v_item_id integer;
  v_quantidade numeric;
  v_valor_unitario numeric;
  v_consumido numeric;
  v_reservado numeric;
  v_total numeric := 0;
  v_count integer := 0;
  v_updated integer := 0;
begin
  if v_municipio is null or v_usuario is null
     or not app_private.has_municipio_role(v_municipio, array['tenant_admin'::text, 'compras_manager'::text]) then
    raise exception 'Usuário sem permissão para editar ata' using errcode = '42501';
  end if;

  if nullif(trim(p_ata->>'numero_ata'), '') is null then
    raise exception 'Número da ata é obrigatório' using errcode = '22023';
  end if;
  if nullif(trim(p_ata->>'objeto'), '') is null then
    raise exception 'Objeto da ata é obrigatório' using errcode = '22023';
  end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A ata deve possuir ao menos um item' using errcode = '22023';
  end if;
  if nullif(p_ata->>'data_inicio_vigencia', '') is not null
     and nullif(p_ata->>'data_fim_vigencia', '') is not null
     and (p_ata->>'data_fim_vigencia')::date < (p_ata->>'data_inicio_vigencia')::date then
    raise exception 'A data final não pode ser anterior ao início da vigência' using errcode = '22023';
  end if;

  select * into v_ata
    from public.atas
   where id = p_ata_id and municipio_id = v_municipio
   for update;
  if v_ata.id is null then
    raise exception 'Ata não encontrada no município corrente' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.atas
     where municipio_id = v_municipio
       and id <> p_ata_id
       and lower(trim(numero_ata)) = lower(trim(p_ata->>'numero_ata'))
  ) then
    raise exception 'Já existe outra ata com este número' using errcode = '23505';
  end if;

  update public.atas set
    numero_ata = trim(p_ata->>'numero_ata'),
    processo_administrativo = nullif(trim(p_ata->>'processo_administrativo'), ''),
    numero_pregao = nullif(trim(p_ata->>'numero_pregao'), ''),
    objeto = nullif(trim(p_ata->>'objeto'), ''),
    data_assinatura = nullif(p_ata->>'data_assinatura', '')::date,
    data_inicio_vigencia = nullif(p_ata->>'data_inicio_vigencia', '')::date,
    data_fim_vigencia = nullif(p_ata->>'data_fim_vigencia', '')::date,
    valor_global = nullif(p_ata->>'valor_global', '')::numeric,
    fornecedor_id = nullif(p_ata->>'fornecedor_id', '')::integer,
    situacao = nullif(trim(p_ata->>'situacao'), ''),
    observacoes = nullif(trim(p_ata->>'observacoes'), ''),
    modalidade = nullif(trim(p_ata->>'modalidade'), ''),
    orgao_responsavel_id = nullif(p_ata->>'orgao_responsavel_id', '')::integer,
    updated_at = now()
   where id = p_ata_id and municipio_id = v_municipio;

  for v_payload in select value from jsonb_array_elements(p_itens) loop
    if nullif(trim(v_payload->>'item_numero'), '') is null
       or nullif(trim(v_payload->>'descricao'), '') is null
       or nullif(trim(v_payload->>'unidade_medida'), '') is null then
      raise exception 'Item inválido: número, descrição e unidade são obrigatórios' using errcode = '22023';
    end if;
    v_quantidade := coalesce(nullif(v_payload->>'quantidade_contratada', '')::numeric, 0);
    v_valor_unitario := coalesce(nullif(v_payload->>'valor_unitario', '')::numeric, 0);
    if v_quantidade <= 0 or v_valor_unitario < 0 then
      raise exception 'Item inválido: quantidade deve ser positiva e valor não pode ser negativo' using errcode = '22023';
    end if;

    v_item_id := nullif(v_payload->>'item_ata_id', '')::integer;
    if v_item_id is null then
      insert into public.itens_ata (
        municipio_id, ata_id, item_numero, descricao, unidade_medida,
        quantidade_contratada, valor_unitario, valor_total,
        saldo_quantidade, saldo_valor, lote_numero, situacao, created_at, updated_at
      ) values (
        v_municipio, p_ata_id, trim(v_payload->>'item_numero'), trim(v_payload->>'descricao'), trim(v_payload->>'unidade_medida'),
        v_quantidade, v_valor_unitario, v_quantidade * v_valor_unitario,
        v_quantidade, v_quantidade * v_valor_unitario, nullif(trim(v_payload->>'lote_numero'), ''), 'ATIVO', now(), now()
      );
      v_count := v_count + 1;
    else
      select * into v_item
        from public.itens_ata
       where id = v_item_id and ata_id = p_ata_id and municipio_id = v_municipio
       for update;
      if v_item.id is null then
        raise exception using message = concat('Item não pertence à ata corrente: ', v_item_id), errcode = '22023';
      end if;
      select coalesce(sum(c.quantidade), 0) into v_consumido
        from public.consumos c where c.item_ata_id = v_item.id;
      select coalesce(sum(r.quantidade), 0) into v_reservado
        from public.pedidos_reservas r
       where r.item_ata_id = v_item.id and r.status in ('ATIVA', 'RESERVADA');
      if v_quantidade < v_consumido + v_reservado then
        raise exception using message = concat('Quantidade do item ', v_item.item_numero, ' abaixo do consumido/reservado (', v_consumido + v_reservado, ')'), errcode = '23514';
      end if;
      update public.itens_ata set
        item_numero = trim(v_payload->>'item_numero'),
        descricao = trim(v_payload->>'descricao'),
        unidade_medida = trim(v_payload->>'unidade_medida'),
        quantidade_contratada = v_quantidade,
        valor_unitario = v_valor_unitario,
        valor_total = v_quantidade * v_valor_unitario,
        saldo_quantidade = greatest(0, v_quantidade - v_consumido - v_reservado),
        saldo_valor = greatest(0, v_quantidade - v_consumido - v_reservado) * v_valor_unitario,
        lote_numero = nullif(trim(v_payload->>'lote_numero'), ''),
        situacao = 'ATIVO',
        updated_at = now()
       where id = v_item.id;
      v_updated := v_updated + 1;
    end if;
    v_total := v_total + (v_quantidade * v_valor_unitario);
  end loop;

  insert into public.atas_historico (
    municipio_id, ata_id, usuario_id, campo_alterado, valor_antigo, valor_novo, created_at
  ) values (
    v_municipio, p_ata_id, v_usuario, 'EDICAO_CADASTRAL',
    jsonb_build_object('ata', to_jsonb(v_ata), 'itens_existentes', (select count(*) from public.itens_ata where ata_id = p_ata_id))::text,
    jsonb_build_object('ata', p_ata, 'itens_recebidos', jsonb_array_length(p_itens), 'itens_criados', v_count, 'itens_atualizados', v_updated)::text,
    now()
  );

  return jsonb_build_object('ok', true, 'id', p_ata_id, 'itens_criados', v_count, 'itens_atualizados', v_updated, 'valor_calculado', v_total);
end;
$$;

revoke all on function public.compras_atualizar_ata_com_itens(integer, jsonb, jsonb) from public, anon;
grant execute on function public.compras_atualizar_ata_com_itens(integer, jsonb, jsonb) to authenticated;

create or replace function public.compras_auditar_revisao_ata()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_usuario integer := app_private.current_user_id();
begin
  if new.ata_id is not null and old.status is distinct from new.status then
    insert into public.atas_historico (
      municipio_id, ata_id, usuario_id, campo_alterado, valor_antigo, valor_novo, created_at
    ) values (
      new.municipio_id, new.ata_id, coalesce(v_usuario, new.revisado_por, new.criado_por), 'REVISAO_IMPORTACAO',
      jsonb_build_object('status', old.status, 'importacao_id', new.id)::text,
      jsonb_build_object('status', new.status, 'importacao_id', new.id, 'documento_id', new.documento_id)::text,
      now()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists compras_atas_importacoes_auditar_revisao on public.compras_atas_importacoes;
create trigger compras_atas_importacoes_auditar_revisao
after update of status on public.compras_atas_importacoes
for each row execute function public.compras_auditar_revisao_ata();
