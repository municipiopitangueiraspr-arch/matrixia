-- A documented manual receipt is an additional provenance for the same lot stock, not a purchase or parallel balance.
create table pu_entry.pharmacy_manual_receipts (
 id uuid primary key default gen_random_uuid(),
 operation_key uuid not null unique,
 warehouse_id uuid not null,
 unit_id uuid not null,
 lot_id uuid not null,
 catalog_item_id uuid not null,
 expires_on date not null,
 quantity integer not null check(quantity between 1 and 1000000),
 received_on date not null,
 municipal_day date not null,
 source_kind text not null check(source_kind in ('opening_balance','documented_receipt')),
 source_label text not null check(length(btrim(source_label)) between 1 and 180),
 document_reference text not null check(length(btrim(document_reference)) between 1 and 180),
 reason text not null check(length(btrim(reason)) between 1 and 500),
 actor_id uuid not null references pu_entry.account(subject),
 actor_name_snapshot text not null check(length(btrim(actor_name_snapshot))>0),
 posting_id uuid not null,
 assignment_id uuid not null references pu_journey_candidate.assignments(id),
 request_digest text not null check(request_digest~'^[0-9a-f]{64}$'),
 recorded_at timestamptz not null default now(),
 foreign key(warehouse_id,unit_id) references public.pharmacy_locations(warehouse_id,unit_id),
 foreign key(lot_id,catalog_item_id,expires_on) references public.pharmacy_lots(id,catalog_item_id,expires_on),
 foreign key(posting_id,unit_id) references public.health_professional_postings(id,unit_id),
 check(received_on<=municipal_day and expires_on>=municipal_day)
);
alter table pu_entry.pharmacy_manual_receipts enable row level security;
-- No direct client access; the existing scoped governance handler is the only application entry point.
revoke all on table pu_entry.pharmacy_manual_receipts from public, anon, authenticated;
create unique index pharmacy_manual_document_r19 on pu_entry.pharmacy_manual_receipts(warehouse_id,lot_id,lower(btrim(document_reference)));
create unique index pharmacy_manual_opening_r19 on pu_entry.pharmacy_manual_receipts(warehouse_id,lot_id) where source_kind='opening_balance';
create index pharmacy_manual_lot_r19 on pu_entry.pharmacy_manual_receipts(warehouse_id,lot_id);
create index pharmacy_manual_history_r19 on pu_entry.pharmacy_manual_receipts(warehouse_id,recorded_at desc,id);
