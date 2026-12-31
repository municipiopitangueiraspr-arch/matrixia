-- Add explicit service and episode paths; retain the existing reception, episode and panel.
alter table public.health_services add column care_flow text not null default 'consultation' check(care_flow in ('consultation','vaccination'));
alter table public.health_episodes add column care_flow text not null default 'consultation' check(care_flow in ('consultation','vaccination'));
-- Replace only the enum checks that need the additional factual stages. All previous cases remain valid.
alter table public.health_episode_calls add constraint health_episode_calls_stage_s07 check(call_stage in ('triage','consultation','vaccination'));
alter table public.health_episode_calls drop constraint health_episode_calls_call_stage_check;
alter table public.health_ubs_flow_operations add constraint health_ubs_flow_operation_kind_s07 check(operation_kind in ('call_triage','recall','record_triage','call_consultation','call_vaccination','start_encounter','end_encounter','close_episode'));
alter table public.health_ubs_flow_operations add constraint health_ubs_flow_result_stage_s07 check(result_stage in ('called_triage','waiting_consultation','called_consultation','in_encounter','encounter_ended','called_vaccination','closed'));
alter table public.health_ubs_flow_operations add constraint health_ubs_flow_call_link_s07 check((operation_kind in ('call_triage','recall','call_consultation','call_vaccination'))=(call_id is not null));
alter table public.health_ubs_flow_operations drop constraint health_ubs_flow_operations_operation_kind_check,drop constraint health_ubs_flow_operations_result_stage_check,drop constraint health_ubs_flow_operations_check;
-- Link vaccine catalogue to the same procurement/lot inventory. No parallel ledger.
alter table public.health_immunobiologicals add column catalog_item_id uuid unique references public.pharmacy_products(catalog_item_id);
alter table public.health_vaccination_records add column warehouse_id uuid references public.pharmacy_locations(warehouse_id),add column inventory_issue_id uuid unique references public.inventory_issues(id),add column lot_id uuid references public.pharmacy_lots(id),add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column route_code text,add column group_code text,add column site_code text,add column strategy_code text,add column origin_code text,add column immunobiological_code_snapshot text,add column catalog_version_snapshot text,add column label_snapshot text;
alter table public.health_vaccination_records add constraint vaccination_stock_link_s07 check((warehouse_id is null and inventory_issue_id is null and lot_id is null) or (record_kind='administered' and warehouse_id is not null and inventory_issue_id is not null and lot_id is not null));
alter table public.health_vaccination_operations add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
-- A clinician's confirmed date is a clinical follow-up fact, one linked ACS search task.
create table public.health_vaccination_followups(
 id uuid primary key default gen_random_uuid(),origin_vaccination_id uuid not null unique references public.health_vaccination_records(id),
 person_id uuid not null references public.person_master(id),immunobiological_id uuid not null references public.health_immunobiologicals(id),
 expected_dose_code text not null check(length(btrim(expected_dose_code))>0),due_on date not null,
 actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),
 created_at timestamptz not null default now(),fulfilled_by uuid unique references public.health_vaccination_records(id),fulfilled_at timestamptz,
 check((fulfilled_by is null)=(fulfilled_at is null)),unique(id,person_id)
);
alter table public.health_vaccination_followups enable row level security;
create unique index vaccination_followup_pending_s07 on public.health_vaccination_followups(person_id,immunobiological_id,expected_dose_code) where fulfilled_by is null;
alter table public.acs_search_cases add column vaccination_followup_id uuid unique;
alter table public.acs_search_cases add constraint acs_search_vaccine_link_s07 foreign key(vaccination_followup_id,person_id) references public.health_vaccination_followups(id,person_id);
alter table public.acs_search_cases add constraint acs_search_source_s07 check(source_kind in ('manual','missed_appointment','vaccination_followup'));
alter table public.acs_search_cases add constraint acs_search_kind_link_s07 check((source_kind='manual' and followup_id is not null and demand_id is null and demand_event_id is null and vaccination_followup_id is null) or (source_kind='missed_appointment' and followup_id is null and demand_id is not null and demand_event_id is not null and vaccination_followup_id is null) or (source_kind='vaccination_followup' and followup_id is null and demand_id is null and demand_event_id is null and vaccination_followup_id is not null));
alter table public.acs_search_cases drop constraint acs_search_cases_source_kind_check,drop constraint acs_search_cases_check;
create index vaccination_person_s07 on public.health_vaccination_records(person_id,occurred_on desc);
create index vaccination_lot_s07 on public.health_vaccination_records(warehouse_id,lot_id);
alter table public.health_episodes add column vaccination_outcome text check(vaccination_outcome in ('administered','historical_only','not_administered')),add column vaccination_outcome_reason text;
alter table public.health_vaccination_followups add column fulfillment_reason text;
-- Preserve canonical stock and clinical identity across future application changes.
alter table public.health_vaccination_records add column inventory_catalog_item_id uuid references public.pharmacy_products(catalog_item_id);
alter table public.health_vaccination_records add constraint vaccination_stock_product_s07 check((inventory_issue_id is null and inventory_catalog_item_id is null) or (inventory_issue_id is not null and inventory_catalog_item_id is not null));
alter table public.health_vaccination_records add constraint vaccination_stock_issue_s07 foreign key(inventory_issue_id,warehouse_id,inventory_catalog_item_id,occurred_on) references public.inventory_issues(id,warehouse_id,catalog_item_id,issued_on);
alter table public.health_vaccination_records add constraint vaccination_stock_lot_s07 foreign key(lot_id,inventory_catalog_item_id,expires_on) references public.pharmacy_lots(id,catalog_item_id,expires_on);
alter table public.health_vaccination_records add constraint vaccination_identity_s07 unique(id,person_id,immunobiological_id);
alter table public.health_vaccination_records add constraint vaccination_dose_identity_s07 unique(id,person_id,immunobiological_id,dose_code);
alter table public.health_vaccination_followups add constraint vaccination_followup_origin_s07 foreign key(origin_vaccination_id,person_id,immunobiological_id) references public.health_vaccination_records(id,person_id,immunobiological_id);
alter table public.health_vaccination_followups add constraint vaccination_followup_fulfillment_s07 foreign key(fulfilled_by,person_id,immunobiological_id,expected_dose_code) references public.health_vaccination_records(id,person_id,immunobiological_id,dose_code);
alter table public.health_vaccination_followups add constraint vaccination_followup_distinct_s07 check(fulfilled_by is null or fulfilled_by<>origin_vaccination_id);
