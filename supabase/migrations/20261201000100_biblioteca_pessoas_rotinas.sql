begin;

-- ---------------------------------------------------------------------------
-- 5. Rotinas seguras da Biblioteca (SECURITY DEFINER com checagem explícita)
-- ---------------------------------------------------------------------------

create or replace function public.bib_listar_leitores()
returns table (
  id integer,
  pessoa_id uuid,
  codigo_carteirinha character varying,
  tipo_leitor character varying,
  status character varying,
  orgao_vinculo_id integer,
  observacoes text,
  usuario_cadastro_id integer,
  created_at timestamptz,
  updated_at timestamptz,
  nome text,
  nome_completo text,
  nome_social text,
  cpf text,
  data_nascimento date,
  sexo_codigo text,
  situacao_cadastral text,
  telefone character varying,
  email character varying,
  endereco text,
  numero character varying,
  complemento character varying,
  bairro character varying,
  cidade character varying,
  uf text,
  cep character varying
)
language plpgsql
security definer
set search_path = pg_catalog, public, app_private, extensions
as $$
declare
  v_mun uuid := app_private.current_municipio_id();
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null then
    raise exception 'Usuário sem município de atuação definido' using errcode = '42501';
  end if;

  return query
  select
    le.id,
    le.pessoa_id,
    le.codigo_carteirinha,
    le.tipo_leitor,
    le.status,
    le.orgao_vinculo_id,
    le.observacoes,
    le.usuario_cadastro_id,
    le.created_at,
    le.updated_at,
    coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as nome,
    p.nome_completo,
    p.nome_social,
    app_private.bib_mascarar_cpf(i.valor) as cpf,
    p.data_nascimento,
    p.sexo_codigo,
    p.situacao_cadastral,
    le.telefone,
    le.email,
    le.endereco,
    le.numero,
    le.complemento,
    le.bairro,
    le.cidade,
    le.uf::text,
    le.cep
  from public.bib_leitores le
  join public.pessoas p on p.id = le.pessoa_id
  left join lateral (
    select ii.valor
      from public.pessoa_identificadores ii
     where ii.pessoa_id = le.pessoa_id
       and ii.tipo = 'CPF'
       and ii.situacao = 'ativo'
     order by ii.created_at desc
     limit 1
  ) i on true
  where le.municipio_id = v_mun
  order by coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo);
end;
$$;

