begin;

-- A antiga assinatura sem parâmetros devolvia o cadastro completo. Não há
-- consumidores ativos além do frontend já identificado; removê-la elimina o
-- caminho de descarga integral e as colunas pessoais/endereço desnecessárias.
drop function if exists public.bib_listar_leitores();

create function public.bib_listar_leitores(
  p_termo text default null,
  p_status text default null,
  p_limite integer default 25,
  p_offset integer default 0
)
returns table (
  id integer,
  nome_exibicao text,
  cpf_mascarado text,
  codigo_carteirinha character varying,
  tipo_leitor character varying,
  status character varying,
  situacao_cadastral text,
  telefone character varying,
  email character varying,
  exemplares_ativos integer,
  atrasados integer,
  bloqueio_ativo boolean,
  motivo_bloqueio text,
  limite_livros_por_leitor integer,
  total_count bigint
)
language plpgsql
security definer
set search_path = pg_catalog, public, app_private, extensions
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
  v_termo text := btrim(coalesce(p_termo, ''));
  v_normalizado text;
  v_digitos text;
  v_hash text;
  v_status text := nullif(upper(btrim(coalesce(p_status, ''))), '');
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;
  if v_offset > 100000 then
    raise exception 'Posição de paginação fora do limite permitido' using errcode = '22023';
  end if;
  if v_status is not null and v_status not in ('ATIVO', 'INATIVO', 'SUSPENSO') then
    raise exception 'Filtro de situação do leitor inválido' using errcode = '22023';
  end if;

  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;

  v_normalizado := app_private.bib_normalizar_busca(v_termo);
  v_digitos := regexp_replace(v_termo, '\D', '', 'g');
  if length(v_digitos) = 11 then
    v_hash := encode(extensions.digest(v_digitos, 'sha256'), 'hex');
  end if;

  return query
  with correspondencias as (
    select
      le.id,
      coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as nome_exibicao,
      app_private.bib_mascarar_cpf(i.valor) as cpf_mascarado,
      le.codigo_carteirinha,
      le.tipo_leitor,
      le.status,
      p.situacao_cadastral,
      le.telefone,
      le.email,
      coalesce((
        select count(*)::integer
          from public.bib_emprestimos e
          join public.bib_emprestimo_itens ei
            on ei.emprestimo_id = e.id and ei.municipio_id = e.municipio_id
         where e.municipio_id = v_mun
           and e.leitor_id = le.id
           and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
           and ei.data_devolucao is null
      ), 0) as exemplares_ativos,
      coalesce((
        select count(*)::integer
          from public.bib_emprestimos e
         where e.municipio_id = v_mun
           and e.leitor_id = le.id
           and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
           and e.prazo_devolucao < current_date
      ), 0) as atrasados,
      exists (
        select 1
          from public.bib_bloqueios b
         where b.municipio_id = v_mun
           and b.leitor_id = le.id
           and b.ativo
           and (b.fim is null or b.fim >= now())
      ) as bloqueio_ativo,
      (
        select b.motivo
          from public.bib_bloqueios b
         where b.municipio_id = v_mun
           and b.leitor_id = le.id
           and b.ativo
           and (b.fim is null or b.fim >= now())
         order by b.inicio desc
         limit 1
      ) as motivo_bloqueio,
      coalesce(cfg.limite_livros_por_leitor, 3)::integer as limite_livros_por_leitor
    from public.bib_leitores le
    join public.pessoas p
      on p.id = le.pessoa_id and p.municipio_id = v_pessoa_mun
    left join public.bib_configuracoes cfg
      on cfg.municipio_id = v_mun and cfg.id = 1
    left join lateral (
      select ii.valor, ii.valor_hash
        from public.pessoa_identificadores ii
       where ii.pessoa_id = p.id
         and ii.tipo = 'CPF'
         and ii.situacao = 'ativo'
       order by ii.created_at desc
       limit 1
    ) i on true
    where le.municipio_id = v_mun
      and (v_status is null or le.status = v_status)
      and (
        v_termo = ''
        or app_private.bib_normalizar_busca(p.nome_completo) like '%' || v_normalizado || '%'
        or app_private.bib_normalizar_busca(p.nome_social) like '%' || v_normalizado || '%'
        or coalesce(le.email, '') ilike '%' || v_termo || '%'
        or coalesce(le.codigo_carteirinha, '') ilike '%' || v_termo || '%'
        or (v_hash is not null and i.valor_hash = v_hash)
      )
  )
  select
    c.id,
    c.nome_exibicao,
    c.cpf_mascarado,
    c.codigo_carteirinha,
    c.tipo_leitor,
    c.status,
    c.situacao_cadastral,
    c.telefone,
    c.email,
    c.exemplares_ativos,
    c.atrasados,
    c.bloqueio_ativo,
    c.motivo_bloqueio,
    c.limite_livros_por_leitor,
    count(*) over ()
  from correspondencias c
  order by app_private.bib_normalizar_busca(c.nome_exibicao), c.id
  limit v_limite offset v_offset;
