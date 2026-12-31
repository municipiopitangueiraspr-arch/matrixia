-- No previous epidemiology case tables exist in Prefeitura Única. Reuse canonical citizen/unit/encounter identities.
create table public.health_epi_catalog(
 id uuid primary key default gen_random_uuid(),code text not null unique check(length(btrim(code))>0),display_name text not null check(length(btrim(display_name))>0),
 official_code text,reference_label text not null check(length(btrim(reference_label))>0),periodicity text not null check(periodicity in ('immediate','weekly','local','unverified')),
 target_unit_id uuid not null references public.health_units(unit_id),active boolean not null default true,revision int not null default 1 check(revision>0),created_at timestamptz not null default now(),actor_id uuid not null references pu_entry.account(subject),
 check(official_code is null or length(btrim(official_code))>0)
);
alter table public.health_epi_catalog enable row level security;
create table public.health_epi_catalog_history(
 catalog_id uuid not null references public.health_epi_catalog(id),revision int not null,operation_key uuid not null unique,display_name text not null,official_code text,reference_label text not null,periodicity text not null,target_unit_id uuid not null references public.health_units(unit_id),active boolean not null,actor_id uuid not null references pu_entry.account(subject),recorded_at timestamptz not null default now(),primary key(catalog_id,revision)
);
alter table public.health_epi_catalog_history enable row level security;
create table public.health_epi_cases(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,person_id uuid not null references public.person_master(id),catalog_id uuid not null,catalog_revision int not null,
 source_unit_id uuid not null references public.health_units(unit_id),target_unit_id uuid not null references public.health_units(unit_id),
 source_demand_id uuid,source_episode_id uuid,source_encounter_id uuid,source_kind text not null check(source_kind in ('encounter','documented_report')),source_reference text not null check(length(btrim(source_reference))>0),
 reported_basis text not null check(reported_basis in ('suspected','reported_confirmed','other_event')),knowledge_on date not null,onset_on date,notified_on date not null,
 residence_uf text,residence_ibge text,residence_municipality text,residence_neighborhood text,household_id uuid references public.territory_households(id),
 birth_date_snapshot date,sex_snapshot text,race_snapshot text,
 notification_note text not null check(length(btrim(notification_note))>0),distinct_reason text,
 actor_id uuid not null references pu_entry.account(subject),posting_id uuid not null references public.health_professional_postings(id),assignment_id uuid not null references pu_journey_candidate.assignments(id),created_at timestamptz not null default now(),
 foreign key(catalog_id,catalog_revision) references public.health_epi_catalog_history(catalog_id,revision),
 foreign key(source_demand_id,person_id) references public.health_demands(id,person_id),foreign key(source_episode_id,source_demand_id,source_unit_id) references public.health_episodes(id,demand_id,unit_id),foreign key(source_encounter_id,source_episode_id) references public.health_encounters(id,episode_id),
 check((source_kind='encounter' and source_demand_id is not null and source_episode_id is not null and source_encounter_id is not null) or (source_kind='documented_report' and source_demand_id is null and source_episode_id is null and source_encounter_id is null)),check(knowledge_on<=notified_on),check(onset_on is null or onset_on<=notified_on),
 check(residence_uf is null or residence_uf~'^[A-Z]{2}$'),check(residence_ibge is null or residence_ibge~'^[0-9]{7}$'),unique(id,person_id,catalog_id),unique(id,target_unit_id)
);
alter table public.health_epi_cases enable row level security;
create index health_epi_case_target_s13 on public.health_epi_cases(target_unit_id,notified_on);
create index health_epi_case_person_s13 on public.health_epi_cases(person_id,catalog_id);
create table public.health_epi_case_events(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,case_id uuid not null references public.health_epi_cases(id),sequence_no int not null check(sequence_no>0),event_kind text not null check(event_kind in ('notified','received','investigation','classified','closed','reopened','duplicate','external_communication','followup_created','followup_rescheduled','followup_completed','followup_cancelled')),
 stage text not null check(stage in ('notified','investigating','closed')),classification text not null check(classification in ('pending','confirmed','discarded','inconclusive','duplicate')),
 event_on date not null,source_kind text,source_reference text,note text,case_outcome text check(case_outcome in ('recovered','ongoing','death_reported','other','unknown')),duplicate_of uuid,
 person_id uuid not null,catalog_id uuid not null,actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),posting_id uuid not null references public.health_professional_postings(id),recorded_at timestamptz not null default now(),
 foreign key(case_id,person_id,catalog_id) references public.health_epi_cases(id,person_id,catalog_id),foreign key(duplicate_of,person_id,catalog_id) references public.health_epi_cases(id,person_id,catalog_id),check(duplicate_of is null or duplicate_of<>case_id),
 unique(case_id,sequence_no),check((event_kind='duplicate')=(duplicate_of is not null)),check(event_kind<>'duplicate' or (stage='closed' and classification='duplicate')),check(event_kind<>'closed' or (stage='closed' and classification in ('confirmed','discarded','inconclusive') and case_outcome is not null)),check(event_kind<>'external_communication' or (nullif(btrim(source_kind),'') is not null and nullif(btrim(source_reference),'') is not null))
);
alter table public.health_epi_case_events enable row level security;
create table public.health_epi_followups(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,case_id uuid not null references public.health_epi_cases(id),created_on date not null,due_on date not null check(due_on>=created_on),purpose text not null check(length(btrim(purpose))>0),
 actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),posting_id uuid not null references public.health_professional_postings(id),recorded_at timestamptz not null default now(),unique(id,case_id)
);
alter table public.health_epi_followups enable row level security;
create table public.health_epi_followup_events(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,followup_id uuid not null,case_id uuid not null,sequence_no int not null check(sequence_no>0),event_kind text not null check(event_kind in ('rescheduled','completed','cancelled')),event_on date not null,due_on date,note text not null check(length(btrim(note))>0),actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),posting_id uuid not null references public.health_professional_postings(id),recorded_at timestamptz not null default now(),foreign key(followup_id,case_id) references public.health_epi_followups(id,case_id),unique(followup_id,sequence_no),check((event_kind='rescheduled')=(due_on is not null)),check(due_on is null or due_on>=event_on)
);
alter table public.health_epi_followup_events enable row level security;
-- A retransmitted notification of the identical source is not a distinct epidemiological event.
create unique index health_epi_source_encounter_s13 on public.health_epi_cases(source_encounter_id,catalog_id) where source_encounter_id is not null;
create unique index health_epi_source_document_s13 on public.health_epi_cases(person_id,catalog_id,source_unit_id,lower(btrim(source_reference))) where source_kind='documented_report';
