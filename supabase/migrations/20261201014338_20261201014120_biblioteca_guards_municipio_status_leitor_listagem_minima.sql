begin;

-- Retira as implementações privilegiadas da API pública. Os wrappers abaixo
-- mantêm as assinaturas usadas pelo frontend, exigindo o município autorizado.
alter function public.bib_criar_pessoa(text, date, text, text, text, text, text)
  set schema app_private;
alter function public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text)
  set schema app_private;

revoke all on function app_private.bib_criar_pessoa(text, date, text, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function app_private.bib_criar_leitor(uuid, text, text, text, integer, text, text, text)
  from public, anon, authenticated, service_role;

create function public.bib_criar_pessoa(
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
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;

  return app_private.bib_criar_pessoa(
    p_nome_completo, p_data_nascimento, p_sexo_codigo, p_cpf,
    p_nome_social, p_nome_mae, p_raca_cor_codigo
  );
end;
$function$;

create function public.bib_criar_leitor(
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
as $function$
declare
  v_mun uuid := app_private.current_municipio_id();
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;
  if v_mun is null or not app_private.has_municipio_access(v_mun) then
    raise exception 'Usuário sem município autorizado para a Biblioteca' using errcode = '42501';
  end if;

  return app_private.bib_criar_leitor(
    p_pessoa_id, p_codigo_carteirinha, p_tipo_leitor, p_status,
    p_orgao_vinculo_id, p_observacoes, p_telefone, p_email
  );
end;
$function$;

-- Reduz o contrato da listagem àquilo que a tabela consome; informações de
-- circulação, bloqueios, situação cadastral e limites ficam fora da carga em lote.
drop function public.bib_listar_leitores(text, text, integer, integer);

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
  telefone character varying,
  email character varying,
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
      le.telefone,
      le.email
    from public.bib_leitores le
    join public.pessoas p
      on p.id = le.pessoa_id and p.municipio_id = v_pessoa_mun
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
    c.telefone,
    c.email,
    count(*) over ()
  from correspondencias c
  order by app_private.bib_normalizar_busca(c.nome_exibicao), c.id
  limit v_limite offset v_offset;
end;
$function$;

-- Status é alterado sem reenviar campos de cadastro possivelmente obsoletos.
create function public.bib_alterar_status_leitor(
  p_leitor_id integer,
  p_status text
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
  v_status text := upper(btrim(coalesce(p_status, '')));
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
     set status = v_status,
         updated_at = now()
   where id = v_leitor.id
     and municipio_id = v_mun
  returning * into v_leitor;

  perform public.bib_registrar_auditoria(
    'LEITOR_ATUALIZADO', 'LEITOR', v_leitor.id::text,
    jsonb_build_object('status', v_leitor.status)
  );

  return jsonb_build_object('id', v_leitor.id, 'status', v_leitor.status);
end;
$function$;

revoke insert, update, delete, truncate on table public.bib_leitores
  from public, anon, authenticated;
drop policy if exists write_biblioteca_bib_leitores on public.bib_leitores;

revoke all on function public.bib_criar_pessoa(text, date, text, text, text, text, text)
  from public, anon;
revoke all on function public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text)
  from public, anon;
revoke all on function public.bib_listar_leitores(text, text, integer, integer)
  from public, anon;
revoke all on function public.bib_alterar_status_leitor(integer, text)
  from public, anon;

grant execute on function public.bib_criar_pessoa(text, date, text, text, text, text, text)
  to authenticated, service_role;
grant execute on function public.bib_criar_leitor(uuid, text, text, text, integer, text, text, text)
  to authenticated, service_role;
grant execute on function public.bib_listar_leitores(text, text, integer, integer)
  to authenticated, service_role;
grant execute on function public.bib_alterar_status_leitor(integer, text)
  to authenticated, service_role;

commit;
