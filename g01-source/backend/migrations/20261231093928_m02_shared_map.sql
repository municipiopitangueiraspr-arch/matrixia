-- Additive map lifecycle. Never migrate old shares or infer an active map.
create extension if not exists postgis with schema extensions;
create table pu_entry.map_state (
 singleton boolean primary key default true check(singleton),
 current_id uuid references pu_entry.drawing(version_id),
 revision bigint not null default 0
);
insert into pu_entry.map_state(singleton) values(true);
create table pu_entry.map_inventory (
 version_id uuid primary key references pu_entry.drawing(version_id),
 inventory jsonb not null,
 omissions jsonb not null,
 created_by uuid not null references pu_entry.account(subject)
);
create table pu_entry.map_publication (
 version_id uuid primary key references pu_entry.map_inventory(version_id),
 previous_id uuid references pu_entry.map_publication(version_id),
 published_by uuid not null references pu_entry.account(subject),
 published_at timestamptz not null default now(),
 summary jsonb not null,
 reason text not null
);
create table pu_entry.map_notice (
 version_id uuid not null references pu_entry.map_publication(version_id),
 sec text not null references public.municipal_secretariats(code),
 label text not null,
 summary jsonb not null,
 created_at timestamptz not null default now(),
 primary key(version_id,sec,label)
);
-- Records which layer of current map is the geometry source; old source preserved.
alter table pu_entry.map_state enable row level security;
alter table pu_entry.map_inventory enable row level security;
alter table pu_entry.map_publication enable row level security;
alter table pu_entry.map_notice enable row level security;
revoke all on pu_entry.map_state,pu_entry.map_inventory,pu_entry.map_publication,pu_entry.map_notice from public,anon,authenticated;
create table pu_entry.map_review (
 version_id uuid not null references pu_entry.map_publication(version_id),
 label text not null check(label in ('Lotes_Urbanos','Edificacoes')),
 source_reference text not null,
 reason text not null,
 old_reference text,
 old_version uuid references pu_entry.map_publication(version_id),
 resolved_at timestamptz,
 resolved_by uuid references pu_entry.account(subject),
 resolution text,
 primary key(version_id,label,source_reference)
);
alter table pu_entry.map_review enable row level security;
revoke all on pu_entry.map_review from public,anon,authenticated;
create unique index territory_lot_microareas_one_current_m02
 on public.territory_lot_microareas(lot_id) where valid_until is null;
