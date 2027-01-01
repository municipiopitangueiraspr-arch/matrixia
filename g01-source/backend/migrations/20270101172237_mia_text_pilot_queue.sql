-- Isolated, revocable synthetic MIA pilot. No new public API schema or grants.
begin;
create table pu_entry.mia_pilot_actor (
  subject uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  approved_at timestamptz not null default now()
);
create table pu_entry.mia_model_worker (
  subject uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  last_seen_at timestamptz,
  approved_at timestamptz not null default now()
);
create table pu_entry.mia_text_job (
  id uuid primary key default gen_random_uuid(),
  subject uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '5 minutes'),
  question text check(question is null or char_length(question) between 1 and 500),
  roles jsonb not null check(jsonb_typeof(roles)='array'),
  state text not null default 'pending' check(state in ('pending','leased','complete','failed','cancelled')),
  worker uuid references auth.users(id) on delete set null,
  lease uuid,
  result jsonb,
  check((state='pending')=(question is not null)),
  check((state='complete')=(result is not null))
);
create unique index mia_one_open_job on pu_entry.mia_text_job(subject) where state in ('pending','leased');
create index mia_job_claim on pu_entry.mia_text_job(created_at) where state='pending';
alter table pu_entry.mia_pilot_actor enable row level security;
alter table pu_entry.mia_model_worker enable row level security;
alter table pu_entry.mia_text_job enable row level security;
revoke all on pu_entry.mia_pilot_actor,pu_entry.mia_model_worker,pu_entry.mia_text_job from public,anon,authenticated;
commit;
