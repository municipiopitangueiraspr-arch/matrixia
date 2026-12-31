-- R05: a separate dated addendum augments a closed encounter; historical SOAP/acts are not rewritten.
-- The table stays in the private operational schema; access is mediated by the already scoped UBS runtime.
create table pu_entry.health_clinical_addenda(
 id uuid primary key default gen_random_uuid(),
 operation_key uuid not null unique,
 encounter_id uuid not null references public.health_encounter_details(encounter_id),
 source_note_id uuid not null,
 source_revision_no integer not null check(source_revision_no>0),
 sequence_no integer not null check(sequence_no>0),
 reason text not null check(length(btrim(reason)) between 3 and 500),
 addition text not null check(length(btrim(addition)) between 3 and 4000),
 actor_id uuid not null references pu_entry.account(subject),
 assignment_id uuid not null references pu_journey_candidate.assignments(id),
 posting_id uuid not null references public.health_professional_postings(id),
 recorded_at timestamptz not null default now(),
 foreign key(source_note_id,encounter_id,source_revision_no) references public.health_clinical_notes(id,encounter_id,revision_no),
 unique(encounter_id,sequence_no)
);
alter table pu_entry.health_clinical_addenda enable row level security;

-- No update/delete route: preserve each append under the database as well.
create function pu_entry.reject_clinical_addendum_change() returns trigger
language plpgsql set search_path = ''
as $$ begin
 raise exception 'Histórico de adendos é somente de acréscimo.' using errcode='55000';
end; $$;
create trigger health_clinical_addenda_append_only
before update or delete on pu_entry.health_clinical_addenda
for each row execute function pu_entry.reject_clinical_addendum_change();
