set local lock_timeout='2s';
create role g03_edge_writer nologin noinherit;
create role g03_edge_lookup nologin noinherit;
create role g03_edge_history nologin noinherit;
create schema pu_journey_candidate;
revoke all on schema pu_journey_candidate from public, anon, authenticated, service_role;

create table pu_journey_candidate.catalog (
  code text primary key check(length(code) between 1 and 100),
  state text not null check(state in ('development','published','suspended','updating','retired')),
  current_version integer,
  blocked boolean not null default false
);
create table pu_journey_candidate.versions (
  code text not null references pu_journey_candidate.catalog(code),
  version integer not null check(version>0),
  label text not null check(length(trim(label)) between 1 and 100),
  contract_key text not null check(length(contract_key) between 1 and 160),
  blocked boolean not null default false,
  primary key(code,version)
);
alter table pu_journey_candidate.catalog add foreign key(code,current_version)
  references pu_journey_candidate.versions(code,version);
create table pu_journey_candidate.offers (
  id uuid primary key,
  code text not null,
  version integer not null,
  destination text not null references public.municipal_secretariats(code),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  withdrawn_at timestamptz,
  created_by uuid not null references pu_entry.account(subject),
  foreign key(code,version) references pu_journey_candidate.versions(code,version),
  check(starts_at<ends_at)
);
create table pu_journey_candidate.offer_resources (
  offer_id uuid not null references pu_journey_candidate.offers(id),
  resource_id uuid not null references public.municipal_service_units(id),
  -- Snapshot for historical traceability; server re-reads current hierarchy.
  department_code text not null,
  primary key(offer_id,resource_id)
);
create table pu_journey_candidate.assignments (
  id uuid primary key,
  offer_id uuid not null,
  resource_id uuid not null,
  recipient uuid not null references pu_entry.account(subject),
  origin_id uuid not null references pu_entry.account_origin(id),
  employment_id uuid not null,
  origin_destination_snapshot text not null,
  activation_revision bigint not null check(activation_revision>=0),
  issuer uuid not null references pu_entry.account(subject),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  justification text check(justification is null or length(trim(justification)) between 2 and 200),
  revoked_at timestamptz,
  revoked_by uuid references pu_entry.account(subject),
  revocation_reason text,
  foreign key(offer_id,resource_id) references pu_journey_candidate.offer_resources(offer_id,resource_id),
  foreign key(employment_id,recipient) references pu_entry.placement_history(id,subject),
  check(issuer<>recipient and starts_at<ends_at),
  check((revoked_at is null and revoked_by is null and revocation_reason is null)
     or (revoked_at is not null and revoked_by is not null and revocation_reason is not null and length(trim(revocation_reason)) between 2 and 200))
);
create index assignments_recipient on pu_journey_candidate.assignments(recipient,offer_id) where revoked_at is null;
create table pu_journey_candidate.runs (
  id uuid primary key,
  assignment_id uuid not null references pu_journey_candidate.assignments(id),
  stage text not null check(stage in ('open','prepared','done')),
  revision bigint not null default 0 check(revision>=0),
  started_at timestamptz not null,
  -- No generic plaintext draft or clinical payload here. A reviewed domain
  -- owns content and references; only exact review proof belongs here.
  review_hash text check(review_hash ~ '^[a-f0-9]{64}$'),
  confirmation_id uuid unique,
  confirmation_expires_at timestamptz,
  check((stage='prepared' and review_hash is not null and confirmation_id is not null and confirmation_expires_at is not null)
     or (stage<>'prepared' and review_hash is null and confirmation_id is null and confirmation_expires_at is null))
);
create table pu_journey_candidate.receipts (
  actor uuid not null references pu_entry.account(subject),
  intent uuid not null,
  request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'),
  run_id uuid references pu_journey_candidate.runs(id),
  completed_at timestamptz not null,
  primary key(actor,intent)
);
create table pu_journey_candidate.audit_events (
  id bigint generated always as identity primary key,
  happened_at timestamptz not null,
  actor uuid not null references pu_entry.account(subject),
  action text not null check(length(action) between 1 and 100),
  destination text references public.municipal_secretariats(code),
  assignment_id uuid references pu_journey_candidate.assignments(id),
  run_id uuid references pu_journey_candidate.runs(id),
  result text not null check(result in ('confirmed','denied','unknown'))
);
create function pu_journey_candidate.audit_immutable() returns trigger
language plpgsql set search_path='' as $$
begin raise exception 'Evento de auditoria imutável'; end $$;
revoke all on function pu_journey_candidate.audit_immutable() from public,anon,authenticated,service_role;
create trigger audit_immutable before update or delete or truncate on pu_journey_candidate.audit_events
for each statement execute function pu_journey_candidate.audit_immutable();
alter table pu_journey_candidate.catalog enable row level security;
alter table pu_journey_candidate.versions enable row level security;
alter table pu_journey_candidate.offers enable row level security;
alter table pu_journey_candidate.offer_resources enable row level security;
alter table pu_journey_candidate.assignments enable row level security;
alter table pu_journey_candidate.runs enable row level security;
alter table pu_journey_candidate.receipts enable row level security;
alter table pu_journey_candidate.audit_events enable row level security;
revoke all on all tables in schema pu_journey_candidate from public,anon,authenticated,service_role;
revoke all on all sequences in schema pu_journey_candidate from public,anon,authenticated,service_role;
alter table pu_journey_candidate.receipts
 add column management_action text check(management_action in ('draft','publish','offer','grant','revoke')),
 add column catalog_code text,
 add column catalog_version integer,
 add column offer_id uuid references pu_journey_candidate.offers(id),
 add column assignment_id uuid references pu_journey_candidate.assignments(id),
 add foreign key(catalog_code,catalog_version) references pu_journey_candidate.versions(code,version),
 add check((catalog_code is null)=(catalog_version is null)),
 add check(management_action is null or (
   run_id is null and (
    (management_action in ('draft','publish') and catalog_code is not null and offer_id is null and assignment_id is null)
    or (management_action='offer' and catalog_code is null and offer_id is not null and assignment_id is null)
    or (management_action in ('grant','revoke') and catalog_code is null and offer_id is null and assignment_id is not null)
   )
 ));
