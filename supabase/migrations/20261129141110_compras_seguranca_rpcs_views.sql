-- Central de Fluxos de Compras e Execução — endurecimento de permissões (29/11/2026)
--
-- Contexto: auditoria de segurança do projeto de homologação encontrou
--   1. view public.compras_vw_saldos_operacionais com SECURITY DEFINER, sem filtro de
--      município e com SELECT para anon/authenticated (vazamento entre municípios);
--   2. RPCs SECURITY DEFINER do módulo de compras/atas executáveis pelo papel anon
--      (herança do GRANT padrão do schema public).
--
-- Decisões:
--   * A view não é usada pelo frontend, nem por funções, nem por outras views; a fonte
--     canônica de saldo é public.vw_matrixia_atas_saude_itens (filtra por município).
--     Ela é removida.
--   * Toda função public.compras_*, public.gestao_atas_* e public.registrar_consumo_*
--     perde EXECUTE de PUBLIC e anon. Quem já podia executar como authenticated /
--     service_role continua podendo (nenhum GRANT novo é criado).
--   * Nenhuma regra de negócio é alterada: os gates internos (tenant, perfil, ação de
--     módulo) continuam sendo a segunda camada de defesa.

-- 1) View sem isolamento municipal ------------------------------------------------------
drop view if exists public.compras_vw_saldos_operacionais;

-- 2) Revogar EXECUTE de PUBLIC/anon nas funções do módulo ------------------------------
do $$
declare
  r record;
  v_auth boolean;
  v_service boolean;
begin
  for r in
    select p.oid, p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and (p.proname like 'compras\_%' escape '\'
         or p.proname like 'gestao\_atas\_%' escape '\'
         or p.proname like 'registrar\_consumo\_%' escape '\')
  loop
    v_auth := has_function_privilege('authenticated', r.oid, 'EXECUTE');
    v_service := has_function_privilege('service_role', r.oid, 'EXECUTE');

    execute format('revoke all on function %s from public, anon', r.sig);

    -- Preserva exatamente o que authenticated/service_role já tinham (o PUBLIC removido
    -- acima poderia ser a origem do privilégio).
    if v_auth then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
    if v_service then
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
  end loop;
end
$$;

-- 3) Guarda de regressão: a migration falha se sobrar função exposta ao anon -----------
do $$
declare
  v_expostas text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname)
    into v_expostas
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prokind = 'f'
     and (p.proname like 'compras\_%' escape '\'
       or p.proname like 'gestao\_atas\_%' escape '\'
       or p.proname like 'registrar\_consumo\_%' escape '\')
     and has_function_privilege('anon', p.oid, 'EXECUTE');

  if v_expostas is not null then
    raise exception 'Funções do módulo ainda executáveis por anon: %', v_expostas;
  end if;

  if to_regclass('public.compras_vw_saldos_operacionais') is not null then
    raise exception 'View compras_vw_saldos_operacionais não foi removida';
  end if;
end
$$;
