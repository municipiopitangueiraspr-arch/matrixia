-- Additive metadata to canonical UBS tables. No new queue, agenda or patient table.
alter table public.health_demands add column receiving_unit_id uuid references public.health_units(unit_id);
alter table public.health_demand_events add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_episode_calls add column caller_subject uuid references pu_entry.account(subject),add column caller_posting_id uuid references public.health_professional_postings(id),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column call_stage text check(call_stage in ('triage','consultation'));
alter table public.health_ubs_flow_operations add column actor_id uuid references pu_entry.account(subject),add column posting_id uuid references public.health_professional_postings(id),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_ubs_schedule_operations add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
create index health_demands_routed_unit_s04 on public.health_demands(routed_department_code,receiving_unit_id,requested_at);
create index health_episode_calls_recent_s04 on public.health_episode_calls(unit_id,called_at desc);
-- Existing generated civil_day and internal sequence remain unchanged. The numeric
-- sequence is never displayed as a patient ticket. The application uses the
-- municipality's configured timezone and refuses a mismatch with the installed
-- canonical America/Sao_Paulo constraint until a reviewed timezone migration.
