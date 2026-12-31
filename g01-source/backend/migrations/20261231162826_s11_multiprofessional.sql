-- Extend canonical encounter flows; existing records and policies remain intact.
alter table public.health_services add constraint health_services_flow_s11 check(care_flow in ('consultation','vaccination','dental','exam','regulation','psychology','physiotherapy','nutrition'));
alter table public.health_services drop constraint health_services_flow_s09;
alter table public.health_episodes add constraint health_episodes_flow_s11 check(care_flow in ('consultation','vaccination','dental','psychology','physiotherapy','nutrition'));
alter table public.health_episodes drop constraint health_episodes_flow_s08;
alter table public.health_rooms add constraint health_rooms_kind_s11 check(kind in ('triage','consultation','vaccination','procedure','other','dental','psychology','physiotherapy','nutrition'));
alter table public.health_rooms drop constraint health_rooms_kind_s08;
alter table public.health_episode_calls add constraint health_episode_calls_stage_s11 check(call_stage in ('triage','consultation','vaccination','dental','psychology','physiotherapy','nutrition'));
alter table public.health_episode_calls drop constraint health_episode_calls_stage_s08;
alter table public.health_care_plans add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column posting_id uuid references public.health_professional_postings(id),add column practice_kind text check(practice_kind in ('psychology','physiotherapy','nutrition'));
alter table public.health_care_plans add constraint health_care_plan_practice_s11 foreign key(origin_encounter_id,practice_kind) references public.health_encounter_details(encounter_id,practice_kind);
alter table public.health_care_plans add constraint health_care_plan_author_s11 check(practice_kind is null or (actor_id is not null and assignment_id is not null and posting_id is not null));
create unique index health_care_plan_origin_s11 on public.health_care_plans(origin_encounter_id) where practice_kind is not null;
alter table public.health_care_plan_events add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column sequence_no integer check(sequence_no>0);
alter table public.health_care_plan_events add constraint health_care_plan_event_author_s11 check(sequence_no is null or (actor_id is not null and assignment_id is not null));
create unique index health_care_plan_events_sequence_s11 on public.health_care_plan_events(plan_id,sequence_no) where sequence_no is not null;
alter table public.health_rehab_observations add column operation_key uuid unique,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column recorded_at timestamptz;
create table public.health_nutrition_measurements(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,encounter_id uuid not null,
 practice_kind text not null default 'nutrition' check(practice_kind='nutrition'),weight_kg numeric check(weight_kg>0 and weight_kg not in ('NaN','Infinity','-Infinity')),height_cm numeric check(height_cm>0 and height_cm not in ('NaN','Infinity','-Infinity')),
 method_label text not null check(length(btrim(method_label))>0),recorded_at timestamptz not null default now(),actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),
 foreign key(encounter_id,practice_kind) references public.health_encounter_details(encounter_id,practice_kind),check(weight_kg is not null or height_cm is not null)
);
alter table public.health_nutrition_measurements enable row level security;
create table public.health_multiprofessional_returns(
 encounter_id uuid primary key,episode_id uuid not null,demand_id uuid not null,person_id uuid not null,practice_kind text not null check(practice_kind in ('psychology','physiotherapy','nutrition')),
 plan_id uuid,return_due date not null,note text not null check(length(btrim(note))>0),actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),operation_key uuid not null unique,target_demand_id uuid unique,
 foreign key(encounter_id,practice_kind) references public.health_encounter_details(encounter_id,practice_kind),foreign key(encounter_id,episode_id) references public.health_encounters(id,episode_id),foreign key(episode_id,demand_id) references public.health_episodes(id,demand_id),foreign key(demand_id,person_id) references public.health_demands(id,person_id),foreign key(plan_id,person_id) references public.health_care_plans(id,person_id),foreign key(target_demand_id,person_id) references public.health_demands(id,person_id),check(target_demand_id is null or target_demand_id<>demand_id)
);
alter table public.health_multiprofessional_returns enable row level security;
