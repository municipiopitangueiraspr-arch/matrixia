begin;

-- Entidades DXF são imutáveis no fluxo cliente depois da inserção no rascunho.
-- O cliente precisa apenas ler e inserir; publicar não atualiza esta tabela.
-- RLS e as policies existentes continuam sendo a autoridade para essas operações.
alter table public.census_map_dxf_entities enable row level security;

-- Revoga privilégios de anon/PUBLIC e remove UPDATE/DELETE/TRUNCATE/MAINTAIN
-- e demais privilégios de tabela de authenticated. TRUNCATE e MAINTAIN não são
-- limitados por RLS. Não revoga as grants diretas de service_role ou postgres.
revoke all privileges on table public.census_map_dxf_entities from public, anon, authenticated;

-- O preparador DXF lê entidades e as insere em lotes; a policy admin_manage
-- existente limita INSERT a perfis administrativos. service_role não é alterado.
grant select, insert on table public.census_map_dxf_entities to authenticated;

-- Falhar de forma explícita se o schema remoto não tiver as proteções que esta
-- migration pressupõe. Nenhuma linha ou relação é tocada.
do $$
declare
  v_role name;
  v_privilege text;
  v_expected boolean;
begin
  if not exists (
    select 1
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = 'census_map_dxf_entities'
       and c.relrowsecurity is true
  ) then
    raise exception 'RLS não está habilitado em public.census_map_dxf_entities';
  end if;

  if not exists (
    select 1
      from pg_catalog.pg_policies p
     where p.schemaname = 'public'
       and p.tablename = 'census_map_dxf_entities'
       and p.policyname = 'census_map_dxf_entities_admin_manage'
       and p.cmd = 'ALL'
       and p.roles @> array['authenticated'::name]
       and p.qual = 'app_private.current_user_is_admin()'
       and p.with_check = 'app_private.current_user_is_admin()'
  ) then
    raise exception 'A policy administrativa esperada para entidades DXF não foi encontrada';
  end if;

  if not exists (
    select 1
      from pg_catalog.pg_policies p
     where p.schemaname = 'public'
       and p.tablename = 'census_map_dxf_entities'
       and p.policyname = 'census_map_dxf_entities_select_accessible'
       and p.cmd = 'SELECT'
       and p.roles @> array['authenticated'::name]
  ) then
    raise exception 'A policy de leitura autenticada esperada para entidades DXF não foi encontrada';
  end if;

  foreach v_role in array array['anon'::name, 'authenticated'::name] loop
    foreach v_privilege in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'] loop
      v_expected := (v_role = 'authenticated' and v_privilege in ('SELECT', 'INSERT'));
      if has_table_privilege(v_role, 'public.census_map_dxf_entities', v_privilege) is distinct from v_expected then
        raise exception 'Privilégio inesperado: role %, privilege %, esperado %', v_role, v_privilege, v_expected;
      end if;
    end loop;
  end loop;
end;
$$;

commit;
