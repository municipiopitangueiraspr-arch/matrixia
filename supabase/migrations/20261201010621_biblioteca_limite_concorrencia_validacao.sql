begin;

-- Uma Pessoa com situação cadastral incompatível pode manter inscrição inativa
-- para histórico, mas não pode receber inscrição ATIVA.
create or replace function public.bib_criar_leitor(
  p_pessoa_id uuid,
  p_codigo_carteirinha text default null::text,
  p_tipo_leitor text default 'COMUNIDADE'::text,
  p_status text default 'ATIVO'::text,
  p_orgao_vinculo_id integer default null::integer,
  p_observacoes text default null::text,
  p_telefone text default null::text,
  p_email text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'app_private'
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
  v_pessoa public.pessoas;
  v_leitor public.bib_leitores;
  v_status text := upper(coalesce(p_status, 'ATIVO'));
  v_tipo text := upper(coalesce(p_tipo_leitor, 'COMUNIDADE'));
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null then
    raise exception 'Usuário sem município de atuação definido' using errcode = '42501';
  end if;

  v_pessoa_mun := public.bib_municipality_id(v_mun);
  select * into v_pessoa
    from public.pessoas
   where id = p_pessoa_id and municipio_id = v_pessoa_mun
   for share;
  if not found then
    raise exception 'Pessoa não encontrada no cadastro compartilhado deste município'
      using errcode = 'P0002';
  end if;
  if exists (select 1 from public.bib_leitores where pessoa_id = p_pessoa_id) then
    raise exception 'Esta pessoa já possui inscrição na Biblioteca' using errcode = '23505';
  end if;
  if v_status not in ('ATIVO', 'INATIVO', 'SUSPENSO') then
    raise exception 'Situação de leitor inválida' using errcode = '22023';
  end if;
  if v_tipo not in ('COMUNIDADE', 'ESTUDANTE', 'SERVIDOR', 'PROFESSOR') then
    raise exception 'Tipo de leitor inválido' using errcode = '22023';
  end if;
  if v_status = 'ATIVO' and v_pessoa.situacao_cadastral is distinct from 'ativa' then
    raise exception 'Pessoa com situação cadastral incompatível para inscrição ativa na Biblioteca'
      using errcode = '22023';
  end if;

  insert into public.bib_leitores (
    municipio_id, pessoa_id, codigo_carteirinha, tipo_leitor, status,
    orgao_vinculo_id, observacoes, usuario_cadastro_id, telefone, email
  ) values (
    v_mun, p_pessoa_id, nullif(btrim(coalesce(p_codigo_carteirinha, '')), ''),
    v_tipo, v_status, p_orgao_vinculo_id,
    nullif(btrim(coalesce(p_observacoes, '')), ''),
    app_private.current_user_id(),
    nullif(btrim(coalesce(p_telefone, '')), ''),
    nullif(btrim(coalesce(p_email, '')), '')
  ) returning * into v_leitor;

  perform public.bib_registrar_auditoria(
    'LEITOR_INSCRITO', 'LEITOR', v_leitor.id::text,
    jsonb_build_object('pessoa_id', p_pessoa_id, 'codigo_carteirinha', v_leitor.codigo_carteirinha)
  );

  return to_jsonb(v_leitor) || jsonb_build_object(
    'nome', coalesce(nullif(btrim(v_pessoa.nome_social), ''), v_pessoa.nome_completo)
  );
end;
$function$;

-- Lock the Pessoa through the enrollment transaction and make the eligibility
-- check strict even if the linked row is missing or its status is NULL.
create or replace function public.bib_registrar_emprestimo(
  p_leitor_id integer,
  p_exemplares integer[],
  p_dias integer default null::integer
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'app_private'
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_leitor public.bib_leitores;
  v_pessoa public.pessoas;
  v_cfg public.bib_configuracoes;
  v_dias integer;
  v_ativo integer;
  v_atrasado integer;
  v_qtd integer;
  v_exemplares_bloqueados integer;
  v_emprestimo public.bib_emprestimos;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem acesso ao município da Biblioteca' using errcode = '42501';
  end if;
  if p_exemplares is null or cardinality(p_exemplares) = 0 then
    raise exception 'Selecione ao menos um exemplar disponível' using errcode = '22023';
  end if;
  v_qtd := cardinality(p_exemplares);
  if exists (
    select 1 from unnest(p_exemplares) as solicitado(exemplar_id)
     where exemplar_id is null or exemplar_id <= 0
  ) then
    raise exception 'A seleção contém identificador de exemplar inválido' using errcode = '22023';
  end if;
  if v_qtd <> (
    select count(distinct solicitado.exemplar_id)
      from unnest(p_exemplares) as solicitado(exemplar_id)
  ) then
    raise exception 'Exemplar repetido na seleção' using errcode = '22023';
  end if;

  -- Serialize operações do mesmo leitor para que pedidos concorrentes não
  -- ultrapassem o limite depois de cada um validar a quantidade em circulação.
  select * into v_leitor
    from public.bib_leitores
   where id = p_leitor_id and municipio_id = v_mun
   for update;
  if not found then
    raise exception 'Leitor não encontrado neste município' using errcode = 'P0002';
  end if;
  if v_leitor.status <> 'ATIVO' then
    raise exception 'A inscrição do leitor não está ativa' using errcode = '22023';
  end if;

  select * into v_pessoa
    from public.pessoas
   where id = v_leitor.pessoa_id
     and municipio_id = public.bib_municipality_id(v_mun)
   for share;
  if not found then
    raise exception 'Pessoa vinculada ao leitor não encontrada neste município'
      using errcode = 'P0002';
  end if;
  if v_pessoa.situacao_cadastral is distinct from 'ativa' then
    raise exception 'A pessoa está com situação cadastral incompatível para empréstimo'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.bib_bloqueios b
     where b.municipio_id = v_mun and b.leitor_id = p_leitor_id and b.ativo
       and (b.fim is null or b.fim >= now())
  ) then
    raise exception 'O leitor possui bloqueio ativo' using errcode = '42501';
  end if;

  select count(*) into v_atrasado
    from public.bib_emprestimos e
   where e.municipio_id = v_mun and e.leitor_id = p_leitor_id
     and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
     and e.prazo_devolucao < current_date;
  if v_atrasado > 0 then
    raise exception 'O leitor possui empréstimos em atraso' using errcode = '22023';
  end if;

  select * into v_cfg
    from public.bib_configuracoes
   where municipio_id = v_mun and id = 1;

  -- O limite da configuração representa livros/exemplares, não cabeçalhos de
  -- empréstimo. Itens já devolvidos, inclusive devoluções parciais, não contam.
  select count(*) into v_ativo
    from public.bib_emprestimo_itens i
    join public.bib_emprestimos e
      on e.id = i.emprestimo_id and e.municipio_id = i.municipio_id
   where i.municipio_id = v_mun
     and e.municipio_id = v_mun
     and e.leitor_id = p_leitor_id
     and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
     and i.data_devolucao is null;
  if v_ativo + v_qtd > coalesce(v_cfg.limite_livros_por_leitor, 3) then
    raise exception 'O limite de exemplares em circulação do leitor seria ultrapassado'
      using errcode = '22023';
  end if;

  -- Locks em ordem de ID determinística evitam que duas chamadas simultâneas
  -- confirmem o mesmo exemplar e reduzem o risco de deadlock em lotes cruzados.
  perform ex.id
    from public.bib_exemplares ex
   where ex.id = any(p_exemplares)
   order by ex.id
   for update;
  get diagnostics v_exemplares_bloqueados = row_count;
  if v_exemplares_bloqueados <> v_qtd then
    raise exception 'Um ou mais exemplares não existem ou não estão disponíveis neste município'
      using errcode = '22023';
  end if;

  -- Revalidar todos os atributos depois de adquirir os locks.
  if exists (
    select 1
      from unnest(p_exemplares) as solicitado(exemplar_id)
      left join public.bib_exemplares ex on ex.id = solicitado.exemplar_id
     where ex.id is null
        or ex.municipio_id is distinct from v_mun
        or ex.ativo is not true
        or ex.situacao is distinct from 'DISPONIVEL'
  ) then
    raise exception 'Um ou mais exemplares não estão disponíveis para empréstimo'
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from unnest(p_exemplares) as selecionado(exemplar_id)
      join public.bib_exemplares ex on ex.id = selecionado.exemplar_id
      join public.bib_reservas r
        on r.livro_id = ex.livro_id and r.municipio_id = ex.municipio_id
     where r.municipio_id = v_mun
       and r.status in ('ATIVA', 'AGUARDANDO_RETIRADA')
       and r.leitor_id <> p_leitor_id
  ) then
    raise exception 'Há reserva ativa de outro leitor para uma das obras selecionadas'
      using errcode = '22023';
  end if;

  v_dias := least(
    greatest(coalesce(p_dias, v_cfg.prazo_padrao_dias, 14), 1),
    coalesce(v_cfg.prazo_maximo_dias, 30)
  );

  insert into public.bib_emprestimos (
    municipio_id, leitor_id, usuario_id, data_retirada,
    prazo_devolucao, status, renovacoes
  ) values (
    v_mun, p_leitor_id, app_private.current_user_id(), now(),
    current_date + v_dias, 'ABERTO', 0
  ) returning * into v_emprestimo;

  insert into public.bib_emprestimo_itens (municipio_id, emprestimo_id, exemplar_id)
  select v_mun, v_emprestimo.id, solicitado.exemplar_id
    from unnest(p_exemplares) as solicitado(exemplar_id)
   order by solicitado.exemplar_id;

  perform public.bib_registrar_auditoria(
    'EMPRESTIMO_REGISTRADO', 'EMPRESTIMO', v_emprestimo.id::text,
    jsonb_build_object(
      'leitor_id', p_leitor_id,
      'pessoa_id', v_leitor.pessoa_id,
      'exemplares', p_exemplares,
      'prazo', v_emprestimo.prazo_devolucao
    )
  );

  return to_jsonb(v_emprestimo) || jsonb_build_object('itens', v_qtd);
