-- Correção incremental da Prioridade 2: o catálogo municipal usa o helper
-- current_municipio_id(); current_tenant_id() não existe neste projeto.
create or replace function public.bib_obter_prefixo_storage_biblioteca()
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
begin
  perform public.bib_fase3_catalogo_guard();
  return app_private.current_municipio_id()::text;
end;
$$;

revoke all on function public.bib_obter_prefixo_storage_biblioteca() from public, anon;
grant execute on function public.bib_obter_prefixo_storage_biblioteca() to authenticated;
