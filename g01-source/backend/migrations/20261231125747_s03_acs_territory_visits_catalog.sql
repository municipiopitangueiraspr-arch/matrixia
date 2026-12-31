-- The existing G03 roles already have SELECT on these organizational metadata columns.
-- Their workflows were denied by RLS with no policy. Only active organization,
-- only a ready authenticated actor bound by the existing G03 runtime.
-- No permissions are added for API clients, no write policy, no RLS relaxation.
create policy g03_active_secretariats_s03 on public.municipal_secretariats for select
 to g03_edge_writer,g03_edge_lookup,g03_edge_history
 using (active and pu_journey_candidate.pu_ready());
create policy g03_active_departments_s03 on public.municipal_departments for select
 to g03_edge_writer,g03_edge_lookup,g03_edge_history
 using (active and pu_journey_candidate.pu_ready());
create policy g03_active_units_s03 on public.municipal_service_units for select
 to g03_edge_writer,g03_edge_lookup,g03_edge_history
 using (active and pu_journey_candidate.pu_ready());
-- S03.1: visitas territoriais e agenda, sem novos cadastros de pessoa.
create table pu_entry.acs_visits (
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references pu_entry.account(subject),
 posting_id uuid not null references public.health_professional_postings(id),
 assignment_id uuid not null references pu_journey_candidate.assignments(id),
 map_version uuid not null references public.territory_map_versions(id),
 microarea_id uuid not null references public.territory_microareas(id),
 lot_id uuid not null references public.territory_lots(id),
 household_id uuid references public.territory_households(id),
 person_id uuid references public.person_master(id),
 visit_date date not null,
 modality text not null check(modality in ('PRESENCIAL','TELEFONE','COMUNICADO')),
 outcome text not null check(outcome in ('REALIZADA','AUSENTE','RECUSA','OUTRO')),
 purpose text not null check(purpose in ('RECONHECIMENTO','CADASTRO','ACOMPANHAMENTO','BUSCA_ATIVA','ORIENTACAO','OUTRO')),
 created_at timestamptz not null default now(),
 check(person_id is null or household_id is not null)
);
create index acs_visits_scope_s03 on pu_entry.acs_visits(actor,microarea_id,visit_date desc);
create table pu_entry.acs_returns (
 id uuid primary key default gen_random_uuid(),
 visit_id uuid not null unique references pu_entry.acs_visits(id),
 due_date date not null,
 revision bigint not null default 0,
 state text not null default 'PENDENTE' check(state in ('PENDENTE','CONCLUIDO','CANCELADO')),
 closing_visit uuid references pu_entry.acs_visits(id),
 check((state='CONCLUIDO')=(closing_visit is not null))
);
create index acs_returns_pending_s03 on pu_entry.acs_returns(due_date) where state='PENDENTE';
alter table pu_entry.acs_visits enable row level security;
alter table pu_entry.acs_returns enable row level security;
revoke all on pu_entry.acs_visits,pu_entry.acs_returns from public,anon,authenticated;
