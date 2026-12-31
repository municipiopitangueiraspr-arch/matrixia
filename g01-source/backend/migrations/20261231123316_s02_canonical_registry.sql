-- S02: expand canonical records, preserve all historical rows and existing ACL.
alter table public.person_master
 add column revision bigint not null default 0,
 add column identity_state text not null default 'pending' check(identity_state in ('pending','documented')),
 add column mother_name text,
 add column father_name text,
 add column sex_code text check(sex_code in ('F','M','I')),
 add column race_code text check(race_code in ('BRANCA','PRETA','PARDA','AMARELA','INDIGENA','NAO_INFORMADO')),
 add column nationality text,
 add column birth_municipality text,
 add column phone text,
 add column email text;
create unique index person_identifiers_one_kind_s02 on public.person_identifiers(person_id,kind);
-- Previous document retained in an unexposed schema; no silent reassignment.
create table pu_entry.person_identifier_history (
 id uuid primary key default gen_random_uuid(), person_id uuid not null references public.person_master(id),
 kind text not null check(kind in ('CPF','CNS')), normalized_value text not null,
 changed_by uuid not null references pu_entry.account(subject), changed_at timestamptz not null default now(), reason text not null check(length(btrim(reason))>0)
);
create index person_identifier_history_lookup_s02 on pu_entry.person_identifier_history(kind,normalized_value);
alter table pu_entry.person_identifier_history enable row level security;
revoke all on pu_entry.person_identifier_history from public,anon,authenticated;
alter table public.territory_households
 add column revision bigint not null default 0,
 add column lot_id uuid,
 add column address_line text, add column address_number text, add column no_number boolean,
 add column address_complement text, add column neighborhood text, add column postal_code text,
 add column reference_point text, add column property_type text, add column occupancy_status text,
 add column construction_material text, add column water_supply text, add column water_treatment text,
 add column sewage_disposal text, add column toilet_available text, add column electricity_access text,
 add column garbage_disposal text, add column declared_residents integer check(declared_residents>=0),
 add constraint household_lot_building_s02_fk foreign key(building_id,lot_id) references public.territory_building_lots(building_id,lot_id);
alter table public.families add column display_name text, add column closed_at timestamptz, add column close_reason text;
alter table public.family_memberships add column relationship_code text check(relationship_code in ('RESPONSIBLE','SPOUSE','CHILD','PARENT','MEMBER','OTHER')), add column close_reason text;
alter table public.family_residences add column close_reason text;
create unique index family_memberships_current_person_s02 on public.family_memberships(person_id) where valid_until is null;
create unique index family_memberships_current_responsible_s02 on public.family_memberships(family_id) where valid_until is null and relationship_code='RESPONSIBLE';
create unique index family_residences_current_s02 on public.family_residences(family_id) where valid_until is null;
alter table public.health_professional_postings add column hours_week numeric(5,2) check(hours_week>0 and hours_week<=168), add column end_reason text;
-- Reference linking a pre-existing Governance account to the canonical person.
-- This is identity only, never an operational access grant.
create table pu_entry.health_professional_accounts (
 id uuid primary key default gen_random_uuid(), person_id uuid not null references public.health_professionals(person_id),
 subject uuid not null references pu_entry.account(subject),
 valid_from timestamptz not null default now(), valid_until timestamptz,
 created_by uuid not null references pu_entry.account(subject), closed_by uuid references pu_entry.account(subject),
 close_reason text,
 check(valid_until is null or valid_until>valid_from),
 check((valid_until is null and closed_by is null and close_reason is null) or
 (valid_until is not null and closed_by is not null and close_reason is not null and length(btrim(close_reason))>0))
);
create unique index health_professional_accounts_person_s02 on pu_entry.health_professional_accounts(person_id) where valid_until is null;
create unique index health_professional_accounts_subject_s02 on pu_entry.health_professional_accounts(subject) where valid_until is null;
alter table pu_entry.health_professional_accounts enable row level security;
revoke all on pu_entry.health_professional_accounts from public,anon,authenticated;
-- Completion receipt carries only canonical IDs, never personal content.
create table pu_entry.registry_receipts (
 actor uuid not null references pu_entry.account(subject), intent uuid not null,
 operation text not null, request_digest text not null, result jsonb not null,
 created_at timestamptz not null default now(), primary key(actor,intent)
);
alter table pu_entry.registry_receipts enable row level security;
revoke all on pu_entry.registry_receipts from public,anon,authenticated;
