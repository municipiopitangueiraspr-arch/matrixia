-- Extend canonical clinical records; existing episodes and notes remain intact.
alter table public.health_encounter_details add column s05_documentation_required boolean not null default false;
alter table public.health_clinical_notes add column actor_id uuid references pu_entry.account(subject), add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_clinical_operations add column actor_id uuid references pu_entry.account(subject), add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_referral_sources add column clinical_reason text check(clinical_reason is null or length(btrim(clinical_reason)) between 3 and 2000), add column actor_id uuid references pu_entry.account(subject), add column assignment_id uuid references pu_journey_candidate.assignments(id);
create index health_referral_sources_encounter_s05 on public.health_referral_sources(source_encounter_id);
alter table public.health_clinical_notes add column attendance_kind text check(attendance_kind in ('scheduled','programmed','spontaneous','initial_listening','other')), add column final_conduct text;
