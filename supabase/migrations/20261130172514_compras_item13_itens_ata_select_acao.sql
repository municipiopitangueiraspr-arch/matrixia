-- Item 13 — corrigir a policy ampla de leitura de itens_ata.
-- A política antiga exigia apenas município ativo/usuário identificado e, por ser
-- permissiva, anulava na prática a condição de ação da policy granular.
-- A policy granular separada permanece preservada para a rota explícita
-- compras.visualizar; policies permissivas do PostgreSQL são combinadas por OR.

begin;

do $$
begin
  if to_regclass('public.itens_ata') is null then
    raise exception 'Tabela public.itens_ata não encontrada.';
  end if;
  if not exists (
    select 1 from pg_class c
    where c.oid = 'public.itens_ata'::regclass and c.relrowsecurity is true
  ) then
    raise exception 'RLS precisa permanecer habilitada em public.itens_ata.';
  end if;
end $$;

drop policy if exists itens_ata_select_authenticated on public.itens_ata;

create policy itens_ata_select_authenticated
on public.itens_ata
for select
to authenticated
using (
  app_private.has_municipio_access(municipio_id)
  and app_private.has_current_module_action('atas', 'visualizar', null::uuid)
);

comment on policy itens_ata_select_authenticated on public.itens_ata is
  'Exige acesso ao município e ação atas.visualizar. A policy granular itens_ata_granular_select continua sendo uma autorização alternativa explícita para atas.visualizar ou compras.visualizar.';

do $$
declare
  v_qual text;
begin
  select qual into v_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'itens_ata'
    and policyname = 'itens_ata_select_authenticated'
    and cmd = 'SELECT'
    and roles @> array['authenticated']::name[];

  if v_qual is null
     or position('has_municipio_access' in lower(v_qual)) = 0
     or position('has_current_module_action' in lower(v_qual)) = 0
     or position('atas' in lower(v_qual)) = 0
     or position('visualizar' in lower(v_qual)) = 0 then
    raise exception 'Regressão: itens_ata_select_authenticated não exige acesso municipal e atas.visualizar.';
  end if;

  if position('current_user_id' in lower(v_qual)) > 0 then
    raise exception 'Regressão: condição ampla de usuário identificado permaneceu na policy corrigida.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'itens_ata'
      and policyname = 'itens_ata_granular_select'
      and cmd = 'SELECT'
      and roles @> array['authenticated']::name[]
  ) then
    raise exception 'A policy granular de leitura explícita foi removida inesperadamente.';
  end if;
end $$;

commit;
