begin;

-- A interface usa o wrapper, que valida bib_cultura_gestor(). A função legada
-- não deve ser invocável diretamente por anon/authenticated.
revoke execute on function public.bib_renovar_emprestimo(integer, integer)
  from public, anon;
grant execute on function public.bib_renovar_emprestimo(integer, integer)
  to authenticated;

revoke execute on function public.bib_renovar_emprestimo_legacy(integer, integer)
  from public, anon, authenticated;

commit;
