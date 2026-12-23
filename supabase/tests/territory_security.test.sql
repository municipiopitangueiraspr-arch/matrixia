begin;

-- Extensão de teste instalada somente na sessão de teste; este arquivo não faz
-- parte das migrations e não é destinado a execução no projeto remoto de produção.
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, auth, pg_catalog;

select plan(26);

select ok(
  (select c.relrowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'census_map_dxf_entities'),
  'RLS permanece habilitado em entidades DXF'
);

select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'SELECT'), 'anon não lê entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'INSERT'), 'anon não insere entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'UPDATE'), 'anon não altera entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'DELETE'), 'anon não apaga entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'TRUNCATE'), 'anon não pode truncar entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'REFERENCES'), 'anon não cria referências a entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'TRIGGER'), 'anon não cria triggers em entidades DXF');
select ok(not has_table_privilege('anon', 'public.census_map_dxf_entities', 'MAINTAIN'), 'anon não recebe privilégio MAINTAIN');

select ok(has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'SELECT'), 'authenticated mantém leitura sujeita à policy RLS');
select ok(has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'INSERT'), 'authenticated mantém inserção sujeita à policy administrativa RLS');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'UPDATE'), 'authenticated não altera entidades DXF existentes diretamente');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'DELETE'), 'authenticated não apaga entidades DXF diretamente');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'TRUNCATE'), 'authenticated não pode truncar entidades DXF fora da RPC');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'REFERENCES'), 'authenticated não cria FKs sobre entidades DXF');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'TRIGGER'), 'authenticated não cria triggers em entidades DXF');
select ok(not has_table_privilege('authenticated', 'public.census_map_dxf_entities', 'MAINTAIN'), 'authenticated não recebe privilégio MAINTAIN');

select ok(
  exists (
    select 1 from pg_catalog.pg_policies p
     where p.schemaname = 'public' and p.tablename = 'census_map_dxf_entities'
       and p.policyname = 'census_map_dxf_entities_admin_manage' and p.cmd = 'ALL'
       and p.roles @> array['authenticated'::name]
       and p.qual = 'app_private.current_user_is_admin()'
       and p.with_check = 'app_private.current_user_is_admin()'
  ),
  'toda escrita autenticada continua exigindo a policy administrativa'
);
select ok(
  exists (
    select 1 from pg_catalog.pg_policies p
     where p.schemaname = 'public' and p.tablename = 'census_map_dxf_entities'
       and p.policyname = 'census_map_dxf_entities_select_accessible' and p.cmd = 'SELECT'
       and p.roles @> array['authenticated'::name]
  ),
  'a policy de leitura cartográfica autenticada permanece presente'
);

select ok(has_function_privilege('authenticated', 'public.census_map_publish_draft(uuid)', 'EXECUTE'), 'a RPC de publicação segue disponível para chamadas autenticadas, com guarda interna');
select ok(not has_function_privilege('anon', 'public.census_map_publish_draft(uuid)', 'EXECUTE'), 'anon não pode invocar a RPC de publicação');

select ok(has_function_privilege('authenticated', 'public.census_map_discard_draft(uuid)', 'EXECUTE'), 'a RPC de reinício de rascunho segue disponível para chamadas autenticadas, com guarda interna');
select ok(not has_function_privilege('anon', 'public.census_map_discard_draft(uuid)', 'EXECUTE'), 'anon não pode invocar a RPC de reinício de rascunho');

select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);
select throws_ok(
  'select public.census_map_publish_draft(''00000000-0000-0000-0000-000000000001''::uuid)',
  '42501',
  'Somente um administrador pode publicar uma versão do mapa.',
  'a RPC rejeita publicação sem identidade autenticada/autorizada antes de tocar em dados'
);
select throws_ok(
  'select public.census_map_discard_draft(''00000000-0000-0000-0000-000000000001''::uuid)',
  '42501',
  'Somente um administrador pode reiniciar o rascunho do mapa.',
  'a RPC de reinício rejeita descarte sem identidade autenticada/autorizada antes de tocar em dados'
);

select * from finish();
rollback;
