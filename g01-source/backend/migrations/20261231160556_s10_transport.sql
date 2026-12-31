-- Transport uses the four pre-existing canonical trip/passenger/event tables.
-- There is no municipal vehicle registry in the existing schema; establish one reusable registry.
create table public.municipal_fleet_vehicles(
 id uuid primary key default gen_random_uuid(),unit_id uuid not null references public.municipal_service_units(id),
 plate text not null unique check(plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),display_name text not null check(length(btrim(display_name))>=3),
 passenger_capacity int not null check(passenger_capacity between 1 and 60),active boolean not null default true,
 created_at timestamptz not null default now(),unique(id,unit_id)
);
alter table public.municipal_fleet_vehicles enable row level security;
create table public.health_transport_drivers(
 id uuid primary key default gen_random_uuid(),unit_id uuid not null references public.health_units(unit_id),subject uuid not null references pu_entry.account(subject),
 license_category text not null check(license_category in ('B','C','D','E')),valid_until date not null,active boolean not null default true,
 verified_at timestamptz not null default now(),verified_by uuid not null references pu_entry.account(subject),verification_assignment uuid not null references pu_journey_candidate.assignments(id),
 unique(unit_id,subject),unique(id,unit_id,subject)
);
alter table public.health_transport_drivers enable row level security;
-- An explicit non-clinical request references the exact confirmed booking.
alter table public.health_regulation_events add constraint regulation_event_identity_s10 unique(case_id,sequence_no,demand_id,schedule_event_id,scheduled_for);
create table public.health_transport_requests(
 id uuid primary key default gen_random_uuid(),operation_key uuid not null unique,
 demand_id uuid not null,person_id uuid not null,case_id uuid not null,reg_sequence int not null,schedule_event_id uuid not null,scheduled_for timestamptz not null,
 destination_label text not null check(length(btrim(destination_label))>=3),pickup_label text not null check(length(btrim(pickup_label))>=3),
 target_unit_id uuid not null references public.health_units(unit_id),needs_return boolean not null,companion_count int not null check(companion_count between 0 and 3),
 requested_at timestamptz not null default now(),actor_id uuid not null references pu_entry.account(subject),assignment_id uuid not null references pu_journey_candidate.assignments(id),
 cancelled_at timestamptz,cancellation_reason text,cancelled_by uuid references pu_entry.account(subject),
 foreign key(demand_id,person_id) references public.health_demands(id,person_id),
 foreign key(case_id,reg_sequence,demand_id,schedule_event_id,scheduled_for) references public.health_regulation_events(case_id,sequence_no,demand_id,schedule_event_id,scheduled_for),
 unique(id,demand_id,person_id),unique(id,target_unit_id),
 check((cancelled_at is null)=(cancellation_reason is null) and (cancelled_at is null)=(cancelled_by is null))
);
alter table public.health_transport_requests enable row level security;
create unique index health_transport_booking_active_s10 on public.health_transport_requests(demand_id,schedule_event_id) where cancelled_at is null;
alter table public.health_transport_trips add column vehicle_id uuid,add column driver_authorization_id uuid,add column driver_subject uuid,add column planned_end_at timestamptz,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column vehicle_label_snapshot text,add column driver_name_snapshot text;
alter table public.health_transport_trips add constraint transport_trip_vehicle_s10 foreign key(vehicle_id,unit_id) references public.municipal_fleet_vehicles(id,unit_id);
alter table public.health_transport_trips add constraint transport_trip_driver_s10 foreign key(driver_authorization_id,unit_id,driver_subject) references public.health_transport_drivers(id,unit_id,subject);
alter table public.health_transport_trips add constraint transport_trip_plan_s10 check((vehicle_id is null and driver_authorization_id is null and driver_subject is null and planned_end_at is null) or (vehicle_id is not null and driver_authorization_id is not null and driver_subject is not null and planned_end_at>planned_departure_at and capacity is not null and origin_label is not null and leg is not null and actor_id is not null and assignment_id is not null));
alter table public.health_transport_trips add constraint transport_trip_unit_identity_s10 unique(id,unit_id);
alter table public.health_transport_passengers add column request_id uuid,add column reserved_seats int check(reserved_seats between 1 and 4),add column unit_id uuid,add column operation_key uuid unique,add column outbound_passenger_id uuid,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_transport_passengers add constraint transport_passenger_identity_s10 unique(id,request_id);
alter table public.health_transport_passengers add constraint transport_passenger_request_s10 foreign key(request_id,demand_id,person_id) references public.health_transport_requests(id,demand_id,person_id);
alter table public.health_transport_passengers add constraint transport_passenger_unit_s10 foreign key(request_id,unit_id) references public.health_transport_requests(id,target_unit_id);
alter table public.health_transport_passengers add constraint transport_passenger_trip_unit_s10 foreign key(trip_id,unit_id) references public.health_transport_trips(id,unit_id);
alter table public.health_transport_passengers add constraint transport_passenger_return_s10 foreign key(outbound_passenger_id,request_id) references public.health_transport_passengers(id,request_id);
alter table public.health_transport_passengers add constraint transport_passenger_record_s10 check(request_id is null or (reserved_seats is not null and unit_id is not null and operation_key is not null and actor_id is not null and assignment_id is not null and (outbound_passenger_id is null or outbound_passenger_id<>id)));
alter table public.health_transport_events add column operation_key uuid unique,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.health_transport_passenger_events add column operation_key uuid unique,add column actor_id uuid references pu_entry.account(subject),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column companions_boarded int check(companions_boarded between 0 and 3);
alter table public.health_transport_passenger_events add constraint transport_passenger_kind_s10 check(event_kind in ('boarded','absent','refused','disembarked','removed','unboarded'));
alter table public.health_transport_passenger_events drop constraint health_transport_passenger_events_event_kind_check;
alter table public.health_transport_passenger_events add constraint transport_passenger_reason_s10 check(event_kind not in ('removed','unboarded') or nullif(btrim(reason),'') is not null);
create index health_transport_requests_unit_s10 on public.health_transport_requests(target_unit_id,scheduled_for);
create index health_transport_trip_driver_s10 on public.health_transport_trips(driver_subject,planned_departure_at);
create index health_transport_passengers_request_s10 on public.health_transport_passengers(request_id);
alter table public.health_transport_trips add constraint transport_trip_end_required_s10 check(vehicle_id is null or planned_end_at is not null);
alter table public.health_transport_trips add constraint transport_trip_return_unit_s10 foreign key(outbound_trip_id,unit_id) references public.health_transport_trips(id,unit_id);
alter table public.health_transport_events add constraint transport_trip_event_actor_s10 check(operation_key is null or (actor_id is not null and assignment_id is not null));
alter table public.health_transport_passenger_events add constraint transport_passenger_event_actor_s10 check(operation_key is null or (actor_id is not null and assignment_id is not null and (event_kind='boarded')=(companions_boarded is not null)));
