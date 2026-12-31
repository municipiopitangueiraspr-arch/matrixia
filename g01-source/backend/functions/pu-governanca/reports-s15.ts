import type {DB} from "./service.ts";
import type {Context} from "./acs-field.ts";
import {HEALTH,canManageHealth} from "./health-foundation.ts";
import {validCivilDate} from "./registry-rules.ts";

type Input=Record<string,unknown>;
export const REPORT_OP="health_integrated_report";
// All definitions are fixed and derived from the original factual tables.
// No ad hoc SQL, identifiers, diagnoses, small-cell epidemiology or clinical notes in the response.
export async function integratedHealthReport(q:DB,id:string,ctx:Context,b:Input,PublicError:new(s:string)=>Error){
 const deny=()=>{throw new PublicError("Relatório disponível apenas à gestão da Saúde.")};
 if(!await canManageHealth(q,id,ctx))deny();
 if(!(await q("select 1 from public.municipal_secretariats where code=$1 and active for share",[HEALTH]))[0]||!await canManageHealth(q,id,ctx))deny();
 const [clock]=await q("select civil_timezone tz,(now() at time zone civil_timezone)::date::text today,date_trunc('month',now() at time zone civil_timezone)::date::text month_start from public.municipal_installation");
 if(!clock?.today||!clock.tz)throw new PublicError("Calendário municipal indisponível.");
 const from=b.from??clock.month_start,to=b.to??clock.today;
 if((b.from===undefined)!==(b.to===undefined)||typeof from!=="string"||typeof to!=="string"||!validCivilDate(from,clock.today)||!validCivilDate(to,clock.today)||from>to||Date.parse(to)-Date.parse(from)>365*86400000||Object.keys(b).some(k=>!["op","from","to"].includes(k)))throw new PublicError("Escolha um período válido, de até 366 dias, sem datas futuras.");
 const [row]=await q(`
 with bounds as (select $1::date f,$2::date t,$3::date today,
   ($1::date::timestamp at time zone $4) lo,(($2::date+1)::timestamp at time zone $4) hi),
 encounter_totals as (
  select d.practice_kind,count(*)::int n from public.health_encounters e
  join public.health_encounter_details d on d.encounter_id=e.id cross join bounds b
  where e.ended_at>=b.lo and e.ended_at<b.hi group by d.practice_kind),
 contact_totals as (
  select count(*)::int n,count(*) filter(where c.outcome='completed')::int completed from public.acs_contacts c cross join bounds b
  where coalesce(c.occurred_on,(c.occurred_at at time zone $4)::date) between b.f and b.t),
 visa_totals as (
  select count(*)::int n,count(*) filter(where i.outcome='inspected')::int completed from public.health_visa_inspections i cross join bounds b where i.occurred_on between b.f and b.t),
 active_residences as (
  select r.family_id,r.household_id from public.family_residences r join public.families f on f.id=r.family_id
  where r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()) and f.closed_at is null),
 epi_total as (select count(*)::int n from public.health_epi_cases e cross join bounds b where e.notified_on between b.f and b.t)
 select jsonb_build_object(
  'acs_contacts',(select n from contact_totals),
  'acs_completed',(select completed from contact_totals),
  'acs_search_opened',(select count(*)::int from public.acs_search_cases x where x.opened_at>=b.lo and x.opened_at<b.hi),
  'demands_created',(select count(*)::int from public.health_demands x where x.requested_at>=b.lo and x.requested_at<b.hi),
  'demands_completed',(select count(distinct demand_id)::int from public.health_demand_events x where event_kind='completed' and x.occurred_at>=b.lo and x.occurred_at<b.hi),
  'absence_events',(select count(*)::int from public.health_demand_events x where event_kind='absent' and x.occurred_at>=b.lo and x.occurred_at<b.hi),
  'arrivals',(select count(*)::int from public.health_episodes x where x.arrived_at>=b.lo and x.arrived_at<b.hi),
  'triaged',(select count(distinct episode_id)::int from public.health_triage_records x where x.measured_at>=b.lo and x.measured_at<b.hi),
  'episodes_closed',(select count(*)::int from public.health_episodes x where x.closed_at>=b.lo and x.closed_at<b.hi),
  'encounters_medical',coalesce((select n from encounter_totals where practice_kind='medical'),0),
  'encounters_nursing',coalesce((select n from encounter_totals where practice_kind='nursing'),0),
  'encounters_dental',coalesce((select n from encounter_totals where practice_kind='dental'),0),
  'encounters_psychology',coalesce((select n from encounter_totals where practice_kind='psychology'),0),
  'encounters_physiotherapy',coalesce((select n from encounter_totals where practice_kind='physiotherapy'),0),
  'encounters_nutrition',coalesce((select n from encounter_totals where practice_kind='nutrition'),0),
  'encounters_specialist',coalesce((select n from encounter_totals where practice_kind='specialist'),0),
  'procedures',(select count(*)::int from public.health_performed_procedures x where x.performed_at>=b.lo and x.performed_at<b.hi),
  'local_prescriptions',(select count(*)::int from public.health_prescriptions x where source_kind='local' and x.issued_at>=b.lo and x.issued_at<b.hi),
  'dispensations',(select count(*)::int from public.pharmacy_dispensations x where x.dispensed_on between b.f and b.t),
  'vaccines_applied',(select count(*)::int from public.health_vaccination_records x where record_kind='administered' and x.occurred_on between b.f and b.t),
  'vaccines_historical',(select count(*)::int from public.health_vaccination_records x where record_kind='historical' and x.recorded_at>=b.lo and x.recorded_at<b.hi),
  'exam_orders',(select count(*)::int from public.health_exam_orders x where x.requested_at>=b.lo and x.requested_at<b.hi),
  'exam_samples',(select count(*)::int from public.health_exam_samples x where x.collected_at>=b.lo and x.collected_at<b.hi),
  'exam_reports',(select count(*)::int from public.health_exam_reports x where revision_no=1 and x.received_at>=b.lo and x.received_at<b.hi),
  'regulation_requests',(select count(*)::int from public.health_regulation_cases x where x.requested_at>=b.lo and x.requested_at<b.hi),
  'regulation_completed',(select count(distinct case_id)::int from public.health_regulation_events x where event_kind='completed' and x.occurred_at>=b.lo and x.occurred_at<b.hi),
  'transport_requests',(select count(*)::int from public.health_transport_requests x where x.requested_at>=b.lo and x.requested_at<b.hi),
  'transport_departures',(select count(distinct trip_id)::int from public.health_transport_events x where event_kind='departed' and x.occurred_at>=b.lo and x.occurred_at<b.hi),
  'transport_closed',(select count(distinct trip_id)::int from public.health_transport_events x where event_kind='closed' and x.occurred_at>=b.lo and x.occurred_at<b.hi),
  'ace_visits',(select count(*)::int from public.ace_inspections x where coalesce(x.visit_on,(x.occurred_at at time zone $4)::date) between b.f and b.t),
  'ace_inspected',(select count(*)::int from public.ace_inspections x where outcome='inspected' and coalesce(x.visit_on,(x.occurred_at at time zone $4)::date) between b.f and b.t),
  'ovitrap_collections',(select count(*)::int from public.ace_ovitrap_cycles x where collection_status='collected' and collection_on between b.f and b.t),
  'epidemiology_notifications',(select case when n<5 then null else (n/5)*5 end from epi_total),
  'sanitary_inspections',(select n from visa_totals),
  'sanitary_completed',(select completed from visa_totals)
 ) period,
 jsonb_build_object(
  'units',(select count(*)::int from public.health_units h join public.municipal_service_units u on u.id=h.unit_id and u.active join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code and d.active),
  'teams',(select count(*)::int from public.health_teams t join public.municipal_service_units u on u.id=t.unit_id and u.active join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code and d.active),
  'microareas',(select count(distinct microarea_id)::int from public.health_team_microareas x where valid_from<=now() and (valid_until is null or valid_until>now())),
  'professionals_with_posting',(select count(distinct professional_id)::int from public.health_professional_postings x where valid_from<=now() and (valid_until is null or valid_until>now())),
  'households_with_families',(select count(distinct household_id)::int from active_residences),
  'families',(select count(distinct family_id)::int from active_residences),
  'registered_residents',(select count(distinct m.person_id)::int from public.family_memberships m join active_residences r on r.family_id=m.family_id where m.valid_from<=now() and (m.valid_until is null or m.valid_until>now())),
  'open_demands',(select count(*)::int from public.health_demands d left join lateral(select event_kind from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'requested') in ('requested','accepted','returned','resubmitted','scheduled','rescheduled')),
  'open_episodes',(select count(*)::int from public.health_episodes where closed_at is null),
  'acs_returns_overdue',(select count(*)::int from pu_entry.acs_returns where state='PENDENTE' and due_date<b.today),
  'acs_followups_overdue',(select count(*)::int from public.acs_followups where state='ABERTO' and next_due<b.today),
  'vaccination_overdue',(select count(*)::int from public.health_vaccination_followups where fulfilled_by is null and due_on<b.today),
  'ace_returns_overdue',(select count(*)::int from public.ace_inspections i left join lateral(select event_kind,due_on from public.ace_return_events where inspection_id=i.id order by sequence_no desc limit 1)e on true where i.return_on is not null and coalesce(e.event_kind,'pending') in ('pending','rescheduled') and coalesce(e.due_on,i.return_on)<b.today),
  'search_open',(select count(*)::int from public.acs_search_cases c left join lateral(select event_kind from public.acs_search_events where case_id=c.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'opened') not in ('refused','resolved')),
  'regulation_open',(select count(*)::int from public.health_regulation_cases c left join lateral(select event_kind from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'queued') in ('queued','authorized','booked','returned')),
  'sanitary_pending',(select count(*)::int from public.health_visa_pending p left join lateral(select event_kind from public.health_visa_pending_events where pending_id=p.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'pending') in ('pending','rescheduled')),
  'sanitary_overdue',(select count(*)::int from public.health_visa_pending p left join lateral(select event_kind,due_on from public.health_visa_pending_events where pending_id=p.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'pending') in ('pending','rescheduled') and coalesce(e.due_on,p.due_on)<b.today)
 ) current
 from bounds b`,[from,to,clock.today,clock.tz]);
 return {from,to,today:clock.today,scope:"municipal",period:row.period,current:row.current};
}
