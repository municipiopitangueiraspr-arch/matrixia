-- Candidata local. Administração de senha sem armazenar segredo e sem ampliar privilégios.
create table pu_entry.password_reset(
 intent uuid primary key,
 subject uuid not null references pu_entry.account(subject),
 actor uuid not null references pu_entry.account(subject),
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 check(subject<>actor)
);
alter table pu_entry.password_reset enable row level security;
revoke all on pu_entry.password_reset from public,anon,authenticated;
alter table pu_entry.account add column pending_reset uuid references pu_entry.password_reset(intent);