alter table pu_journey_candidate.receipts
 drop constraint receipts_management_action_check,
 drop constraint receipts_check1,
 add constraint receipts_management_action_v2 check(management_action in ('draft','publish','offer','grant','revoke','suspend','block','retire','withdraw')),
 add constraint receipts_management_target_v2 check(management_action is null or (
   run_id is null and (
    (management_action in ('draft','publish','suspend','block','retire') and catalog_code is not null and offer_id is null and assignment_id is null)
    or (management_action in ('offer','withdraw') and catalog_code is null and offer_id is not null and assignment_id is null)
    or (management_action in ('grant','revoke') and catalog_code is null and offer_id is null and assignment_id is not null)
   )));
alter table pu_journey_candidate.audit_events
 add column management_intent uuid,
 add column catalog_code text,
 add column catalog_version integer,
 add column offer_id uuid references pu_journey_candidate.offers(id),
 add column management_reason text check(management_reason is null or length(trim(management_reason)) between 2 and 200),
 add foreign key(actor,management_intent) references pu_journey_candidate.receipts(actor,intent),
 add foreign key(catalog_code,catalog_version) references pu_journey_candidate.versions(code,version),
 add constraint audit_lifecycle_reason check(action not in ('suspend','block','retire','withdraw') or (management_intent is not null and management_reason is not null)),
 add constraint audit_catalog_pair check((catalog_code is null)=(catalog_version is null));
alter table pu_journey_candidate.receipts
 add constraint receipt_exact_assignment_action unique(actor,intent,assignment_id,management_action);
alter table pu_journey_candidate.audit_events
 add constraint audit_exact_assignment_action foreign key(actor,management_intent,assignment_id,action)
 references pu_journey_candidate.receipts(actor,intent,assignment_id,management_action);