end;
$function$;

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
as $function$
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
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;
  if length(v_digitos) = 11 then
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
      select count(*)::integer from public.bib_emprestimos e
       where e.municipio_id = v_mun and e.leitor_id = le.id
         and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
    ), 0),
    coalesce((
      select count(*)::integer from public.bib_emprestimos e
       where e.municipio_id = v_mun and e.leitor_id = le.id
         and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
         and e.prazo_devolucao < current_date
    ), 0),
    exists (
      select 1 from public.bib_bloqueios b
       where b.municipio_id = v_mun and b.leitor_id = le.id and b.ativo
         and (b.fim is null or b.fim >= now())
    ),
    (
      select b.motivo from public.bib_bloqueios b
       where b.municipio_id = v_mun and b.leitor_id = le.id and b.ativo
         and (b.fim is null or b.fim >= now())
       order by b.inicio desc limit 1
    )
  from public.pessoas p
  left join lateral (
    select ii.valor, ii.valor_hash from public.pessoa_identificadores ii
     where ii.pessoa_id = p.id and ii.tipo = 'CPF' and ii.situacao = 'ativo'
     order by ii.created_at desc limit 1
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
$function$;

create function public.bib_resolver_nomes_leitores(p_leitor_ids integer[])
returns table (leitor_id integer, nome_exibicao text)
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_leitor_ids), 0) > 3000 then
    raise exception 'A consulta excede o limite de leitores por resolução' using errcode = '22023';
  end if;
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;

  return query
  select le.id,
         coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo)
    from (
      select distinct requested.leitor_id
        from unnest(coalesce(p_leitor_ids, array[]::integer[])) as requested(leitor_id)
       where requested.leitor_id is not null
    ) ids
    join public.bib_leitores le on le.id = ids.leitor_id and le.municipio_id = v_mun
    join public.pessoas p on p.id = le.pessoa_id and p.municipio_id = v_pessoa_mun
   order by le.id;
end;
$function$;

create function public.bib_detalhar_leitor(p_leitor_id integer)
returns table (
  id integer,
  pessoa_id uuid,
  nome text,
  cpf_mascarado text,
  data_nascimento date,
  codigo_carteirinha character varying,
  tipo_leitor character varying,
  status character varying,
  observacoes text,
  telefone character varying,
  email character varying,
  exemplares_ativos integer,
  atrasados integer,
  bloqueio_ativo boolean,
  motivo_bloqueio text,
  limite_livros_por_leitor integer
)
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_pessoa_mun uuid;
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;
  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
  if v_pessoa_mun is null then
    raise exception 'Município sem correspondência no cadastro compartilhado de Pessoas'
      using errcode = 'P0002';
  end if;

  return query
  select le.id,
         p.id,
         coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo),
         app_private.bib_mascarar_cpf(i.valor),
         p.data_nascimento,
         le.codigo_carteirinha,
         le.tipo_leitor,
         le.status,
         le.observacoes,
         le.telefone,
         le.email,
         coalesce((
           select count(*)::integer
             from public.bib_emprestimos e
             join public.bib_emprestimo_itens ei
               on ei.emprestimo_id = e.id and ei.municipio_id = e.municipio_id
            where e.municipio_id = v_mun and e.leitor_id = le.id
              and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
              and ei.data_devolucao is null
         ), 0),
         coalesce((
           select count(*)::integer
             from public.bib_emprestimos e
            where e.municipio_id = v_mun and e.leitor_id = le.id
              and e.status in ('ABERTO', 'PARCIAL', 'ATRASADO')
              and e.prazo_devolucao < current_date
         ), 0),
         exists (
           select 1 from public.bib_bloqueios b
            where b.municipio_id = v_mun and b.leitor_id = le.id and b.ativo
              and (b.fim is null or b.fim >= now())
         ),
         (
           select b.motivo from public.bib_bloqueios b
            where b.municipio_id = v_mun and b.leitor_id = le.id and b.ativo
              and (b.fim is null or b.fim >= now())
            order by b.inicio desc limit 1
         ),
         coalesce(cfg.limite_livros_por_leitor, 3)::integer
    from public.bib_leitores le
    join public.pessoas p
      on p.id = le.pessoa_id and p.municipio_id = v_pessoa_mun
    left join public.bib_configuracoes cfg
      on cfg.municipio_id = v_mun and cfg.id = 1
    left join lateral (
      select ii.valor
        from public.pessoa_identificadores ii
       where ii.pessoa_id = p.id
         and ii.tipo = 'CPF'
         and ii.situacao = 'ativo'
       order by ii.created_at desc
       limit 1
    ) i on true
   where le.id = p_leitor_id and le.municipio_id = v_mun;
