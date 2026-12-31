-- Extend existing canonical services, examinations and regulation; no parallel queues.
alter table public.health_services add constraint health_services_flow_s09 check(care_flow in ('consultation','vaccination','dental','exam','regulation'));
alter table public.health_services drop constraint health_services_flow_s08;
alter table public.health_exam_catalog add column service_id uuid references public.health_services(id),add column requires_sample boolean not null default false;
alter table public.health_exam_orders add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column exam_label_snapshot text,add column official_code_snapshot text,add column official_version_snapshot text,add column requires_sample_snapshot boolean;
alter table public.health_exam_samples add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_exam_reports add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_exam_observations add column reference_label text;
alter table public.health_exam_operation_events add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_regulation_events add column operation_key uuid unique,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column priority_label text check(priority_label in ('routine','priority','urgent')),add column completion_reference text;
alter table public.health_regulation_events add constraint health_regulation_kind_s09 check(event_kind in ('queued','authorized','booked','returned','denied','cancelled','completed','absent','resubmitted'));
alter table public.health_regulation_events drop constraint health_regulation_events_event_kind_check;
alter table public.health_regulation_events add constraint health_regulation_absent_reason_s09 check(event_kind not in ('absent','resubmitted') or nullif(btrim(reason),'') is not null);
create index health_exam_orders_demand_s09 on public.health_exam_orders(demand_id);
create index health_exam_reports_order_s09 on public.health_exam_reports(exam_order_id,revision_no desc);
-- A review is an explicit acknowledgment of a specific report revision, not a diagnosis.
create table public.health_exam_result_reviews(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,
 exam_order_id uuid not null references public.health_exam_orders(id),report_id uuid not null,report_revision integer not null,
 actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),
 reviewed_at timestamptz not null default now(),review_note text,
 foreign key(report_id,exam_order_id,report_revision) references public.health_exam_reports(id,exam_order_id,revision_no),unique(report_id,actor_id)
);
alter table public.health_exam_result_reviews enable row level security;
-- Bind each recorded event to the same canonical demand, order and report.
alter table public.health_exam_orders add constraint health_exam_orders_identity_s09 unique(id,demand_id);
alter table public.health_exam_reports add constraint health_exam_reports_identity_s09 unique(id,exam_order_id);
alter table public.health_exam_operation_events add constraint health_exam_event_order_s09 foreign key(exam_order_id,demand_id) references public.health_exam_orders(id,demand_id);
alter table public.health_exam_operation_events add constraint health_exam_event_report_s09 foreign key(report_id,exam_order_id) references public.health_exam_reports(id,exam_order_id);
alter table public.health_regulation_events add constraint health_regulation_event_actor_s09 check(operation_key is null or (actor_id is not null and assignment_id is not null));