create table pu_journey_candidate.role_suggestions(
 id uuid primary key,
 destination text not null references public.municipal_secretariats(code),
 job_key text not null check(length(job_key) between 2 and 80),
 job_label text not null check(length(trim(job_label)) between 2 and 80),
 offer_id uuid not null,
 resource_id uuid not null,
 created_by uuid not null references pu_entry.account(subject),
 created_at timestamptz not null,
 retired_at timestamptz,
 retired_by uuid references pu_entry.account(subject),
 retirement_reason text,
 foreign key(offer_id,resource_id) references pu_journey_candidate.offer_resources(offer_id,resource_id),
 check((retired_at is null and retired_by is null and retirement_reason is null) or
 (retired_at is not null and retired_by is not null and retirement_reason is not null and length(trim(retirement_reason)) between 2 and 200))
);
create unique index role_suggestion_current on pu_journey_candidate.role_suggestions(destination,job_key,offer_id,resource_id) where retired_at is null;
alter table pu_journey_candidate.role_suggestions enable row level security;
revoke all on pu_journey_candidate.role_suggestions from public,anon,authenticated,service_role;
alter table pu_journey_candidate.receipts
 add column suggestion_id uuid references pu_journey_candidate.role_suggestions(id),
 drop constraint receipts_management_action_v2,
 drop constraint receipts_management_target_v2,
 add constraint receipts_management_action_v3 check(management_action in ('draft','publish','offer','grant','revoke','suspend','block','retire','withdraw','suggestion_save','suggestion_remove')),
 add constraint receipts_management_target_v3 check(management_action is null or (
   run_id is null and (
    (management_action in ('draft','publish','suspend','block','retire') and catalog_code is not null and offer_id is null and assignment_id is null and suggestion_id is null)
    or (management_action in ('offer','withdraw') and catalog_code is null and offer_id is not null and assignment_id is null and suggestion_id is null)
    or (management_action in ('grant','revoke') and catalog_code is null and offer_id is null and assignment_id is not null and suggestion_id is null)
    or (management_action in ('suggestion_save','suggestion_remove') and catalog_code is null and offer_id is null and assignment_id is null and suggestion_id is not null)
   ))),
 add constraint receipt_suggestion_semantics check(suggestion_id is null or (management_action is not null and management_action in ('suggestion_save','suggestion_remove'))),
 add constraint receipt_suggestion_exact unique(actor,intent,suggestion_id,management_action);
alter table pu_journey_candidate.audit_events
 add column suggestion_id uuid references pu_journey_candidate.role_suggestions(id),
 add constraint audit_suggestion_exact foreign key(actor,management_intent,suggestion_id,action) references pu_journey_candidate.receipts(actor,intent,suggestion_id,management_action),
 add constraint audit_suggestion_link check(action not in ('suggestion_save','suggestion_remove') or (management_intent is not null and suggestion_id is not null and (action<>'suggestion_remove' or management_reason is not null)));
create table pu_journey_candidate.intent_closures(
 actor uuid not null references pu_entry.account(subject),
 intent uuid not null,
 operation text not null check(operation in ('draft','publish','offer','grant','revoke','suspend','block','retire','withdraw','suggestion_save','suggestion_remove')),
 closed_at timestamptz not null,
 primary key(actor,intent)
);
alter table pu_journey_candidate.intent_closures enable row level security;
revoke all on pu_journey_candidate.intent_closures from public,anon,authenticated,service_role;
alter table pu_journey_candidate.catalog add column review_generation integer not null default 0 check(review_generation>=0);
alter table pu_journey_candidate.offers add column review_generation integer not null default 0 check(review_generation>=0);
update pu_journey_candidate.catalog set review_generation=1 where state='suspended';
alter table pu_journey_candidate.receipts
 drop constraint receipts_management_action_v3,
 drop constraint receipts_management_target_v3,
 add constraint receipts_management_action_v4 check(management_action in ('draft','publish','offer','grant','revoke','suspend','resume_review','block','retire','withdraw','suggestion_save','suggestion_remove')),
 add constraint receipts_management_target_v4 check(management_action is null or (
   run_id is null and (
    (management_action in ('draft','publish','suspend','resume_review','block','retire') and catalog_code is not null and offer_id is null and assignment_id is null and suggestion_id is null)
    or (management_action in ('offer','withdraw') and catalog_code is null and offer_id is not null and assignment_id is null and suggestion_id is null)
    or (management_action in ('grant','revoke') and catalog_code is null and offer_id is null and assignment_id is not null and suggestion_id is null)
    or (management_action in ('suggestion_save','suggestion_remove') and catalog_code is null and offer_id is null and assignment_id is null and suggestion_id is not null)
   )));
