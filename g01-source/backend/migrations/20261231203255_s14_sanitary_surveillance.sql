-- S14: separate sanitary authority, establishment history and factual inspection/return records.
-- No modification of map, clinical records or existing roles.
create table public.health_visa_authorities(
 id uuid primary key default gen_random_uuid(), operation_key uuid not null unique, subject uuid not null references pu_entry.account(subject), unit_id uuid not null references public.health_units(unit_id),
 reference_label text not null check(length(btrim(reference_label))>=3), starts_on date not null, ends_on date not null check(ends_on>=starts_on),
 created_by uuid not null references pu_entry.account(subject), created_at timestamptz not null default now(),
 revoked_at timestamptz, revoked_by uuid references pu_entry.account(subject), revoke_reason text,
 unique(id,subject,unit_id),check((revoked_at is null and revoked_by is null and revoke_reason is null) or (revoked_at is not null and revoked_by is not null and nullif(btrim(revoke_reason),'') is not null))
);
create unique index health_visa_one_current_authority_s14 on public.health_visa_authorities(subject,unit_id) where revoked_at is null;
alter table public.health_visa_authorities enable row level security;
create table public.health_visa_establishments(
 id uuid primary key default gen_random_uuid(), operation_key uuid not null unique, unit_id uuid not null references public.health_units(unit_id), document text unique check(document is null or document~'^[0-9A-Z]{12}[0-9]{2}$'),
 revision int not null default 1 check(revision>0), created_by uuid not null references pu_entry.account(subject), created_at timestamptz not null default now(),unique(id,unit_id)
);
alter table public.health_visa_establishments enable row level security;
create table public.health_visa_establishment_history(
 establishment_id uuid not null, unit_id uuid not null, revision int not null check(revision>0), operation_key uuid not null unique,
 name text not null check(length(btrim(name))>=3), legal_name text, document text check(document is null or document~'^[0-9A-Z]{12}[0-9]{2}$'), no_document_reason text,
 activity text not null check(length(btrim(activity))>=3), cnae text check(cnae is null or cnae~'^[0-9]{7}$'), address text not null check(length(btrim(address))>=3),
 risk text not null check(risk in ('unverified','low','medium','high','dependent')), risk_reference text,
 lot_id uuid references public.territory_lots(id), map_version_id uuid, lot_source_reference text,
 active boolean not null, reason text not null check(length(btrim(reason))>=3), actor_id uuid not null references pu_entry.account(subject),
 assignment_id uuid not null references pu_journey_candidate.assignments(id), recorded_at timestamptz not null default now(),
 primary key(establishment_id,revision), unique(establishment_id,unit_id,revision),
 foreign key(establishment_id,unit_id) references public.health_visa_establishments(id,unit_id),
 foreign key(map_version_id,lot_source_reference,lot_id) references public.territory_lot_sources(map_version_id,source_reference,lot_id),
 check((document is not null and no_document_reason is null) or (document is null and nullif(btrim(no_document_reason),'') is not null)),
 check(risk='unverified' or nullif(btrim(risk_reference),'') is not null),
 check((lot_id is null and map_version_id is null and lot_source_reference is null) or (lot_id is not null and map_version_id is not null and lot_source_reference is not null))
);
alter table public.health_visa_establishment_history enable row level security;
create table public.health_visa_inspections(
 id uuid primary key default gen_random_uuid(), operation_key uuid not null unique, establishment_id uuid not null, unit_id uuid not null, establishment_revision int not null,
 purpose text not null check(purpose in ('routine','return','complaint','licensing_documentation','other')),
 occurred_on date not null, outcome text not null check(outcome in ('inspected','no_access','refused','not_located')), note text not null check(length(btrim(note))>=3), source_reference text,
 actor_id uuid not null references pu_entry.account(subject), assignment_id uuid not null references pu_journey_candidate.assignments(id), authority_id uuid not null,
 recorded_at timestamptz not null default now(), unique(id,establishment_id,unit_id),
 foreign key(establishment_id,unit_id,establishment_revision) references public.health_visa_establishment_history(establishment_id,unit_id,revision),
 foreign key(authority_id,actor_id,unit_id) references public.health_visa_authorities(id,subject,unit_id)
);
create index health_visa_inspections_unit_s14 on public.health_visa_inspections(unit_id,occurred_on);
alter table public.health_visa_inspections enable row level security;
create table public.health_visa_pending(
 id uuid primary key default gen_random_uuid(), inspection_id uuid not null, establishment_id uuid not null, unit_id uuid not null,
 kind text not null check(kind in ('finding','return')), description text not null check(length(btrim(description))>=3),
 priority text not null check(priority in ('routine','priority','urgent')), source_reference text, due_on date not null,
 created_at timestamptz not null default now(), unique(id,establishment_id,unit_id),
 foreign key(inspection_id,establishment_id,unit_id) references public.health_visa_inspections(id,establishment_id,unit_id),
 check(kind='return' or nullif(btrim(source_reference),'') is not null)
);
create index health_visa_pending_unit_s14 on public.health_visa_pending(unit_id,due_on);
alter table public.health_visa_pending enable row level security;
create table public.health_visa_pending_events(
 id uuid primary key default gen_random_uuid(), operation_key uuid not null unique, pending_id uuid not null, establishment_id uuid not null, unit_id uuid not null,
 sequence_no int not null check(sequence_no>0), event_kind text not null check(event_kind in ('rescheduled','resolved','cancelled')), due_on date, closing_inspection_id uuid, note text not null check(length(btrim(note))>=3),
 actor_id uuid not null references pu_entry.account(subject), assignment_id uuid not null references pu_journey_candidate.assignments(id),authority_id uuid not null,recorded_at timestamptz not null default now(),
 unique(pending_id,sequence_no),
 foreign key(pending_id,establishment_id,unit_id) references public.health_visa_pending(id,establishment_id,unit_id),
 foreign key(closing_inspection_id,establishment_id,unit_id) references public.health_visa_inspections(id,establishment_id,unit_id),
 foreign key(authority_id,actor_id,unit_id) references public.health_visa_authorities(id,subject,unit_id),
 check((event_kind='rescheduled')=(due_on is not null)),check((event_kind='resolved')=(closing_inspection_id is not null))
);
alter table public.health_visa_pending_events enable row level security;
