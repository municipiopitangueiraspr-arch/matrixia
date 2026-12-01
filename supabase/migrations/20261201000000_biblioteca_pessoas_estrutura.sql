-- Integração da Biblioteca Municipal ao cadastro compartilhado de Pessoas.
-- Modelo final: pessoas (identidade) -> bib_leitores (inscrição bibliotecária) -> circulação.
-- A instalação é municipal única; os dados existentes são fixtures sintéticas e podem ser descartados.
-- Migration forward: não altera o histórico já aplicado.

begin;

-- ---------------------------------------------------------------------------
-- 1. Funções auxiliares de identidade, município e privacidade
-- ---------------------------------------------------------------------------

-- Normalização simples de texto para busca (sem dependência de extensão).
create or replace function app_private.bib_normalizar_busca(p_value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select translate(
    lower(coalesce(p_value, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn'
  );
$$;

-- Mapeia o município operacional da Biblioteca (public.municipios) para o
-- município canônico do cadastro compartilhado (public.municipalities).
-- A correspondência é feita pelo slug/código estável, sem criar estrutura paralela.
create or replace function app_private.bib_municipality_id(p_municipio_id uuid)
returns uuid
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select m.id
    from public.municipios mu
    join public.municipalities m on lower(m.code) = lower(mu.slug)
   where mu.id = p_municipio_id
     and mu.ativo is true
   limit 1;
$$;

create or replace function app_private.bib_mascarar_cpf(p_valor text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case
           when length(regexp_replace(coalesce(p_valor, ''), '\D', '', 'g')) = 0 then null
           else '***.***.***-' || right(regexp_replace(p_valor, '\D', '', 'g'), 2)
         end;
$$;

create or replace function app_private.bib_cpf_valido(p_valor text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  c text := regexp_replace(coalesce(p_valor, ''), '\D', '', 'g');
  soma integer;
  digito integer;
  i integer;
begin
  if length(c) <> 11 or c ~ '^(\d)\1{10}$' then
    return false;
  end if;
  soma := 0;
  for i in 1..9 loop
    soma := soma + substr(c, i, 1)::integer * (11 - i);
  end loop;
  digito := 11 - (soma % 11);
  if digito >= 10 then digito := 0; end if;
  if digito <> substr(c, 10, 1)::integer then
    return false;
  end if;
  soma := 0;
  for i in 1..10 loop
    soma := soma + substr(c, i, 1)::integer * (12 - i);
  end loop;
  digito := 11 - (soma % 11);
  if digito >= 10 then digito := 0; end if;
  return digito = substr(c, 11, 1)::integer;
end;
$$;

-- Garante que a inscrição bibliotecária só aceite pessoa do mesmo município.
-- A FK simples não consegue expressar isso porque pessoas.municipio_id referencia
-- municipalities(id) e bib_leitores.municipio_id referencia municipios(id);
-- a validação explícita documenta e cobre essa diferença de cadastros.
create or replace function app_private.bib_validar_pessoa_leitor()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
begin
  if not exists (
    select 1
      from public.pessoas p
     where p.id = new.pessoa_id
       and p.municipio_id = app_private.bib_municipality_id(new.municipio_id)
  ) then
    raise exception 'A pessoa selecionada não pertence ao município da Biblioteca.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Limpeza das fixtures sintéticas de leitores (não há backfill de negócio)
-- ---------------------------------------------------------------------------

delete from public.bib_emprestimo_itens
 where emprestimo_id in (
   select e.id
     from public.bib_emprestimos e
    where e.leitor_id in (select l.id from public.bib_leitores l)
 );

delete from public.bib_emprestimos
 where leitor_id in (select l.id from public.bib_leitores);

delete from public.bib_reservas
 where leitor_id in (select l.id from public.bib_leitores);

delete from public.bib_bloqueios
 where leitor_id in (select l.id from public.bib_leitores);

delete from public.bib_documentos where entidade = 'LEITOR';
delete from public.bib_notificacoes where entidade = 'LEITOR';
delete from public.bib_leitores;

-- ---------------------------------------------------------------------------
-- 3. Nova estrutura de bib_leitores: inscrição bibliotecária ligada a Pessoas
-- ---------------------------------------------------------------------------

alter table public.bib_leitores
  add column if not exists pessoa_id uuid;

alter table public.bib_leitores
  drop constraint if exists bib_leitores_pessoa_id_fkey,
  drop constraint if exists bib_leitores_pessoa_id_key;

alter table public.bib_leitores
  add constraint bib_leitores_pessoa_id_fkey
    foreign key (pessoa_id) references public.pessoas(id) on delete restrict,
  add constraint bib_leitores_pessoa_id_key
    unique (pessoa_id);

alter table public.bib_leitores
  alter column pessoa_id set not null;

drop trigger if exists trg_bib_validar_pessoa_leitor on public.bib_leitores;
create trigger trg_bib_validar_pessoa_leitor
before insert or update of pessoa_id, municipio_id on public.bib_leitores
for each row execute function app_private.bib_validar_pessoa_leitor();

-- Dados de identidade passam a existir somente no cadastro compartilhado.
-- Contato e endereço permanecem na inscrição porque não há entidade compartilhada
-- de contato aprovada no esquema atual; são dados operacionais do atendimento.
alter table public.bib_leitores
  drop constraint if exists bib_leitores_cpf_key,
  drop constraint if exists bib_leitores_sexo_check;

drop index if exists public.idx_bib_leitores_cpf;
drop index if exists public.idx_bib_leitores_nome;

alter table public.bib_leitores
  drop column if exists nome,
  drop column if exists cpf,
  drop column if exists data_nascimento,
  drop column if exists sexo;

create index if not exists bib_leitores_pessoa_idx
  on public.bib_leitores (pessoa_id);

create index if not exists bib_leitores_municipio_status_idx
  on public.bib_leitores (municipio_id, status);

revoke all on public.bib_leitores from anon;

comment on column public.bib_leitores.pessoa_id is
  'Pessoa do cadastro compartilhado (public.pessoas). A inscrição bibliotecária mantém apenas dados do serviço.';

-- ---------------------------------------------------------------------------
-- 4. Views de circulação passam a resolver o nome na Pessoa
-- ---------------------------------------------------------------------------

drop view if exists public.vw_bib_circulacao_resumo;
drop view if exists public.vw_bib_circulacao_operacional;
drop view if exists public.vw_bib_bloqueios_ativos;
drop view if exists public.vw_bib_emprestimos_detalhados;
drop view if exists public.vw_bib_reservas_operacionais;

create view public.vw_bib_bloqueios_ativos as
select
  b.municipio_id,
  b.id as bloqueio_id,
  b.leitor_id,
  coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as leitor_nome,
  le.codigo_carteirinha,
  b.motivo,
  b.inicio,
  b.fim,
  b.ativo,
  b.criado_por,
  b.resolvido_por,
  b.resolvido_em,
  case
    when b.fim is not null and b.fim < current_date then 'EXPIRADO'::text
    when b.ativo then 'ATIVO'::text
    else 'INATIVO'::text
  end as situacao_operacional
from public.bib_bloqueios b
join public.bib_leitores le
  on le.id = b.leitor_id and le.municipio_id = b.municipio_id
join public.pessoas p on p.id = le.pessoa_id
where b.ativo;

create view public.vw_bib_circulacao_operacional as
select
  e.municipio_id,
  e.id as emprestimo_id,
  e.codigo as emprestimo_codigo,
  e.status as emprestimo_status,
  e.data_retirada,
  e.prazo_devolucao,
  e.renovacoes,
  e.observacoes as emprestimo_observacoes,
  ei.id as item_id,
  ei.exemplar_id,
  ei.data_devolucao,
  ei.estado_devolucao,
  ei.dias_atraso as dias_atraso_registrados,
  ei.observacoes as item_observacoes,
  le.id as leitor_id,
  coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as leitor_nome,
  le.codigo_carteirinha,
  le.tipo_leitor,
  le.status as leitor_status,
  ex.codigo as exemplar_codigo,
  ex.codigo_tombo,
  ex.codigo_barras,
  ex.situacao as exemplar_situacao,
  li.id as livro_id,
  li.titulo as livro_titulo,
  li.isbn,
  li.classificacao,
  case
    when ei.data_devolucao is not null then 'DEVOLVIDO'::text
    when e.prazo_devolucao < current_date then 'ATRASADO'::text
    when e.prazo_devolucao = current_date then 'VENCE_HOJE'::text
    when e.prazo_devolucao <= current_date + 3 then 'VENCE_EM_3_DIAS'::text
    else 'EM_DIA'::text
  end as situacao_prazo,
  case
    when ei.data_devolucao is not null then greatest(coalesce(ei.dias_atraso, 0), 0)
    else greatest(current_date - e.prazo_devolucao, 0)
  end as dias_atraso_atual,
  pr.numero as prateleira_numero,
  est.codigo as estante_codigo,
  est.setor as estante_setor
from public.bib_emprestimos e
join public.bib_emprestimo_itens ei
  on ei.emprestimo_id = e.id and ei.municipio_id = e.municipio_id
join public.bib_leitores le
  on le.id = e.leitor_id and le.municipio_id = e.municipio_id
join public.pessoas p on p.id = le.pessoa_id
join public.bib_exemplares ex
  on ex.id = ei.exemplar_id and ex.municipio_id = ei.municipio_id
join public.bib_livros li
  on li.id = ex.livro_id and li.municipio_id = ex.municipio_id
left join public.bib_prateleiras pr
  on pr.id = ex.prateleira_id and pr.municipio_id = ex.municipio_id
left join public.bib_estantes est
  on est.id = pr.estante_id and est.municipio_id = pr.municipio_id;

create view public.vw_bib_circulacao_resumo as
select
  count(*) filter (where situacao_prazo in ('EM_DIA', 'VENCE_EM_3_DIAS')) as itens_em_circulacao,
  count(*) filter (where situacao_prazo = 'VENCE_HOJE') as vencem_hoje,
  count(*) filter (where situacao_prazo = 'ATRASADO') as itens_atrasados,
  count(*) filter (where situacao_prazo = 'DEVOLVIDO') as itens_devolvidos,
  count(distinct leitor_id) filter (where situacao_prazo <> 'DEVOLVIDO') as leitores_com_emprestimo,
  count(distinct livro_id) filter (where situacao_prazo <> 'DEVOLVIDO') as obras_em_circulacao,
  current_date as referencia_em
from public.vw_bib_circulacao_operacional;

create view public.vw_bib_emprestimos_detalhados as
select
  e.id as emprestimo_id,
  e.codigo as emprestimo_codigo,
  e.status as emprestimo_status,
  e.data_retirada,
  e.prazo_devolucao,
  l.id as leitor_id,
  coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as leitor_nome,
  l.codigo_carteirinha,
  l.telefone as leitor_telefone,
  ei.id as item_id,
  ei.data_devolucao,
  ei.dias_atraso,
  ei.estado_devolucao,
  ex.id as exemplar_id,
  ex.codigo as exemplar_codigo,
  ex.situacao as exemplar_situacao,
  li.id as livro_id,
  li.titulo as livro_titulo,
  li.isbn,
  u.nome as atendente_nome,
  current_date - e.prazo_devolucao as dias_em_atraso_hoje
from public.bib_emprestimos e
join public.bib_leitores l on l.id = e.leitor_id
join public.pessoas p on p.id = l.pessoa_id
join public.usuarios u on u.id = e.usuario_id
join public.bib_emprestimo_itens ei on ei.emprestimo_id = e.id
join public.bib_exemplares ex on ex.id = ei.exemplar_id
join public.bib_livros li on li.id = ex.livro_id;

create view public.vw_bib_reservas_operacionais as
select
  r.municipio_id,
  r.id as reserva_id,
  r.livro_id,
  l.titulo as livro_titulo,
  l.isbn,
  r.leitor_id,
  coalesce(nullif(btrim(p.nome_social), ''), p.nome_completo) as leitor_nome,
  le.codigo_carteirinha,
  r.data_reserva,
  r.data_expiracao,
  r.status as reserva_status,
  r.observacoes,
  case
    when r.status in ('ATIVA', 'AGUARDANDO_RETIRADA') and r.data_expiracao is not null
      and r.data_expiracao < current_date then 'EXPIRADA'::character varying
    when r.status = 'ATIVA' and r.data_expiracao = current_date then 'EXPIRA_HOJE'::character varying
    when r.status = 'ATIVA' then 'ATIVA'::character varying
    else r.status
  end as situacao_operacional,
  case
    when r.status in ('ATIVA', 'AGUARDANDO_RETIRADA')
      then row_number() over (partition by r.municipio_id, r.livro_id order by r.data_reserva, r.id)
    else null::bigint
  end as posicao_fila,
  (
    select count(*)
      from public.bib_exemplares ex
     where ex.municipio_id = r.municipio_id
       and ex.livro_id = r.livro_id
       and ex.ativo
       and ex.situacao = 'DISPONIVEL'
  ) as exemplares_disponiveis,
  (
    select count(*)
      from public.bib_emprestimo_itens ei
      join public.bib_emprestimos emp
        on emp.id = ei.emprestimo_id and emp.municipio_id = ei.municipio_id
      join public.bib_exemplares ex
        on ex.id = ei.exemplar_id and ex.municipio_id = ei.municipio_id
     where emp.municipio_id = r.municipio_id
       and ex.livro_id = r.livro_id
       and ei.data_devolucao is null
       and emp.status in ('ABERTO', 'PARCIAL')
  ) as exemplares_em_circulacao
from public.bib_reservas r
join public.bib_livros l
  on l.id = r.livro_id and l.municipio_id = r.municipio_id
join public.bib_leitores le
  on le.id = r.leitor_id and le.municipio_id = r.municipio_id
join public.pessoas p on p.id = le.pessoa_id;

commit;