alter table pu_journey_candidate.audit_events drop constraint audit_lifecycle_reason,
 add constraint audit_lifecycle_reason_v2 check(action not in ('suspend','resume_review','block','retire','withdraw') or (management_intent is not null and management_reason is not null));
alter table pu_journey_candidate.intent_closures drop constraint intent_closures_operation_check,
 add constraint intent_closures_operation_v2 check(operation in ('draft','publish','offer','grant','revoke','suspend','resume_review','block','retire','withdraw','suggestion_save','suggestion_remove'));
create function pu_journey_candidate.pu_institution_fence() returns trigger
language plpgsql set search_path='' as $$ begin
 perform pg_catalog.pg_advisory_xact_lock(673012347);
 return null;
end $$;
revoke all on function pu_journey_candidate.pu_institution_fence() from public,anon,authenticated,service_role;
create trigger g03_pu_fence before insert or update or delete or truncate on pu_entry.account for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on pu_entry.placement for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on pu_entry.account_origin for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on pu_entry.placement_history for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on public.municipal_secretariats for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on public.municipal_departments for each statement execute function pu_journey_candidate.pu_institution_fence();
create trigger g03_pu_fence before insert or update or delete or truncate on public.municipal_service_units for each statement execute function pu_journey_candidate.pu_institution_fence();
grant usage on schema pu_entry,public,pu_journey_candidate to g03_edge_writer;
grant select(subject,active,provisional,pending_reset,activation_revision) on pu_entry.account to g03_edge_writer;
grant select(id,subject,role,sec,unit_id) on pu_entry.placement to g03_edge_writer;
grant select(id,subject,placement_id,valid_until) on pu_entry.account_origin to g03_edge_writer;
grant select(id,subject,closed_at) on pu_entry.placement_history to g03_edge_writer;
grant select(code,active,display_name) on public.municipal_secretariats to g03_edge_writer;
grant select(id,active,secretariat_code,department_code,display_name) on public.municipal_service_units to g03_edge_writer;
grant select(code,active,secretariat_code) on public.municipal_departments to g03_edge_writer;
create policy g03_writer_account on pu_entry.account for select to g03_edge_writer
using(subject::text in (current_setting('pu.writer_actor',true),current_setting('pu.writer_target',true)));
create policy g03_writer_placement on pu_entry.placement for select to g03_edge_writer
using(subject::text in (current_setting('pu.writer_actor',true),current_setting('pu.writer_target',true)));
create policy g03_writer_origin on pu_entry.account_origin for select to g03_edge_writer
using(subject::text in (current_setting('pu.writer_actor',true),current_setting('pu.writer_target',true)));
create policy g03_writer_history on pu_entry.placement_history for select to g03_edge_writer
using(subject::text in (current_setting('pu.writer_actor',true),current_setting('pu.writer_target',true)));

grant select,insert on pu_journey_candidate.catalog,pu_journey_candidate.versions,pu_journey_candidate.offers,pu_journey_candidate.offer_resources to g03_edge_writer;
grant update(state,current_version,review_generation) on pu_journey_candidate.catalog to g03_edge_writer;
grant update(blocked) on pu_journey_candidate.versions to g03_edge_writer;
grant update(withdrawn_at) on pu_journey_candidate.offers to g03_edge_writer;
grant select,insert on pu_journey_candidate.assignments to g03_edge_writer;
grant update(revoked_at,revoked_by,revocation_reason) on pu_journey_candidate.assignments to g03_edge_writer;
grant select,insert on pu_journey_candidate.receipts to g03_edge_writer;
grant insert on pu_journey_candidate.audit_events to g03_edge_writer;
grant usage on sequence pu_journey_candidate.audit_events_id_seq to g03_edge_writer;
create function pu_journey_candidate.pu_ready() returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from pu_entry.account a where a.subject::text=current_setting('pu.writer_actor',true) and a.active and not a.provisional and a.pending_reset is null)
$$;
create function pu_journey_candidate.pu_admin() returns boolean language sql stable set search_path='' as $$
 select pu_journey_candidate.pu_ready() and exists(select 1 from pu_entry.placement p where p.subject::text=current_setting('pu.writer_actor',true) and p.role='admin' and p.sec is null)
