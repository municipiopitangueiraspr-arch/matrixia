-- Additive, preserves every existing code, key, RLS policy, and linkage.
alter table public.municipal_secretariats
  add column acronym text,
  add constraint municipal_secretariats_acronym_check check (acronym is null or acronym ~ '^[A-Z][A-Z0-9-]{1,15}$'),
  alter column code set default ('sec_' || replace(gen_random_uuid()::text, '-', ''));
alter table public.municipal_departments
  add column acronym text,
  add constraint municipal_departments_acronym_check check (acronym is null or acronym ~ '^[A-Z][A-Z0-9-]{1,15}$'),
  alter column code set default ('dep_' || replace(gen_random_uuid()::text, '-', ''));
alter table public.municipal_service_units
  add column acronym text,
  add constraint municipal_service_units_acronym_check check (acronym is null or acronym ~ '^[A-Z][A-Z0-9-]{1,15}$'),
  alter column code set default ('uni_' || replace(gen_random_uuid()::text, '-', ''));
create unique index municipal_secretariats_acronym_unique on public.municipal_secretariats(acronym) where acronym is not null;
create unique index municipal_departments_acronym_unique on public.municipal_departments(secretariat_code,acronym) where acronym is not null;
create unique index municipal_service_units_acronym_unique on public.municipal_service_units(secretariat_code,department_code,acronym) nulls not distinct where acronym is not null;
