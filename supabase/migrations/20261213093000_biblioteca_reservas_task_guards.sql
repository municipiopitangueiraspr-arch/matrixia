-- Protege o ciclo de reservas com tarefas persistidas.
-- O gate continua desligado até os testes server-side e autorização explícita.

begin;

-- Preserva as implementações transacionais atuais para que os wrappers
-- compartilhem os contratos já consumidos pelo frontend e pelos jobs.
alter function public.bib_liberar_reserva(integer, integer)
  rename to bib_liberar_reserva_legacy;
alter function public.bib_processar_reservas(integer)
  rename to bib_processar_reservas_legacy;
alter function public.bib_expirar_reservas()
  rename to bib_expirar_reservas_legacy;
alter function public.bib_retirar_reserva(integer, integer, integer)
  rename to bib_retirar_reserva_legacy;

create or replace function public.bib_registrar_reserva(
  p_livro_id integer,
  p_leitor_id integer,
  p_observacoes text default null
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
     and not public.municipal_user_has_task('biblioteca.reservas.registrar') then
    raise exception 'Tarefa de registrar reserva não concedida' using errcode = '42501';
  end if;

  return public.bib_registrar_reserva_legacy(p_livro_id, p_leitor_id, p_observacoes);
end;
$function$;

create or replace function public.bib_cancelar_reserva(
  p_reserva_id integer,
  p_motivo text default null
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
     and not public.municipal_user_has_task('biblioteca.reservas.cancelar') then
    raise exception 'Tarefa de cancelar reserva não concedida' using errcode = '42501';
  end if;

  return public.bib_cancelar_reserva_legacy(p_reserva_id, p_motivo);
end;
$function$;

create or replace function public.bib_liberar_reserva(
  p_reserva_id integer,
  p_dias_retirada integer default 7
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
       public.municipal_user_has_task('biblioteca.reservas.liberar')
       or public.municipal_user_has_task('biblioteca.reservas.processar_fila')
     ) then
    raise exception 'Tarefa de liberar reserva não concedida' using errcode = '42501';
  end if;

  return public.bib_liberar_reserva_legacy(p_reserva_id, p_dias_retirada);
end;
$function$;

create or replace function public.bib_processar_reservas(
  p_dias_retirada integer default 7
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
     and not public.municipal_user_has_task('biblioteca.reservas.processar_fila') then
    raise exception 'Tarefa de processar fila de reservas não concedida' using errcode = '42501';
  end if;

  return public.bib_processar_reservas_legacy(p_dias_retirada);
end;
$function$;

create or replace function public.bib_expirar_reservas()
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
     and not public.municipal_user_has_task('biblioteca.reservas.expirar') then
    raise exception 'Tarefa de expirar reservas não concedida' using errcode = '42501';
  end if;

  return public.bib_expirar_reservas_legacy();
end;
$function$;

create or replace function public.bib_retirar_reserva(
  p_reserva_id integer,
  p_exemplar_id integer default null,
  p_dias integer default null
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
     and not public.municipal_user_has_task('biblioteca.reservas.registrar_retirada') then
    raise exception 'Tarefa de registrar retirada de reserva não concedida' using errcode = '42501';
  end if;

  return public.bib_retirar_reserva_legacy(p_reserva_id, p_exemplar_id, p_dias);
end;
$function$;

-- Nenhum caminho anônimo deve alcançar o ciclo de reservas, inclusive as
-- implementações legadas preservadas para uso somente por wrappers.
revoke all on function public.bib_registrar_reserva(integer, integer, text) from public, anon;
revoke all on function public.bib_cancelar_reserva(integer, text) from public, anon;
revoke all on function public.bib_liberar_reserva(integer, integer) from public, anon;
revoke all on function public.bib_processar_reservas(integer) from public, anon;
revoke all on function public.bib_expirar_reservas() from public, anon;
revoke all on function public.bib_retirar_reserva(integer, integer, integer) from public, anon;
revoke all on function public.bib_registrar_reserva_legacy(integer, integer, text) from public, anon, authenticated;
revoke all on function public.bib_cancelar_reserva_legacy(integer, text) from public, anon, authenticated;
revoke all on function public.bib_liberar_reserva_legacy(integer, integer) from public, anon, authenticated;
revoke all on function public.bib_processar_reservas_legacy(integer) from public, anon, authenticated;
revoke all on function public.bib_expirar_reservas_legacy() from public, anon, authenticated;
revoke all on function public.bib_retirar_reserva_legacy(integer, integer, integer) from public, anon, authenticated;

grant execute on function public.bib_registrar_reserva(integer, integer, text) to authenticated;
grant execute on function public.bib_cancelar_reserva(integer, text) to authenticated;
grant execute on function public.bib_liberar_reserva(integer, integer) to authenticated;
grant execute on function public.bib_processar_reservas(integer) to authenticated;
grant execute on function public.bib_expirar_reservas() to authenticated;
grant execute on function public.bib_retirar_reserva(integer, integer, integer) to authenticated;

commit;
