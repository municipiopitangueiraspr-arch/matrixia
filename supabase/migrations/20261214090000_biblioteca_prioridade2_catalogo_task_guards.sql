begin;

-- Fase 3: toda escrita do catálogo passa por contratos server-side.
-- A autorização granular por tarefa permanece desativada durante construção no ambiente de testes;
-- o guard atual da Biblioteca continua sendo a porta de entrada dos RPCs.

create or replace function public.bib_fase3_catalogo_guard()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
begin
  if auth.uid() is null then
    raise exception 'Autenticação obrigatória' using errcode = '42501';
  end if;
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
end;
$$;



create or replace function public.bib_fase3_catalogo_task_guard(p_task_id text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
begin
  perform public.bib_fase3_catalogo_guard();
  if public.municipal_governance_task_enforcement_active()
     and not public.municipal_user_has_task(p_task_id) then
    raise exception 'Tarefa de catalogação não concedida: %', p_task_id using errcode = '42501';
  end if;
end;
$$;

create or replace function public.bib_obter_prefixo_storage_biblioteca()
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
begin
  perform public.bib_fase3_catalogo_guard();
  return app_private.current_tenant_id()::text;
end;
$$;

create or replace function public.bib_salvar_livro(
  p_id integer default null,
  p_titulo text default null,
  p_subtitulo text default null,
  p_isbn text default null,
  p_editora_id integer default null,
  p_ano_publicacao integer default null,
  p_edicao text default null,
  p_idioma text default 'Português',
  p_numero_paginas integer default null,
  p_sinopse text default null,
  p_ativo boolean default true,
  p_autor_ids integer[] default '{}',
  p_categoria_ids integer[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_livro public.bib_livros;
  v_id integer;
  v_municipio uuid := app_private.current_municipio_id();
begin
  perform public.bib_fase3_catalogo_guard();
  if p_id is null then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.livros.cadastrar');
  else
    perform public.bib_fase3_catalogo_task_guard('biblioteca.livros.editar');
  end if;
  if coalesce(cardinality(p_autor_ids), 0) > 0 then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.livros.gerir_autores');
  end if;
  if coalesce(cardinality(p_categoria_ids), 0) > 0 then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.livros.gerir_categorias');
  end if;
  if nullif(btrim(coalesce(p_titulo, '')), '') is null then
    raise exception 'Informe o título do livro' using errcode = '22023';
  end if;
  if p_ano_publicacao is not null and (p_ano_publicacao < 0 or p_ano_publicacao > extract(year from current_date)::integer + 1) then
    raise exception 'Ano de publicação inválido' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.bib_livros(
      titulo, subtitulo, isbn, editora_id, ano_publicacao, edicao, idioma,
      numero_paginas, sinopse, ativo
    ) values (
      btrim(p_titulo), nullif(btrim(p_subtitulo), ''), nullif(btrim(p_isbn), ''),
      p_editora_id, p_ano_publicacao, nullif(btrim(p_edicao), ''),
      coalesce(nullif(btrim(p_idioma), ''), 'Português'), p_numero_paginas,
      nullif(btrim(p_sinopse), ''), coalesce(p_ativo, true)
    ) returning * into v_livro;
    v_id := v_livro.id;
  else
    update public.bib_livros
       set titulo = btrim(p_titulo),
           subtitulo = nullif(btrim(p_subtitulo), ''),
           isbn = nullif(btrim(p_isbn), ''),
           editora_id = p_editora_id,
           ano_publicacao = p_ano_publicacao,
           edicao = nullif(btrim(p_edicao), ''),
           idioma = coalesce(nullif(btrim(p_idioma), ''), 'Português'),
           numero_paginas = p_numero_paginas,
           sinopse = nullif(btrim(p_sinopse), ''),
           ativo = coalesce(p_ativo, true)
     where id = p_id and municipio_id = v_municipio
     returning * into v_livro;
    if not found then
      raise exception 'Livro não encontrado' using errcode = 'P0002';
    end if;
    v_id := p_id;
    delete from public.bib_livro_autores where livro_id = v_id and municipio_id = v_municipio;
    delete from public.bib_livro_categorias where livro_id = v_id and municipio_id = v_municipio;
  end if;

  insert into public.bib_livro_autores(livro_id, autor_id, ordem)
  select v_id, x.autor_id, x.ordem
    from unnest(coalesce(p_autor_ids, '{}')) with ordinality as x(autor_id, ordem)
   where x.autor_id is not null;
  insert into public.bib_livro_categorias(livro_id, categoria_id)
  select v_id, x.categoria_id
    from unnest(coalesce(p_categoria_ids, '{}')) as x(categoria_id)
   where x.categoria_id is not null;

  perform public.bib_registrar_auditoria(
    case when p_id is null then 'LIVRO_CRIADO' else 'LIVRO_ATUALIZADO' end,
    'LIVRO', v_id::text,
    jsonb_build_object('origem', 'rpc_fase3', 'autores', coalesce(p_autor_ids, '{}'), 'categorias', coalesce(p_categoria_ids, '{}'))
  );
  return to_jsonb(v_livro);
end;
$$;

create or replace function public.bib_salvar_autor(
  p_id integer default null, p_nome text default null, p_nacionalidade text default null, p_biografia text default null, p_ativo boolean default true
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_row public.bib_autores;
begin
  perform public.bib_fase3_catalogo_task_guard('biblioteca.autores.gerir');
  if nullif(btrim(coalesce(p_nome, '')), '') is null then raise exception 'Informe o nome do autor' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.bib_autores(nome, nacionalidade, biografia, ativo) values (btrim(p_nome), nullif(btrim(p_nacionalidade), ''), nullif(btrim(p_biografia), ''), coalesce(p_ativo, true)) returning * into v_row;
  else
    update public.bib_autores set nome=btrim(p_nome), nacionalidade=nullif(btrim(p_nacionalidade), ''), biografia=nullif(btrim(p_biografia), ''), ativo=coalesce(p_ativo, true)
     where id=p_id and municipio_id=app_private.current_municipio_id() returning * into v_row;
    if not found then raise exception 'Autor não encontrado' using errcode='P0002'; end if;
  end if;
  perform public.bib_registrar_auditoria(case when p_id is null then 'AUTOR_CRIADO' else 'AUTOR_ATUALIZADO' end, 'AUTOR', v_row.id::text, '{}'::jsonb);
  return to_jsonb(v_row);
end; $$;

create or replace function public.bib_salvar_editora(
  p_id integer default null, p_nome text default null, p_cidade text default null, p_uf text default null, p_ativo boolean default true
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_row public.bib_editoras;
begin
  perform public.bib_fase3_catalogo_task_guard('biblioteca.editoras.gerir');
  if nullif(btrim(coalesce(p_nome, '')), '') is null then raise exception 'Informe o nome da editora' using errcode='22023'; end if;
  if p_id is null then
    insert into public.bib_editoras(nome, cidade, uf, ativo) values (btrim(p_nome), nullif(btrim(p_cidade), ''), nullif(btrim(p_uf), ''), coalesce(p_ativo, true)) returning * into v_row;
  else
    update public.bib_editoras set nome=btrim(p_nome), cidade=nullif(btrim(p_cidade), ''), uf=nullif(btrim(p_uf), ''), ativo=coalesce(p_ativo, true)
     where id=p_id and municipio_id=app_private.current_municipio_id() returning * into v_row;
    if not found then raise exception 'Editora não encontrada' using errcode='P0002'; end if;
  end if;
  perform public.bib_registrar_auditoria(case when p_id is null then 'EDITORA_CRIADA' else 'EDITORA_ATUALIZADA' end, 'EDITORA', v_row.id::text, '{}'::jsonb);
  return to_jsonb(v_row);
end; $$;

create or replace function public.bib_salvar_categoria(
  p_id integer default null, p_nome text default null, p_descricao text default null, p_cor text default null, p_ativo boolean default true
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_row public.bib_categorias;
begin
  perform public.bib_fase3_catalogo_task_guard('biblioteca.categorias.gerir');
  if nullif(btrim(coalesce(p_nome, '')), '') is null then raise exception 'Informe o nome da categoria' using errcode='22023'; end if;
  if p_id is null then
    insert into public.bib_categorias(nome, descricao, cor, ativo) values (btrim(p_nome), nullif(btrim(p_descricao), ''), nullif(btrim(p_cor), ''), coalesce(p_ativo, true)) returning * into v_row;
  else
    update public.bib_categorias set nome=btrim(p_nome), descricao=nullif(btrim(p_descricao), ''), cor=nullif(btrim(p_cor), ''), ativo=coalesce(p_ativo, true)
     where id=p_id and municipio_id=app_private.current_municipio_id() returning * into v_row;
    if not found then raise exception 'Categoria não encontrada' using errcode='P0002'; end if;
  end if;
  perform public.bib_registrar_auditoria(case when p_id is null then 'CATEGORIA_CRIADA' else 'CATEGORIA_ATUALIZADA' end, 'CATEGORIA', v_row.id::text, '{}'::jsonb);
  return to_jsonb(v_row);
end; $$;

create or replace function public.bib_salvar_exemplar(
  p_id integer default null, p_codigo text default null, p_livro_id integer default null,
  p_estado_conservacao text default null, p_situacao text default 'DISPONIVEL', p_observacoes text default null,
  p_ativo boolean default true
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_row public.bib_exemplares;
begin
  perform public.bib_fase3_catalogo_task_guard('biblioteca.exemplares.gerir');
  if p_id is not null and p_situacao is not null then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.exemplares.alterar_situacao');
  end if;
  if nullif(btrim(coalesce(p_codigo, '')), '') is null or p_livro_id is null then raise exception 'Informe código e obra do exemplar' using errcode='22023'; end if;
  if not exists (select 1 from public.bib_livros where id=p_livro_id and municipio_id=app_private.current_municipio_id() and ativo) then raise exception 'Obra não encontrada ou inativa' using errcode='P0002'; end if;
  if p_id is null then
    insert into public.bib_exemplares(codigo, livro_id, estado_conservacao, situacao, observacoes, ativo)
    values (btrim(p_codigo), p_livro_id, nullif(btrim(p_estado_conservacao), ''), coalesce(nullif(btrim(p_situacao), ''), 'DISPONIVEL'), nullif(btrim(p_observacoes), ''), coalesce(p_ativo, true)) returning * into v_row;
  else
    update public.bib_exemplares set codigo=btrim(p_codigo), livro_id=p_livro_id, estado_conservacao=nullif(btrim(p_estado_conservacao), ''), situacao=coalesce(nullif(btrim(p_situacao), ''), situacao), observacoes=nullif(btrim(p_observacoes), ''), ativo=coalesce(p_ativo, true)
     where id=p_id and municipio_id=app_private.current_municipio_id() returning * into v_row;
    if not found then raise exception 'Exemplar não encontrado' using errcode='P0002'; end if;
  end if;
  perform public.bib_registrar_auditoria(case when p_id is null then 'EXEMPLAR_CRIADO' else 'EXEMPLAR_ATUALIZADO' end, 'EXEMPLAR', v_row.id::text, '{}'::jsonb);
  return to_jsonb(v_row);
end; $$;

create or replace function public.bib_alterar_status_catalogo(p_tabela text, p_id integer, p_ativo boolean)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, app_private as $$
declare v_count integer;
  v_table text := case p_tabela when 'livros' then 'bib_livros' when 'autores' then 'bib_autores' when 'editoras' then 'bib_editoras' when 'categorias' then 'bib_categorias' when 'exemplares' then 'bib_exemplares' else null end;
begin
  perform public.bib_fase3_catalogo_guard();
  if p_tabela = 'livros' then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.livros.alterar_status');
  elsif p_tabela = 'exemplares' then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.exemplares.gerir');
  elsif p_tabela = 'autores' then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.autores.gerir');
  elsif p_tabela = 'editoras' then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.editoras.gerir');
  elsif p_tabela = 'categorias' then
    perform public.bib_fase3_catalogo_task_guard('biblioteca.categorias.gerir');
  end if;
  if v_table is null then raise exception 'Tipo de catálogo inválido' using errcode='22023'; end if;
  execute format('update public.%I set ativo=$1 where id=$2 and municipio_id=app_private.current_municipio_id()', v_table) using coalesce(p_ativo, false), p_id;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Registro não encontrado' using errcode='P0002'; end if;
  perform public.bib_registrar_auditoria(case when p_ativo then 'CATALOGO_ATIVADO' else 'CATALOGO_INATIVADO' end, upper(v_table), p_id::text, '{}'::jsonb);
  return true;
end; $$;

revoke all on function public.bib_fase3_catalogo_guard() from public, anon;
revoke all on function public.bib_obter_prefixo_storage_biblioteca() from public, anon;
revoke all on function public.bib_salvar_livro(integer,text,text,text,integer,integer,text,text,integer,text,boolean,integer[],integer[]) from public, anon;
revoke all on function public.bib_salvar_autor(integer,text,text,text,boolean) from public, anon;
revoke all on function public.bib_salvar_editora(integer,text,text,text,boolean) from public, anon;
revoke all on function public.bib_salvar_categoria(integer,text,text,text,boolean) from public, anon;
revoke all on function public.bib_salvar_exemplar(integer,text,integer,text,text,text,boolean) from public, anon;
revoke all on function public.bib_alterar_status_catalogo(text,integer,boolean) from public, anon;
grant execute on function public.bib_salvar_livro(integer,text,text,text,integer,integer,text,text,integer,text,boolean,integer[],integer[]) to authenticated;
grant execute on function public.bib_obter_prefixo_storage_biblioteca() to authenticated;
grant execute on function public.bib_salvar_autor(integer,text,text,text,boolean) to authenticated;
grant execute on function public.bib_salvar_editora(integer,text,text,text,boolean) to authenticated;
grant execute on function public.bib_salvar_categoria(integer,text,text,text,boolean) to authenticated;
grant execute on function public.bib_salvar_exemplar(integer,text,integer,text,text,text,boolean) to authenticated;
grant execute on function public.bib_alterar_status_catalogo(text,integer,boolean) to authenticated;

-- O cliente não deve mais escrever nestas tabelas; RPCs SECURITY DEFINER são o único caminho.
revoke insert, update, delete, truncate on table
  public.bib_livros, public.bib_autores, public.bib_editoras, public.bib_categorias,
  public.bib_exemplares, public.bib_livro_autores, public.bib_livro_categorias
from public, anon, authenticated;

drop policy if exists write_biblioteca_bib_livros on public.bib_livros;
drop policy if exists write_biblioteca_bib_autores on public.bib_autores;
drop policy if exists write_biblioteca_bib_editoras on public.bib_editoras;
drop policy if exists write_biblioteca_bib_categorias on public.bib_categorias;
drop policy if exists write_biblioteca_bib_exemplares on public.bib_exemplares;
drop policy if exists write_biblioteca_bib_livro_autores on public.bib_livro_autores;
drop policy if exists write_biblioteca_bib_livro_categorias on public.bib_livro_categorias;


create or replace function public.bib_listar_catalogo(
  p_tabela text,
  p_limite integer default 1000,
  p_offset integer default 0
)
returns setof jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limite, 1000), 1000));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_task text;
begin
  v_task := case p_tabela
    when 'livros' then 'biblioteca.livros.consultar'
    when 'autores' then 'biblioteca.autores.gerir'
    when 'editoras' then 'biblioteca.editoras.gerir'
    when 'categorias' then 'biblioteca.categorias.gerir'
    when 'exemplares' then 'biblioteca.exemplares.consultar'
    when 'estantes' then 'biblioteca.localizacao.consultar'
    when 'prateleiras' then 'biblioteca.localizacao.consultar'
    when 'livro_autores' then 'biblioteca.livros.consultar'
    when 'livro_categorias' then 'biblioteca.livros.consultar'
    else null
  end;
  if v_task is null then
    raise exception 'Tipo de catálogo inválido' using errcode = '22023';
  end if;
  perform public.bib_fase3_catalogo_task_guard(v_task);

  if p_tabela = 'livros' then
    return query select to_jsonb(x) from public.bib_livros x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'autores' then
    return query select to_jsonb(x) from public.bib_autores x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'editoras' then
    return query select to_jsonb(x) from public.bib_editoras x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'categorias' then
    return query select to_jsonb(x) from public.bib_categorias x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'exemplares' then
    return query select to_jsonb(x) from public.bib_exemplares x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'estantes' then
    return query select to_jsonb(x) from public.bib_estantes x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'prateleiras' then
    return query select to_jsonb(x) from public.bib_prateleiras x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'livro_autores' then
    return query select to_jsonb(x) from public.bib_livro_autores x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  elsif p_tabela = 'livro_categorias' then
    return query select to_jsonb(x) from public.bib_livro_categorias x
      where x.municipio_id = app_private.current_municipio_id()
      order by x.id limit v_limit offset v_offset;
  end if;
end;
$$;

revoke all on function public.bib_fase3_catalogo_task_guard(text) from public, anon;
revoke all on function public.bib_listar_catalogo(text, integer, integer) from public, anon;
grant execute on function public.bib_fase3_catalogo_task_guard(text) to authenticated;
grant execute on function public.bib_listar_catalogo(text, integer, integer) to authenticated;

commit;
