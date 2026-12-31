-- S03.3: link previous operational visits/returns to existing canonical contacts/tasks;
-- add care-cycle metadata to the existing canonical followups, search and demands.
alter table public.acs_contacts add column occurrence_precision text not null default 'timestamp' check(occurrence_precision in ('timestamp','date')),add column occurred_on date;
-- The visit's known civil date is represented by its municipal midnight anchor, not an asserted clock time.
insert into public.acs_contacts(id,operation_key,posting_id,lot_id,household_id,occurred_at,modality,outcome,occurrence_precision,occurred_on)
select v.id,v.id,v.posting_id,case when v.household_id is null then v.lot_id end,v.household_id,
       v.visit_date::timestamp at time zone i.civil_timezone,
       case v.modality when 'PRESENCIAL' then 'in_person' when 'TELEFONE' then 'phone' else 'notice' end,
       case v.outcome when 'REALIZADA' then 'completed' when 'RECUSA' then 'refused' when 'AUSENTE' then 'absent' else 'other' end,'date',v.visit_date
from pu_entry.acs_visits v cross join public.municipal_installation i;
insert into public.acs_contact_people(contact_id,person_id) select id,person_id from pu_entry.acs_visits where person_id is not null;
insert into public.acs_contact_reasons(contact_id,reason_kind) select id,case purpose when 'CADASTRO' then 'registration' when 'ACOMPANHAMENTO' then 'followup' when 'BUSCA_ATIVA' then 'active_search' when 'ORIENTACAO' then 'orientation' else 'other' end from pu_entry.acs_visits;
insert into public.acs_return_tasks(id,contact_id) select id,visit_id from pu_entry.acs_returns;
alter table pu_entry.acs_visits add constraint acs_visits_contact_s033_fk foreign key(id) references public.acs_contacts(id) deferrable initially deferred;
alter table pu_entry.acs_returns add constraint acs_returns_task_s033_fk foreign key(id) references public.acs_return_tasks(id) deferrable initially deferred;

alter table public.acs_followups
 add column category text check(category in ('GESTACAO','CRIANCA','IDOSO','HIPERTENSAO','DIABETES','ACESSO_ATENDIMENTO','MEDICAMENTO','RISCO_SOCIAL','VACINA','CONSULTA','EXAME','FALTA','PRE_NATAL','CRONICO','OUTRO')),
 add column state text not null default 'ABERTO' check(state in ('ABERTO','ENCERRADO')),
 add column revision bigint not null default 0,
 add column opened_by uuid references pu_entry.account(subject),
 add column posting_id uuid references public.health_professional_postings(id),
 add column assignment_id uuid references pu_journey_candidate.assignments(id),
 add column updated_at timestamptz not null default now(),
 add column next_due date,
 add column next_action text,
 add column closed_at timestamptz,
 add column closing_reason text;
create unique index acs_followup_active_s033 on public.acs_followups(person_id,category) where state='ABERTO' and category is not null;
create table pu_entry.acs_followup_events(
 id uuid primary key default gen_random_uuid(),followup_id uuid not null references public.acs_followups(id),
 revision bigint not null,actor uuid not null references pu_entry.account(subject),
 posting_id uuid not null references public.health_professional_postings(id),assignment_id uuid not null references pu_journey_candidate.assignments(id),
 occurred_on date not null,action text not null check(action in ('ABRIR','OBSERVAR','REPROGRAMAR','ENCERRAR')),
 source text check(source in ('AUTORRELATO','OBSERVACAO')),barrier text check(barrier in ('TRANSPORTE','HORARIO','MEDICAMENTO','AGENDAMENTO','INFORMACAO','RECUSA','AUSENCIA','OUTRA','SEM_BARREIRA','NAO_INFORMADA')),
 report text,guidance text,next_due date,next_action text,reason text,contact_id uuid references public.acs_contacts(id),
 created_at timestamptz not null default now(),unique(followup_id,revision)
);
alter table pu_entry.acs_followup_events enable row level security;
revoke all on pu_entry.acs_followup_events from public,anon,authenticated;
alter table public.acs_search_cases add column opened_by uuid references pu_entry.account(subject),add column posting_id uuid references public.health_professional_postings(id),add column assignment_id uuid references pu_journey_candidate.assignments(id);
alter table public.acs_search_events add column actor uuid references pu_entry.account(subject),add column posting_id uuid references public.health_professional_postings(id),add column assignment_id uuid references pu_journey_candidate.assignments(id),add column attempt_outcome text check(attempt_outcome in ('REALIZADA','AUSENTE','NAO_LOCALIZADO','RECUSA','OUTRO'));
alter table public.health_demands add column requested_by uuid references pu_entry.account(subject),add column origin_posting_id uuid references public.health_professional_postings(id),add column origin_assignment_id uuid references pu_journey_candidate.assignments(id),add column origin_followup_id uuid references public.acs_followups(id),add column origin_search_case_id uuid references public.acs_search_cases(id),add constraint health_demand_origin_s033 check(num_nonnulls(origin_followup_id,origin_search_case_id)<=1);
-- Defense in depth; existing RLS and permissions unchanged for all canonical tables.
alter table public.health_services add column revision bigint not null default 0;
