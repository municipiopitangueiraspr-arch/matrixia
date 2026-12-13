-- A retirada de reserva cria um empréstimo na mesma transação.
-- A tarefa de retirada autoriza essa chamada composta sem exigir uma
-- concessão adicional de empréstimo.

begin;

create or replace function public.bib_registrar_emprestimo(
  p_leitor_id integer,
  p_exemplares integer[],
  p_dias integer
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'app_private'
as $function$
begin
  if not app_private.bib_cultura_gestor() then
    raise exception 'Sem permissão para a Biblioteca' using errcode = '42501';
  end if;

  if public.municipal_governance_task_enforcement_active()
     and not (
       public.municipal_user_has_task('biblioteca.circulacao.registrar_emprestimo')
       or public.municipal_user_has_task('biblioteca.reservas.registrar_retirada')
     ) then
    raise exception 'Tarefa de registrar empréstimo não concedida' using errcode = '42501';
  end if;

  return public.bib_registrar_emprestimo_legacy(p_leitor_id, p_exemplares, p_dias);
end;
$function$;

revoke all on function public.bib_registrar_emprestimo(integer, integer[], integer) from public, anon;
grant execute on function public.bib_registrar_emprestimo(integer, integer[], integer) to authenticated;

commit;
