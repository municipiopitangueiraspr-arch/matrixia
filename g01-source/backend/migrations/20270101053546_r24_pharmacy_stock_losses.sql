-- A loss records a documented inventory issue against an existing lot; no second balance.
create table pu_entry.pharmacy_stock_losses (
 id uuid primary key default gen_random_uuid(),
 operation_key uuid not null unique references public.inventory_operation_events(operation_key),
 issue_id uuid not null unique,
 warehouse_id uuid not null,
 unit_id uuid not null,
 lot_id uuid not null,
 catalog_item_id uuid not null,
 expires_on date not null,
 occurred_on date not null,
 municipal_day date not null,
 loss_kind text not null check(loss_kind in ('expired','damaged','documented_loss')),
 document_reference text not null check(length(btrim(document_reference)) between 1 and 180),
 reason text not null check(length(btrim(reason)) between 1 and 500),
 actor_id uuid not null references pu_entry.account(subject),
 actor_name_snapshot text not null check(length(btrim(actor_name_snapshot))>0),
 posting_id uuid not null,
 assignment_id uuid not null references pu_journey_candidate.assignments(id),
 request_digest text not null check(request_digest~'^[0-9a-f]{64}$'),
 recorded_at timestamptz not null default now(),
 foreign key(issue_id,warehouse_id,catalog_item_id,municipal_day) references public.inventory_issues(id,warehouse_id,catalog_item_id,issued_on),
 foreign key(warehouse_id,unit_id) references public.pharmacy_locations(warehouse_id,unit_id),
 foreign key(lot_id,catalog_item_id,expires_on) references public.pharmacy_lots(id,catalog_item_id,expires_on),
 foreign key(posting_id,unit_id) references public.health_professional_postings(id,unit_id),
 check(occurred_on<=municipal_day),
 check(loss_kind<>'expired' or expires_on<occurred_on)
);
alter table pu_entry.pharmacy_stock_losses enable row level security;
revoke all on table pu_entry.pharmacy_stock_losses from public,anon,authenticated;
create unique index pharmacy_loss_document_r24 on pu_entry.pharmacy_stock_losses(warehouse_id,lot_id,lower(btrim(document_reference)));
create index pharmacy_loss_lot_r24 on pu_entry.pharmacy_stock_losses(warehouse_id,lot_id);
create index pharmacy_loss_history_r24 on pu_entry.pharmacy_stock_losses(warehouse_id,recorded_at desc,id);