end;
$function$;

-- Defesa adicional para qualquer caminho de INSERT de item: só transicionar
-- um exemplar ativo, do mesmo município, que ainda esteja disponível.
create or replace function public.fn_bib_marcar_exemplar_emprestado()
returns trigger
language plpgsql
set search_path to 'pg_catalog', 'public', 'app_private', 'auth', 'storage'
as $function$
declare
  v_afetadas integer;
begin
  update public.bib_exemplares
     set situacao = 'EMPRESTADO',
         updated_at = now()
   where id = new.exemplar_id
     and municipio_id = new.municipio_id
     and ativo is true
     and situacao = 'DISPONIVEL';
  get diagnostics v_afetadas = row_count;
  if v_afetadas <> 1 then
    raise exception 'Exemplar não está disponível para empréstimo neste município'
      using errcode = '22023';
  end if;
  return new;
end;
$function$;

-- Integridade física: no máximo um item sem devolução por exemplar/município.
create unique index uq_bib_emprestimo_itens_exemplar_em_circulacao
  on public.bib_emprestimo_itens (municipio_id, exemplar_id)
  where data_devolucao is null;

comment on index public.uq_bib_emprestimo_itens_exemplar_em_circulacao is
  'Impede mais de um item de empréstimo ainda não devolvido para o mesmo exemplar no município.';

commit;
