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
 // Lightweight revalidation for a visible report: the exact same institution check,
 // without recalculating facts. Reject all other fields in this mode.
 if(b.check===true){
  if(Object.keys(b).some(k=>!["op","check"].includes(k)))throw new PublicError("Consulta de acesso inválida.");
  return {authorized:true};
 }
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
 epi_total as (select count(*)::int n from public.health_epi_cases e cross join bounds b where e.notified_on between b.f and b.t),
 health_units_active as (
  select h.unit_id from public.health_units h join public.municipal_service_units u on u.id=h.unit_id and u.active
  join public.municipal_departments d on d.code=u.department_code and d.secretariat_code=u.secretariat_code and d.active),
 map_setup as (
  select s.current_id,
    exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=s.current_id and l.label='Lotes_Urbanos' and v.sec=$5) lots_shared,
    exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=s.current_id and l.label='Edificacoes' and v.sec=$5) buildings_shared,
    exists(select 1 from public.territory_lot_sources ls where ls.map_version_id=s.current_id) lots_available,
    exists(select 1 from public.territory_lot_sources ls join public.territory_lot_microareas a on a.lot_id=ls.lot_id and a.valid_from<=now() and a.valid_until is null
      join public.health_team_microareas t on t.microarea_id=a.microarea_id and t.valid_from<=now() and t.valid_until is null
      join health_units_active hu on hu.unit_id=t.unit_id where ls.map_version_id=s.current_id) assigned_lots
  from pu_entry.map_state s where s.singleton),
 overdue_acs_returns as (
  select r.id, v.lot_id,v.microarea_id,v.household_id,v.person_id from pu_entry.acs_returns r
  join pu_entry.acs_visits v on v.id=r.visit_id cross join bounds b
  where r.state='PENDENTE' and r.due_date<b.today),
 territorial_reconciliation as (
  select count(*)::int total,count(*) filter(where exists(
    select 1 from map_setup ms join public.territory_lot_sources ls on ls.map_version_id=ms.current_id and ls.lot_id=r.lot_id
    join public.territory_lot_microareas a on a.lot_id=ls.lot_id and a.microarea_id=r.microarea_id and a.valid_from<=now() and a.valid_until is null
    where (r.household_id is null or exists(
      select 1 from public.territory_households h join public.territory_building_sources bs on bs.building_id=h.building_id and bs.map_version_id=ms.current_id
      where h.id=r.household_id and h.lot_id=r.lot_id and (r.person_id is null or exists(
        select 1 from public.family_residences fr join public.families f on f.id=fr.family_id and f.closed_at is null
        join public.family_memberships fm on fm.family_id=f.id and fm.valid_until is null and fm.valid_from<=now()
        where fr.household_id=h.id and fr.valid_until is null and fr.valid_from<=now() and fm.person_id=r.person_id
      ))
    ))
  ))::int linked from overdue_acs_returns r
 )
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
  'acs_returns_overdue',(select total from territorial_reconciliation),
  'acs_followups_overdue',(select count(*)::int from public.acs_followups where state='ABERTO' and next_due<b.today),
  'vaccination_overdue',(select count(*)::int from public.health_vaccination_followups where fulfilled_by is null and due_on<b.today),
  'ace_returns_overdue',(select count(*)::int from public.ace_inspections i left join lateral(select event_kind,due_on from public.ace_return_events where inspection_id=i.id order by sequence_no desc limit 1)e on true where i.return_on is not null and coalesce(e.event_kind,'pending') in ('pending','rescheduled') and coalesce(e.due_on,i.return_on)<b.today),
  'search_open',(select count(*)::int from public.acs_search_cases c left join lateral(select event_kind from public.acs_search_events where case_id=c.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'opened') not in ('refused','resolved')),
  'regulation_open',(select count(*)::int from public.health_regulation_cases c left join lateral(select event_kind from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'queued') in ('queued','authorized','booked','returned')),
  'sanitary_pending',(select count(*)::int from public.health_visa_pending p left join lateral(select event_kind from public.health_visa_pending_events where pending_id=p.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'pending') in ('pending','rescheduled')),
  'sanitary_overdue',(select count(*)::int from public.health_visa_pending p left join lateral(select event_kind,due_on from public.health_visa_pending_events where pending_id=p.id order by sequence_no desc limit 1)e on true where coalesce(e.event_kind,'pending') in ('pending','rescheduled') and coalesce(e.due_on,p.due_on)<b.today)
 ) current,
 jsonb_build_object(
  'unit',exists(select 1 from health_units_active),
  'team',exists(select 1 from public.health_teams t join health_units_active u on u.unit_id=t.unit_id),
  'map_published',coalesce((select current_id is not null from map_setup),false),
  'lots_shared',coalesce((select lots_shared from map_setup),false),
  'buildings_shared',coalesce((select buildings_shared from map_setup),false),
  'lots_available',coalesce((select lots_available from map_setup),false),
  'assigned_lots',coalesce((select assigned_lots from map_setup),false),
  'service',exists(select 1 from public.health_services where active),
  'consultation_service',exists(select 1 from public.health_services where active and care_flow='consultation'),
  'triage_room',exists(select 1 from public.health_rooms r join health_units_active u on u.unit_id=r.unit_id where r.kind='triage'),
  'consultation_room',exists(select 1 from public.health_rooms r join health_units_active u on u.unit_id=r.unit_id where r.kind='consultation'),
  'dental_service',exists(select 1 from public.health_services where active and care_flow='dental'),
  'nursing_service',exists(select 1 from public.health_services where active and care_flow='nursing'),
  'nursing_room',exists(select 1 from public.health_rooms r join health_units_active u on u.unit_id=r.unit_id where r.kind='nursing'),
  'psychology_service',exists(select 1 from public.health_services where active and care_flow='psychology'),
  'physiotherapy_service',exists(select 1 from public.health_services where active and care_flow='physiotherapy'),
  'nutrition_service',exists(select 1 from public.health_services where active and care_flow='nutrition'),
  'procedure_catalog',exists(select 1 from public.health_procedure_catalog),
  'pharmacy_location',exists(select 1 from public.pharmacy_locations l join health_units_active u on u.unit_id=l.unit_id),
  'pharmacy_product',exists(select 1 from public.pharmacy_products where dispensing_class='ordinary'),
  'vaccination_service',exists(select 1 from public.health_services where active and care_flow='vaccination'),
  'vaccination_catalog',exists(select 1 from public.health_immunobiologicals where catalog_item_id is not null),
  'exam_service',exists(select 1 from public.health_services where active and care_flow='exam'),
  'exam_catalog',exists(select 1 from public.health_exam_catalog e join public.health_services s on s.id=e.service_id and s.active and s.care_flow='exam'),
  'regulation_service',exists(select 1 from public.health_services where active and care_flow='regulation'),
  'transport_vehicle',exists(select 1 from public.municipal_fleet_vehicles v join health_units_active u on u.unit_id=v.unit_id where v.active),
  'transport_driver',exists(select 1 from public.health_transport_drivers d join health_units_active u on u.unit_id=d.unit_id where d.active and d.valid_until>=b.today),
  'ovitrap_site',exists(select 1 from public.ace_ovitrap_sites a join health_units_active u on u.unit_id=a.unit_id where a.retired_at is null),
  'epi_catalog',exists(select 1 from public.health_epi_catalog c join health_units_active u on u.unit_id=c.target_unit_id where c.active),
  'visa_authority',exists(select 1 from public.health_visa_authorities a join health_units_active u on u.unit_id=a.unit_id where a.starts_on<=b.today and a.ends_on>=b.today and a.revoked_at is null)
 ) preparation,
 (select case when coalesce((select current_id is not null and lots_shared and buildings_shared and lots_available from map_setup),false)
   then jsonb_build_object('linked',linked,'review',total-linked)
   else null end from territorial_reconciliation) territorial_returns
 from bounds b`,[from,to,clock.today,clock.tz,HEALTH]);
 return {from,to,today:clock.today,scope:"municipal",period:row.period,current:row.current,preparation:row.preparation,territorial_returns:row.territorial_returns};
}
