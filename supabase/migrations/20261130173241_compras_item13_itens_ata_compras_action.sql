-- Separa as autorizações dos módulos que podem consultar itens de ata.
-- A policy de Atas cobre atas.visualizar; esta policy cobre somente compras.visualizar.
-- Como policies permissivas são combinadas por OR, cada módulo mantém seu próprio caminho autorizado.
begin;

do $migration$
declare
  v_rls_enabled boolean;
  v_compras_qual text;
  v_atas_qual text;
begin
  select c.relrowsecurity
    into v_rls_enabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'itens_ata';

  if coalesce(v_rls_enabled, false) is not true then
    raise exception 'Pré-condição: RLS precisa permanecer ativa em public.itens_ata.';
  end if;

  select qual into v_compras_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'itens_ata'
    and policyname = 'itens_ata_granular_select'
    and cmd = 'SELECT'
    and roles @> array['authenticated']::name[];

  if v_compras_qual is null
     or position('has_municipio_access' in lower(v_compras_qual)) = 0
     or position('atas' in lower(v_compras_qual)) = 0
     or position('compras' in lower(v_compras_qual)) = 0 then
    raise exception 'Pré-condição: policy granular atual não corresponde à regra Atas OU Compras revisada.';
  end if;

  select qual into v_atas_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'itens_ata'
    and policyname = 'itens_ata_select_authenticated'
    and cmd = 'SELECT'
    and roles @> array['authenticated']::name[];

  if v_atas_qual is null
     or position('has_municipio_access' in lower(v_atas_qual)) = 0
     or position('atas' in lower(v_atas_qual)) = 0 then
    raise exception 'Pré-condição: policy itens_ata_select_authenticated não conserva o gate Atas esperado.';
  end if;

  if not exists (
    select 1
    from public.modulos_sistema m
    join public.modulos_acoes_catalogo a on a.modulo = m.nome
    where m.nome = 'compras'
      and m.ativo is true
      and a.acao = 'visualizar'
      and a.ativo is true
  ) then
    raise exception 'Pré-condição: ação compras.visualizar não está ativa no catálogo.';
  end if;
end
$migration$;

drop policy itens_ata_granular_select on public.itens_ata;

create policy itens_ata_granular_select
  on public.itens_ata
  as permissive
  for select
  to authenticated
  using (
    app_private.has_municipio_access(municipio_id)
    and app_private.has_current_module_action('compras'::text, 'visualizar'::text, null::uuid)
  );

comment on policy itens_ata_granular_select on public.itens_ata is
  'Exige acesso ao município e a ação compras.visualizar. A autorização atas.visualizar é tratada separadamente por itens_ata_select_authenticated.';

do $verification$
declare
  v_rls_enabled boolean;
  v_compras_qual text;
  v_atas_qual text;
begin
  select c.relrowsecurity
    into v_rls_enabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'itens_ata';

  select qual into v_compras_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'itens_ata'
    and policyname = 'itens_ata_granular_select'
    and cmd = 'SELECT'
    and roles @> array['authenticated']::name[];

  select qual into v_atas_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'itens_ata'
    and policyname = 'itens_ata_select_authenticated'
    and cmd = 'SELECT'
    and roles @> array['authenticated']::name[];

  if coalesce(v_rls_enabled, false) is not true
     or v_compras_qual is null
     or position('has_municipio_access' in lower(v_compras_qual)) = 0
     or position('compras' in lower(v_compras_qual)) = 0
     or position('visualizar' in lower(v_compras_qual)) = 0
     or position('atas' in lower(v_compras_qual)) > 0 then
    raise exception 'Regressão: policy granular precisa exigir somente municipio_access e compras.visualizar.';
  end if;

  if v_atas_qual is null
     or position('has_municipio_access' in lower(v_atas_qual)) = 0
     or position('atas' in lower(v_atas_qual)) = 0
     or position('visualizar' in lower(v_atas_qual)) = 0
     or position('compras' in lower(v_atas_qual)) > 0 then
    raise exception 'Regressão: policy de Atas precisa continuar exigindo municipio_access e atas.visualizar.';
  end if;
end
$verification$;

commit;
