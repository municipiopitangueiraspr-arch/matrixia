-- S01: vínculo territorial canônico. Não modifica tabelas de pessoas, lotes,
-- microáreas, equipes, unidades ou jornadas existentes.
create table public.health_team_microareas (
 id uuid primary key default gen_random_uuid(),
 microarea_id uuid not null references public.territory_microareas(id),
 team_id uuid not null,
 unit_id uuid not null,
 valid_from timestamptz not null default now(),
 valid_until timestamptz,
 created_by uuid not null references pu_entry.account(subject),
 closed_by uuid references pu_entry.account(subject),
 close_reason text,
 foreign key(team_id,unit_id) references public.health_teams(id,unit_id),
 check(valid_until is null or valid_until>valid_from),
 check((valid_until is null and closed_by is null and close_reason is null) or
 (valid_until is not null and closed_by is not null and close_reason is not null and length(btrim(close_reason))>0))
);
create unique index health_team_microareas_one_current
 on public.health_team_microareas(microarea_id) where valid_until is null;
create index health_team_microareas_team_current on public.health_team_microareas(team_id) where valid_until is null;
alter table public.health_team_microareas enable row level security;
revoke all on public.health_team_microareas from public,anon,authenticated;