$$;
create function pu_journey_candidate.pu_secretary(dest text) returns boolean language sql stable set search_path='' as $$
 select pu_journey_candidate.pu_ready() and exists(select 1 from pu_entry.placement p join public.municipal_secretariats s on s.code=p.sec where p.subject::text=current_setting('pu.writer_actor',true) and p.role='secretario' and p.sec=dest and s.active)
 and exists(select 1 from pu_entry.account_origin o join pu_entry.placement p on p.id=o.placement_id and p.subject=o.subject join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject where o.subject::text=current_setting('pu.writer_actor',true) and o.valid_until is null and h.closed_at is null and p.sec is not null)
$$;
revoke all on function pu_journey_candidate.pu_ready(),pu_journey_candidate.pu_admin(),pu_journey_candidate.pu_secretary(text) from public,anon,authenticated,service_role;
grant execute on function pu_journey_candidate.pu_ready(),pu_journey_candidate.pu_admin(),pu_journey_candidate.pu_secretary(text) to g03_edge_writer;
create policy writer_catalog_read on pu_journey_candidate.catalog for select to g03_edge_writer using(pu_journey_candidate.pu_ready());
create policy writer_catalog_insert on pu_journey_candidate.catalog for insert to g03_edge_writer with check(pu_journey_candidate.pu_admin());
create policy writer_catalog_update on pu_journey_candidate.catalog for update to g03_edge_writer using(pu_journey_candidate.pu_admin()) with check(pu_journey_candidate.pu_admin());
create policy writer_versions_read on pu_journey_candidate.versions for select to g03_edge_writer using(pu_journey_candidate.pu_ready());
create policy writer_versions_block on pu_journey_candidate.versions for update to g03_edge_writer using(pu_journey_candidate.pu_admin() and not blocked) with check(pu_journey_candidate.pu_admin() and blocked);
create policy writer_versions_insert on pu_journey_candidate.versions for insert to g03_edge_writer with check(pu_journey_candidate.pu_admin());
create policy writer_offers_read on pu_journey_candidate.offers for select to g03_edge_writer using(pu_journey_candidate.pu_ready());
create policy writer_offers_withdraw on pu_journey_candidate.offers for update to g03_edge_writer using(pu_journey_candidate.pu_admin() and withdrawn_at is null) with check(pu_journey_candidate.pu_admin() and withdrawn_at is not null);
create policy writer_offers_insert on pu_journey_candidate.offers for insert to g03_edge_writer with check(pu_journey_candidate.pu_admin() and created_by::text=current_setting('pu.writer_actor',true));
create policy writer_resources_read on pu_journey_candidate.offer_resources for select to g03_edge_writer using(pu_journey_candidate.pu_ready());
create policy writer_resources_insert on pu_journey_candidate.offer_resources for insert to g03_edge_writer with check(pu_journey_candidate.pu_admin() and exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id and o.created_by::text=current_setting('pu.writer_actor',true)));
create policy writer_assignments_read on pu_journey_candidate.assignments for select to g03_edge_writer using(pu_journey_candidate.pu_ready() and (recipient::text=current_setting('pu.writer_actor',true) or exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id and pu_journey_candidate.pu_secretary(o.destination))));
create policy writer_assignments_insert on pu_journey_candidate.assignments for insert to g03_edge_writer
with check(issuer::text=current_setting('pu.writer_actor',true) and recipient::text=current_setting('pu.writer_target',true) and revoked_at is null and exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id and pu_journey_candidate.pu_secretary(o.destination)));
create policy writer_assignments_revoke on pu_journey_candidate.assignments for update to g03_edge_writer
using(revoked_at is null and exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id and pu_journey_candidate.pu_secretary(o.destination)))
with check(revoked_at is not null and revoked_by::text=current_setting('pu.writer_actor',true) and exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id and pu_journey_candidate.pu_secretary(o.destination)));
create policy writer_receipts_read on pu_journey_candidate.receipts for select to g03_edge_writer using(actor::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_ready());
create policy writer_receipts_insert on pu_journey_candidate.receipts for insert to g03_edge_writer with check(actor::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_ready());
create policy writer_audit_insert on pu_journey_candidate.audit_events for insert to g03_edge_writer with check(
 actor::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_ready() and
 (result='confirmed' or (result in ('denied','unknown') and action in (
  'request_draft','request_publish','request_offer','request_grant','request_revoke',
  'request_suspend','request_resume_review','request_block','request_retire','request_withdraw',
  'request_suggestion_save','request_suggestion_remove','request_suggestion_list',
  'request_unit_info','request_desk','request_manage_summary','request_receipt','request_close_intent')
  and destination is null and assignment_id is null and run_id is null
  and management_intent is null and catalog_code is null and catalog_version is null
  and offer_id is null and management_reason is null and suggestion_id is null))
);

