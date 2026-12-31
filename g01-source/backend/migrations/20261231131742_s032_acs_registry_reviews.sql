-- ACS identity review queue. Canonical person, family, housing and maps remain the source.
create table pu_entry.acs_registry_reviews (
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references pu_entry.account(subject),
 assignment_id uuid not null references pu_journey_candidate.assignments(id),
 posting_id uuid not null references public.health_professional_postings(id),
 microarea_id uuid not null references public.territory_microareas(id),
 household_id uuid not null references public.territory_households(id),
 family_id uuid references public.families(id),
 full_name text not null check(length(btrim(full_name)) between 2 and 160),
 birth_date date,
 cpf text check(cpf is null or cpf~'^[0-9]{11}$'),
 cns text check(cns is null or cns~'^[0-9]{15}$'),
 reason text not null check(length(btrim(reason)) between 3 and 240),
 state text not null default 'PENDENTE' check(state in ('PENDENTE','RESOLVIDA','DEVOLVIDA')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references pu_entry.account(subject),
 review_note text,
 resolved_person_id uuid references public.person_master(id),
 check((state='RESOLVIDA')=(resolved_person_id is not null)),
 check((state='PENDENTE' and reviewed_by is null and reviewed_at is null and review_note is null) or
 (state<>'PENDENTE' and reviewed_by is not null and reviewed_at is not null and length(btrim(review_note)) between 3 and 240))
);
create index acs_registry_review_pending_s032 on pu_entry.acs_registry_reviews(created_at) where state='PENDENTE';
alter table pu_entry.acs_registry_reviews enable row level security;
revoke all on pu_entry.acs_registry_reviews from public,anon,authenticated;
