begin;

create or replace function app_private.bib_criar_leitor(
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
set search_path = pg_catalog, public, app_private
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

  v_pessoa_mun := app_private.bib_municipality_id(v_mun);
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

commit;