end;
$function$;

create function public.bib_atualizar_leitor(
  p_leitor_id integer,
  p_codigo_carteirinha text,
  p_tipo_leitor text,
  p_status text,
  p_observacoes text,
  p_telefone text,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
  v_leitor public.bib_leitores;
  v_situacao_cadastral text;
  v_tipo text := upper(coalesce(p_tipo_leitor, 'COMUNIDADE'));
  v_status text := upper(coalesce(p_status, 'ATIVO'));
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;
  if v_status not in ('ATIVO', 'INATIVO', 'SUSPENSO') then
    raise exception 'Situação de leitor inválida' using errcode = '22023';
  end if;
  if v_tipo not in ('COMUNIDADE', 'ESTUDANTE', 'SERVIDOR', 'PROFESSOR') then
    raise exception 'Tipo de leitor inválido' using errcode = '22023';
  end if;

  select * into v_leitor
    from public.bib_leitores
   where id = p_leitor_id and municipio_id = v_mun
   for update;
  if not found then
    raise exception 'Leitor não encontrado neste município' using errcode = 'P0002';
  end if;

  select p.situacao_cadastral into v_situacao_cadastral
    from public.pessoas p
   where p.id = v_leitor.pessoa_id
     and p.municipio_id = app_private.bib_municipality_id(v_mun)
   for share;
  if not found then
    raise exception 'Pessoa vinculada ao leitor não encontrada neste município'
      using errcode = 'P0002';
  end if;
  if v_status = 'ATIVO' and v_situacao_cadastral is distinct from 'ativa' then
    raise exception 'Pessoa com situação cadastral incompatível para inscrição ativa na Biblioteca'
      using errcode = '22023';
  end if;

  update public.bib_leitores
     set codigo_carteirinha = nullif(btrim(coalesce(p_codigo_carteirinha, '')), ''),
         tipo_leitor = v_tipo,
         status = v_status,
         observacoes = nullif(btrim(coalesce(p_observacoes, '')), ''),
         telefone = nullif(btrim(coalesce(p_telefone, '')), ''),
         email = nullif(btrim(coalesce(p_email, '')), ''),
         updated_at = now()
   where id = v_leitor.id
     and municipio_id = v_mun
  returning * into v_leitor;

  perform public.bib_registrar_auditoria(
    'LEITOR_ATUALIZADO', 'LEITOR', v_leitor.id::text,
    jsonb_build_object('status', v_leitor.status, 'tipo_leitor', v_leitor.tipo_leitor,
                       'codigo_carteirinha', v_leitor.codigo_carteirinha)
  );

  return jsonb_build_object(
    'id', v_leitor.id,
    'codigo_carteirinha', v_leitor.codigo_carteirinha,
    'tipo_leitor', v_leitor.tipo_leitor,
    'status', v_leitor.status
  );
end;
$function$;

-- Revoke broad table DML even if a permissive RLS policy or a future grant is
-- introduced. Catalog edits remain on their existing, separate write paths.
revoke insert, update, delete, truncate on table public.bib_leitores
  from public, anon, authenticated;
drop policy if exists write_biblioteca_bib_leitores on public.bib_leitores;

revoke all on function public.bib_listar_leitores(text, text, integer, integer)
  from public, anon;
grant execute on function public.bib_listar_leitores(text, text, integer, integer)
  to authenticated, service_role;

revoke all on function public.bib_resolver_nomes_leitores(integer[])
  from public, anon;
grant execute on function public.bib_resolver_nomes_leitores(integer[])
  to authenticated, service_role;

revoke all on function public.bib_detalhar_leitor(integer)
  from public, anon;
grant execute on function public.bib_detalhar_leitor(integer)
  to authenticated, service_role;

revoke all on function public.bib_atualizar_leitor(integer, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.bib_atualizar_leitor(integer, text, text, text, text, text, text)
  to authenticated, service_role;

commit;