create or replace function public.bib_buscar_pessoas(
  p_termo text,
  p_limite integer default 20,
  p_offset integer default 0
)
returns table (
  pessoa_id uuid,
  nome_exibicao text,
  nome_completo text,
  nome_social text,
  data_nascimento date,
  cpf_mascarado text,
  leitor_id integer,
  codigo_carteirinha character varying,
  leitor_status character varying,
  tipo_leitor character varying,
  situacao_cadastral text,
  emprestimos_ativos integer,
  atrasados integer,
  bloqueio_ativo boolean,
  motivo_bloqueio text
)
language plpgsql
security definer
set search_path = pg_catalog, public, app_private, extensions
as $$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
  v_termo text := btrim(coalesce(p_termo, ''));
  v_digitos text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_hash text;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null then
    raise exception 'Usuário sem município de atuação definido' using errcode = '42501';
  end if;
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;
  if length(v_digitos) >= 6 then
    v_hash := encode(extensions.digest(v_digitos, 'sha256'), 'hex');
  end if;

  return query
  select
    p.id,
    coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo),
    p.nome_completo,
    p.nome_social,
    p.data_nascimento,
    app_private.bib_mascarar_cpf(i.valor),
    le.id,
    le.codigo_carteirinha,
    le.status,
    le.tipo_leitor,
    p.situacao_cadastral,
    coalesce((
      select count(*)::integer
        from public.bib_emprestimos e
       where e.municipio_id = v_mun
         and e.leitor_id = le.id
         and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
    ), 0),
    coalesce((
      select count(*)::integer
        from public.bib_emprestimos e
       where e.municipio_id = v_mun
         and e.leitor_id = le.id
         and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
         and e.prazo_devolucao < current_date
    ), 0),
    exists (
      select 1
        from public.bib_bloqueios b
       where b.municipio_id = v_mun
         and b.leitor_id = le.id
         and b.ativo
         and (b.fim is null or b.fim >= now())
    ),
    (
      select b.motivo
        from public.bib_bloqueios b
       where b.municipio_id = v_mun
         and b.leitor_id = le.id
         and b.ativo
         and (b.fim is null or b.fim >= now())
       order by b.inicio desc
       limit 1
    )
  from public.pessoas p
  left join lateral (
    select ii.valor, ii.valor_hash
      from public.pessoa_identificadores ii
     where ii.pessoa_id = p.id
       and ii.tipo = 'CPF'
       and ii.situacao = 'ativo'
     order by ii.created_at desc
     limit 1
  ) i on true
  left join public.bib_leitores le
    on le.pessoa_id = p.id and le.municipio_id = v_mun
  where p.municipio_id = v_pessoa_mun
    and p.situacao_cadastral <> 'duplicada'
    and (
      v_termo = ''
      or app_private.bib_normalizar_busca(p.nome_completo) like '%' || app_private.bib_normalizar_busca(v_termo) || '%'
      or app_private.bib_normalizar_busca(p.nome_social) like '%' || app_private.bib_normalizar_busca(v_termo) || '%'
      or (v_hash is not null and i.valor_hash = v_hash)
      or (v_termo <> '' and le.codigo_carteirinha ilike '%' || v_termo || '%')
    )
  order by app_private.bib_normalizar_busca(coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo))
  limit least(greatest(coalesce(p_limite, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.bib_criar_pessoa(
  p_nome_completo text,
  p_data_nascimento date,
  p_sexo_codigo text,
  p_cpf text default null,
  p_nome_social text default null,
  p_nome_mae text default null,
  p_raca_cor_codigo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private, extensions
as $$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
  v_nome text := btrim(coalesce(p_nome_completo, ''));
  v_social text := nullif(btrim(coalesce(p_nome_social, '')), '');
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_hash text;
  v_existente uuid;
  v_nome_existente text;
  v_pessoa public.pessoas;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null then
    raise exception 'Usuário sem município de atuação definido' using errcode = '42501';
  end if;
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;
  if length(v_nome) < 2 then
    raise exception 'Informe o nome completo da pessoa' using errcode = '22023';
  end if;
  if p_data_nascimento is null or p_data_nascimento > current_date then
    raise exception 'Informe uma data de nascimento válida' using errcode = '22023';
  end if;
  if upper(coalesce(p_sexo_codigo, '')) not in ('M', 'F', 'O') then
    raise exception 'Informe o sexo da pessoa (M, F ou O)' using errcode = '22023';
  end if;

  if v_cpf <> '' then
    if not app_private.bib_cpf_valido(v_cpf) then
      raise exception 'CPF inválido' using errcode = '22023';
    end if;
    v_hash := encode(extensions.digest(v_cpf, 'sha256'), 'hex');
    select p.id, coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo)
      into v_existente, v_nome_existente
      from public.pessoa_identificadores i
      join public.pessoas p on p.id = i.pessoa_id
     where i.tipo = 'CPF'
       and i.valor_hash = v_hash
       and i.situacao = 'ativo'
       and p.municipio_id = v_pessoa_mun
     limit 1;
    if v_existente is not null then
      return jsonb_build_object(
        'pessoa_id', v_existente,
        'nome', v_nome_existente,
        'cpf_mascarado', app_private.bib_mascarar_cpf(v_cpf),
        'existente', true
      );
    end if;
  end if;

  insert into public.pessoas (
    municipio_id, nome_completo, nome_social, data_nascimento,
    sexo_codigo, nome_mae, raca_cor_codigo, origem_cadastro
  ) values (
    v_pessoa_mun, v_nome, v_social, p_data_nascimento,
    upper(p_sexo_codigo), nullif(btrim(coalesce(p_nome_mae, '')), ''),
    nullif(btrim(coalesce(p_raca_cor_codigo, '')), ''), 'biblioteca'
  ) returning * into v_pessoa;

  if v_cpf <> '' then
    insert into public.pessoa_identificadores (
      pessoa_id, tipo, valor, valor_hash, fonte, situacao
    ) values (
      v_pessoa.id, 'CPF', v_cpf, v_hash, 'biblioteca', 'ativo'
    );
  end if;

  perform public.bib_registrar_auditoria(
    'PESSOA_CRIADA', 'PESSOA', v_pessoa.id::text,
    jsonb_build_object('origem', 'biblioteca', 'cpf_mascarado', app_private.bib_mascarar_cpf(v_cpf))
  );

  return jsonb_build_object(
    'pessoa_id', v_pessoa.id,
    'nome', coalesce(v_social, v_nome),
    'cpf_mascarado', app_private.bib_mascarar_cpf(v_cpf),
    'existente', false
  );
end;
$$;

create or replace function public.bib_criar_leitor(
  p_pessoa_id uuid,
  p_codigo_carteirinha text default null,
  p_tipo_leitor text default 'COMUNIDADE',
  p_status text default 'ATIVO',
  p_orgao_vinculo_id integer default null,
  p_observacoes text default null,
  p_telefone text default null,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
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
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  select * into v_pessoa
    from public.pessoas
   where id = p_pessoa_id and municipio_id = v_pessoa_mun;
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
$$;

create or replace function public.bib_registrar_emprestimo(
  p_leitor_id integer,
  p_exemplares integer[],
  p_dias integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_leitor public.bib_leitores;
  v_pessoa public.pessoas;
  v_cfg public.bib_configuracoes;
  v_dias integer;
  v_ativo integer;
  v_atrasado integer;
  v_qtd integer;
  v_emprestimo public.bib_emprestimos;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem acesso ao município da Biblioteca' using errcode = '42501';
  end if;
  if p_exemplares is null or array_length(p_exemplares, 1) is null then
    raise exception 'Selecione ao menos um exemplar disponível' using errcode = '22023';
  end if;
  v_qtd := array_length(p_exemplares, 1);
  if v_qtd <> (select count(distinct x) from unnest(p_exemplares) x) then
    raise exception 'Exemplar repetido na seleção' using errcode = '22023';
  end if;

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

  select * into v_pessoa from public.pessoas where id = v_leitor.pessoa_id;
  if v_pessoa.situacao_cadastral <> 'ativa' then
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

  select * into v_cfg from public.bib_configuracoes where municipio_id = v_mun and id = 1;
  select count(*) into v_ativo
    from public.bib_emprestimos e
   where e.municipio_id = v_mun and e.leitor_id = p_leitor_id
     and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO');
  if v_ativo + v_qtd > coalesce(v_cfg.limite_livros_por_leitor, 3) then
    raise exception 'O limite de empréstimos do leitor seria ultrapassado' using errcode = '22023';
  end if;

  if exists (
    select 1
      from unnest(p_exemplares) x
     where not exists (
       select 1 from public.bib_exemplares ex
        where ex.id = x and ex.municipio_id = v_mun
          and ex.ativo and ex.situacao = 'DISPONIVEL'
     )
  ) then
    raise exception 'Um ou mais exemplares não estão disponíveis para empréstimo'
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.bib_reservas r
      join public.bib_exemplares ex
        on ex.livro_id = r.livro_id and ex.municipio_id = r.municipio_id
     where r.municipio_id = v_mun
       and r.status in ('ATIVA', 'AGUARDANDO_RETIRADA')
       and r.leitor_id <> p_leitor_id
       and ex.id = any(p_exemplares)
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
  select v_mun, v_emprestimo.id, x from unnest(p_exemplares) x;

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
$$;

create or replace function public.bib_registrar_devolucao(
  p_emprestimo_id integer,
  p_itens integer[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_emprestimo public.bib_emprestimos;
  v_ids integer[];
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem acesso ao município da Biblioteca' using errcode = '42501';
  end if;

  select * into v_emprestimo
    from public.bib_emprestimos
   where id = p_emprestimo_id and municipio_id = v_mun
   for update;
  if not found then
    raise exception 'Empréstimo não encontrado neste município' using errcode = 'P0002';
  end if;
  if v_emprestimo.status in ('DEVOLVIDO', 'CANCELADO') then
    raise exception 'O empréstimo já está encerrado' using errcode = '22023';
  end if;

  select array_agg(i.id)
    into v_ids
    from public.bib_emprestimo_itens i
   where i.emprestimo_id = p_emprestimo_id
     and i.municipio_id = v_mun
     and i.data_devolucao is null
     and (p_itens is null or i.id = any(p_itens));

  if v_ids is null then
    raise exception 'Nenhum item pendente para devolução' using errcode = 'P0002';
  end if;

  update public.bib_emprestimo_itens
     set data_devolucao = now(), estado_devolucao = 'BOM'
   where id = any(v_ids);

  perform public.bib_registrar_auditoria(
    'DEVOLUCAO_REGISTRADA', 'EMPRESTIMO', p_emprestimo_id::text,
    jsonb_build_object('itens', v_ids)
  );

  return jsonb_build_object(
    'emprestimo_id', p_emprestimo_id,
    'itens_devolvidos', cardinality(v_ids)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Permissões das novas rotinas
-- ---------------------------------------------------------------------------

revoke all on function public.bib_listar_leitores() from public, anon;
revoke all on function public.bib_buscar_pessoas(text, integer, integer) from public, anon;
revoke all on function public.bib_criar_pessoa(text, date, text, text, text, text, text) from public, anon;
revoke all on function public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text) from public, anon;
revoke all on function public.bib_registrar_emprestimo(integer, integer[], integer) from public, anon;
revoke all on function public.bib_registrar_devolucao(integer, integer[]) from public, anon;

grant execute on function public.bib_listar_leitores() to authenticated;
grant execute on function public.bib_buscar_pessoas(text, integer, integer) to authenticated;
grant execute on function public.bib_criar_pessoa(text, date, text, text, text, text, text) to authenticated;
grant execute on function public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text) to authenticated;
grant execute on function public.bib_registrar_emprestimo(integer, integer[], integer) to authenticated;
grant execute on function public.bib_registrar_devolucao(integer, integer[]) to authenticated;

grant select on public.vw_bib_bloqueios_ativos,
                public.vw_bib_circulacao_operacional,
                public.vw_bib_circulacao_resumo,
                public.vw_bib_emprestimos_detalhados,
                public.vw_bib_reservas_operacionais
  to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Limpeza de estrutura duplicada comprovadamente sem consumidores
-- ---------------------------------------------------------------------------

-- A configuração canônica é public.bib_configuracoes (id=1 + municipio_id),
-- usada pelas funções bib_obter_configuracao/bib_salvar_configuracao e pelo
-- frontend. public.bib_configuracoes_municipais não é referenciada por views,
-- funções ou código e foi substituída por bib_configuracoes na evolução municipal.
drop table if exists public.bib_configuracoes_municipais;

commit;
