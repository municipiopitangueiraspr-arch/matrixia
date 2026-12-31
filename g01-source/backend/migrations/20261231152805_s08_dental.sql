-- Preserve the existing canonical demands, appointments, encounters and clinic notes.
alter table public.health_services add constraint health_services_flow_s08 check(care_flow in ('consultation','vaccination','dental'));
alter table public.health_services drop constraint health_services_care_flow_check;
alter table public.health_episodes add constraint health_episodes_flow_s08 check(care_flow in ('consultation','vaccination','dental'));
alter table public.health_episodes drop constraint health_episodes_care_flow_check;
alter table public.health_rooms add constraint health_rooms_kind_s08 check(kind in ('triage','consultation','vaccination','procedure','other','dental'));
alter table public.health_rooms drop constraint health_rooms_kind_check;
alter table public.health_episode_calls add constraint health_episode_calls_stage_s08 check(call_stage in ('triage','consultation','vaccination','dental'));
alter table public.health_episode_calls drop constraint health_episode_calls_stage_s07;
-- Append-only odontological data associated with the existing encounter.
create table public.health_dental_assessments(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,
 encounter_id uuid not null references public.health_dental_details(encounter_id),
 revision_no integer not null check(revision_no>0),previous_id uuid,previous_revision integer,correction_reason text,
 consultation_kind text not null check(consultation_kind in ('first_programmatic','return','maintenance','not_applicable')),
 attendance_kind text not null check(attendance_kind in ('scheduled','initial_listening','same_day','urgent')),
 surveillance text[] not null check(cardinality(surveillance)>0 and surveillance <@ array['abscess','soft_tissue','toothache','cleft','fluorosis','trauma','none','not_assessed']::text[] and (not (surveillance && array['none','not_assessed']::text[]) or cardinality(surveillance)=1)),
 special_needs boolean,pregnant boolean,periodontal_note text,conduct text not null check(conduct in ('continue','completed','discharge_episode','refer','other')),
 return_due date,actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),recorded_at timestamptz not null default now(),
 unique(encounter_id,revision_no),unique(id,encounter_id,revision_no),
 foreign key(previous_id,encounter_id,previous_revision) references public.health_dental_assessments(id,encounter_id,revision_no),
 check((revision_no=1 and previous_id is null and previous_revision is null and correction_reason is null) or (revision_no>1 and previous_id is not null and previous_revision=revision_no-1 and length(btrim(correction_reason))>=3)),
 check(return_due is null or conduct='continue')
);
alter table public.health_dental_assessments enable row level security;
-- Existing canonical odontogram is one row per tooth, surface and recorded finding.
-- Add operational metadata only; retain all original columns, PK, FKs and checks.
alter table public.health_dental_findings add column id uuid not null default gen_random_uuid() unique,
 add column operation_key uuid,add column procedure_id uuid,
 add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),
 add column recorded_at timestamptz;
alter table public.health_dental_findings add constraint health_dental_operation_face_s08 unique(operation_key,surface_code);
alter table public.health_performed_procedures add constraint health_performed_procedures_encounter_s08 unique(id,encounter_id);
alter table public.health_dental_findings add constraint health_dental_procedure_link_s08 foreign key(procedure_id,encounter_id) references public.health_performed_procedures(id,encounter_id);
alter table public.health_dental_findings add constraint health_dental_event_metadata_s08 check(operation_key is null or (actor_id is not null and assignment_id is not null and recorded_at is not null));
-- Return request is the same canonical demand; planned date is not an appointment.
alter table public.health_demands add column requested_return_on date;
create table public.health_dental_returns(
 encounter_id uuid primary key references public.health_encounter_details(encounter_id),assessment_id uuid not null unique,
 assessment_revision integer not null,target_demand_id uuid not null unique references public.health_referral_sources(target_demand_id),
 foreign key(assessment_id,encounter_id,assessment_revision) references public.health_dental_assessments(id,encounter_id,revision_no)
);
alter table public.health_dental_returns enable row level security;
