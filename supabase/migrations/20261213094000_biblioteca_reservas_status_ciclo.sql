-- A implementação operacional usa estes estados intermediários/finais.
-- A constraint anterior não os contemplava e impedia liberar/retirar reservas.

begin;

alter table public.bib_reservas
  drop constraint if exists bib_reservas_status_check;

alter table public.bib_reservas
  add constraint bib_reservas_status_check
  check (status in ('ATIVA', 'AGUARDANDO_RETIRADA', 'RETIRADA', 'ATENDIDA', 'CANCELADA', 'EXPIRADA'));

commit;