grant select,insert on pu_journey_candidate.role_suggestions to g03_edge_writer;
grant update(retired_at,retired_by,retirement_reason) on pu_journey_candidate.role_suggestions to g03_edge_writer;
create policy writer_suggestion_read on pu_journey_candidate.role_suggestions for select to g03_edge_writer using(pu_journey_candidate.pu_secretary(destination));
create policy writer_suggestion_insert on pu_journey_candidate.role_suggestions for insert to g03_edge_writer with check(created_by::text=current_setting('pu.writer_actor',true) and retired_at is null and pu_journey_candidate.pu_secretary(destination) and exists(select 1 from pu_journey_candidate.offers o where o.id=role_suggestions.offer_id and o.destination=role_suggestions.destination));
create policy writer_suggestion_retire on pu_journey_candidate.role_suggestions for update to g03_edge_writer using(retired_at is null and pu_journey_candidate.pu_secretary(destination)) with check(retired_at is not null and retired_by::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_secretary(destination));

grant select,insert on pu_journey_candidate.intent_closures to g03_edge_writer;
create policy writer_closure_read on pu_journey_candidate.intent_closures for select to g03_edge_writer using(actor::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_ready());
create policy writer_closure_insert on pu_journey_candidate.intent_closures for insert to g03_edge_writer with check(actor::text=current_setting('pu.writer_actor',true) and pu_journey_candidate.pu_ready());
grant usage on schema pu_entry,public,pu_journey_candidate to g03_edge_lookup;
grant select(subject,active,provisional,pending_reset,activation_revision,name,login) on pu_entry.account to g03_edge_lookup;
grant select(id,subject,role,sec,unit_id) on pu_entry.placement to g03_edge_lookup;
grant select(id,subject,placement_id,valid_until) on pu_entry.account_origin to g03_edge_lookup;
grant select(id,subject,closed_at) on pu_entry.placement_history to g03_edge_lookup;
grant select(code,active,display_name) on public.municipal_secretariats to g03_edge_lookup;
grant select(id,active,secretariat_code,department_code) on public.municipal_service_units to g03_edge_lookup;
grant select(code,active,secretariat_code) on public.municipal_departments to g03_edge_lookup;
grant select(id,code,version,destination,starts_at,ends_at,withdrawn_at,review_generation) on pu_journey_candidate.offers to g03_edge_lookup;
grant select(offer_id,resource_id,department_code) on pu_journey_candidate.offer_resources to g03_edge_lookup;
grant select(code,state,blocked,review_generation) on pu_journey_candidate.catalog to g03_edge_lookup;
grant select(code,version,contract_key,blocked) on pu_journey_candidate.versions to g03_edge_lookup;
create policy lookup_account on pu_entry.account for select to g03_edge_lookup using(
 subject::text=current_setting('pu.writer_actor',true)
 or (current_setting('pu.lookup_login',true)<>'' and login=current_setting('pu.lookup_login',true))
);
create policy lookup_placement on pu_entry.placement for select to g03_edge_lookup using(subject::text in(current_setting('pu.writer_actor',true),current_setting('pu.lookup_target',true)));
create policy lookup_origin on pu_entry.account_origin for select to g03_edge_lookup using(subject::text in(current_setting('pu.writer_actor',true),current_setting('pu.lookup_target',true)));
create policy lookup_history on pu_entry.placement_history for select to g03_edge_lookup using(subject::text in(current_setting('pu.writer_actor',true),current_setting('pu.lookup_target',true)));
grant execute on function pu_journey_candidate.pu_ready(),pu_journey_candidate.pu_secretary(text) to g03_edge_lookup;
create policy lookup_catalog on pu_journey_candidate.catalog for select to g03_edge_lookup using(pu_journey_candidate.pu_ready());
create policy lookup_versions on pu_journey_candidate.versions for select to g03_edge_lookup using(pu_journey_candidate.pu_ready());
create policy lookup_offers on pu_journey_candidate.offers for select to g03_edge_lookup using(pu_journey_candidate.pu_secretary(destination));
create policy lookup_units on pu_journey_candidate.offer_resources for select to g03_edge_lookup using(exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id));
grant select(id,offer_id,resource_id,recipient,starts_at,ends_at,revoked_at) on pu_journey_candidate.assignments to g03_edge_lookup;
create policy lookup_assignments on pu_journey_candidate.assignments for select to g03_edge_lookup using(
 recipient::text=current_setting('pu.lookup_target',true) and offer_id::text=current_setting('pu.lookup_offer',true)
 and resource_id::text=current_setting('pu.lookup_resource',true)
 and exists(select 1 from pu_journey_candidate.offers o where o.id=offer_id)
);
grant select(id,happened_at,action,result,assignment_id) on pu_journey_candidate.audit_events to g03_edge_lookup;
create policy lookup_assignment_events on pu_journey_candidate.audit_events for select to g03_edge_lookup using(
 action in ('grant','revoke') and management_intent is not null and assignment_id is not null
 and exists(select 1 from pu_journey_candidate.assignments a where a.id=audit_events.assignment_id)
);
grant usage on schema pu_entry,public,pu_journey_candidate to g03_edge_history;
grant select(subject,active,provisional,pending_reset,activation_revision) on pu_entry.account to g03_edge_history;
grant select(id,subject,role,sec,unit_id) on pu_entry.placement to g03_edge_history;
grant select(id,subject,placement_id,valid_until) on pu_entry.account_origin to g03_edge_history;
grant select(id,subject,closed_at) on pu_entry.placement_history to g03_edge_history;
grant select(code,active,display_name) on public.municipal_secretariats to g03_edge_history;
grant select(id,active,secretariat_code,department_code) on public.municipal_service_units to g03_edge_history;
grant select(code,active,secretariat_code) on public.municipal_departments to g03_edge_history;
grant select(id,happened_at,action,destination,result) on pu_journey_candidate.audit_events to g03_edge_history;
create policy history_account on pu_entry.account for select to g03_edge_history using(subject::text=current_setting('pu.writer_actor',true));
create policy history_placement on pu_entry.placement for select to g03_edge_history using(subject::text=current_setting('pu.writer_actor',true));
create policy history_origin on pu_entry.account_origin for select to g03_edge_history using(subject::text=current_setting('pu.writer_actor',true));
create policy history_placement_history on pu_entry.placement_history for select to g03_edge_history using(subject::text=current_setting('pu.writer_actor',true));
grant execute on function pu_journey_candidate.pu_ready(),pu_journey_candidate.pu_admin(),pu_journey_candidate.pu_secretary(text) to g03_edge_history;
create policy history_events on pu_journey_candidate.audit_events for select to g03_edge_history using(
 (current_setting('pu.history_scope',true)='admin' and action in ('draft','publish','offer','suspend','resume_review','block','retire','withdraw') and pu_journey_candidate.pu_admin())
 or (current_setting('pu.history_scope',true)='secretary' and action in ('grant','revoke','offer','withdraw','suggestion_save','suggestion_remove') and destination is not null and pu_journey_candidate.pu_secretary(destination))
);

