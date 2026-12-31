-- Reuse canonical prescription, procurement and inventory records. No extra stock ledger.
alter table public.pharmacy_products add column dispensing_class text not null default 'pending' check(dispensing_class in ('pending','ordinary','restricted')),add column classified_by uuid references pu_entry.account(subject),add column classified_at timestamptz;
alter table public.health_prescriptions add column target_warehouse_id uuid references public.pharmacy_locations(warehouse_id),add column issuer_subject uuid references pu_entry.account(subject),add column issuer_posting_id uuid references public.health_professional_postings(id),add column issuer_assignment_id uuid references pu_journey_candidate.assignments(id),add column valid_until date,add column cancelled_at timestamptz,add column cancelled_by uuid references pu_entry.account(subject),add column cancellation_reason text;
alter table public.pharmacy_dispensations add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.pharmacy_operation_events add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
create index health_rx_target_s06 on public.health_prescriptions(target_warehouse_id,issued_at desc);
create index health_rx_encounter_s06 on public.health_prescriptions(encounter_id);
create index pharmacy_dispense_line_s06 on public.pharmacy_dispense_lots(prescription_line_id);
create index pharmacy_dispense_lot_s06 on public.pharmacy_dispense_lots(warehouse_id,lot_id);
-- Preserve precisely what the prescriber selected, even if catalogue labels change.
alter table public.health_prescription_lines add column product_label text,add column measure_unit_snapshot text,add column strength_snapshot text,add column form_snapshot text;
