import {queuePage} from "./queue-pagination.ts";
import type {DB} from "./service.ts";
import {validCivilDate} from "./registry-rules.ts";
type Input=Record<string,unknown>;
type Scope={assignment:string;posting:string|null;unit_id:string;department:string;role:string};
type Args={q:DB;id:string;op:string;b:Input;scope:Scope;today:string;must:(v:unknown,m?:string)=>void;finish?:(r:Input,m:Input)=>Promise<any>;digest?:string};
export const TRANSPORT_READS=new Set(["ubs_transport_list","ubs_transport_work_summary","ubs_transport_trip_detail"]);
export const TRANSPORT_WRITES=new Set(["ubs_transport_request","ubs_transport_request_cancel","ubs_transport_vehicle_create","ubs_transport_vehicle_active","ubs_transport_driver_verify","ubs_transport_driver_active","ubs_transport_trip_create","ubs_transport_assign","ubs_transport_remove","ubs_transport_trip_cancel","ubs_transport_trip_event","ubs_transport_passenger_event"]);
export function transportAllowed(op:string,role:string){if(op==="ubs_transport_request")return role==="regulation_ops";if(op==="ubs_transport_request_cancel")return role==="regulation_ops"||role==="transport_manage";if(TRANSPORT_READS.has(op))return role==="transport_manage"||role==="transport_driver";if(["ubs_transport_trip_event","ubs_transport_passenger_event"].includes(op))return role==="transport_driver";return role==="transport_manage"}
const uid=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const norm=(x:unknown)=>String(x??"").trim().toLocaleLowerCase("pt-BR");
export async function transportS10({q,id,op,b,scope,today,must,finish}:Args){
 must(transportAllowed(op,scope.role),"Atividade de transporte indisponível para sua competência.");
 const one=async(s:string,a:unknown[]=[]) => (await q(s,a))[0],u=scope.unit_id,manager=scope.role==="transport_manage",reg=scope.role==="regulation_ops",driver=scope.role==="transport_driver";
 function text(v:unknown,n=160){must(typeof v==="string"&&v.trim().length>=3&&v.trim().length<=n&&!/[\u0000-\u001f]/.test(v),"Confira o texto informado.");return String(v).trim()}
 function number(v:unknown,min:number,max:number){must((typeof v==="number"||typeof v==="string")&&String(v).trim()!==""&&Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max,"Confira a quantidade.");return Number(v)}
 async function civil(day:unknown,time:unknown){must(typeof day==="string"&&validCivilDate(day,"9999-12-31")&&typeof time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),"Confira data e horário.");return (await one("select (($1::date+$2::time) at time zone 'America/Sao_Paulo') as at",[day,time])).at}
 const currentBooking=`exists(select 1 from public.health_regulation_events e where e.case_id=r.case_id and e.sequence_no=r.reg_sequence and e.event_kind='booked' and e.sequence_no=(select max(z.sequence_no) from public.health_regulation_events z where z.case_id=r.case_id))`;
 const reqSql=`select r.id,r.demand_id,r.person_id,r.target_unit_id,r.scheduled_for,r.destination_label,r.pickup_label,r.needs_return,r.companion_count,r.requested_at,r.cancelled_at,r.cancellation_reason,pm.full_name,pm.preferred_name,not (${currentBooking}) stale,
 (select count(*)::int from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)te on true left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on true where p.request_id=r.id and t.leg in ('outbound','single') and coalesce(te.event_kind,'planned')<>'cancelled' and coalesce(pe.event_kind,'pending') not in ('removed','absent','refused')) outbound_count,
 (select count(*)::int from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)te on true left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on true where p.request_id=r.id and t.leg='return' and coalesce(te.event_kind,'planned')<>'cancelled' and coalesce(pe.event_kind,'pending') not in ('removed','absent','refused')) return_count,
 (select t.id from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)te on true left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on true where p.request_id=r.id and t.leg='outbound' and coalesce(te.event_kind,'planned')<>'cancelled' and coalesce(pe.event_kind,'pending') not in ('removed','absent','refused') order by t.planned_departure_at desc limit 1) outbound_trip_id,
 exists(select 1 from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on pe.event_kind='disembarked' where p.request_id=r.id and t.leg in ('outbound','single')) outbound_done,
 exists(select 1 from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on pe.event_kind='disembarked' where p.request_id=r.id and t.leg='return') return_done
 from public.health_transport_requests r join public.person_master pm on pm.id=r.person_id`;
 async function request(x:unknown){must(uid(x));const r=await one(reqSql+" where r.id=$1 and r.target_unit_id=$2",[x,u]);must(r,"Solicitação fora da unidade de transporte.");return r}
 const tripSql=`select t.id,t.unit_id,t.origin_label,t.destination_label,t.leg,t.outbound_trip_id,t.planned_departure_at,t.planned_end_at,t.capacity,t.vehicle_id,t.driver_subject,t.driver_authorization_id,t.vehicle_label_snapshot,t.driver_name_snapshot,coalesce(e.event_kind,'planned') stage,coalesce(e.sequence_no,0)::text revision,
 (select coalesce(sum(p.reserved_seats),0)::int from public.health_transport_passengers p left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)z on true where p.trip_id=t.id and coalesce(z.event_kind,'pending') not in ('removed','absent','refused')) reserved_seats
 from public.health_transport_trips t left join lateral(select event_kind,sequence_no from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)e on true where t.unit_id=$1 and t.vehicle_id is not null${driver?" and t.driver_subject=$2":""}`;
 const tripArgs=driver?[u,id]:[u];
 async function trip(x:unknown){must(uid(x));const r=await one(tripSql+" and t.id=$"+(tripArgs.length+1),[...tripArgs,x]);must(r,"Viagem indisponível para sua atribuição.");return r}
 const passengerSql=`select p.id,p.trip_id,p.request_id,p.outbound_passenger_id,p.reserved_seats,pm.full_name,pm.preferred_name,r.pickup_label,r.companion_count,r.needs_return,r.scheduled_for,not (${currentBooking}) stale,coalesce(e.event_kind,'pending') stage,coalesce(e.sequence_no,0)::text revision,
 (select companions_boarded from public.health_transport_passenger_events where passenger_id=p.id and event_kind='boarded' order by sequence_no desc limit 1) companions_boarded
 from public.health_transport_passengers p join public.health_transport_requests r on r.id=p.request_id join public.person_master pm on pm.id=p.person_id left join lateral(select * from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)e on true where p.trip_id=$1`;
 const passengers=(t:string)=>q(passengerSql+" order by pm.full_name,p.id",[t]);
 async function driverOptions(){return q(`select distinct a.subject,a.name from pu_entry.account a join pu_entry.account_origin ao on ao.subject=a.subject and ao.valid_until is null
 join pu_entry.placement pl on pl.id=ao.placement_id and pl.subject=a.subject and pl.unit_id=$1 and pl.role='operacional'
 join pu_entry.placement_history ph on ph.id=pl.id and ph.subject=pl.subject and ph.closed_at is null
 join pu_journey_candidate.assignments g on g.recipient=a.subject and g.origin_id=ao.id and g.employment_id=pl.id and g.activation_revision=a.activation_revision
 join pu_journey_candidate.offers o on o.id=g.offer_id and o.destination=pl.sec and o.code='saude.transporte.motorista' and o.version=1
 join pu_journey_candidate.catalog c on c.code=o.code and c.state in ('published','updating') and not c.blocked
 join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version and v.contract_key=o.code||'.v1' and not v.blocked
 join pu_journey_candidate.offer_resources z on z.offer_id=o.id and z.resource_id=g.resource_id and z.department_code=$2
 where a.active and not a.provisional and a.pending_reset is null and g.resource_id=$1 and pl.sec='saude_vigilancia_sanitaria' and g.origin_destination_snapshot=pl.sec and o.review_generation=c.review_generation and g.revoked_at is null and o.withdrawn_at is null and g.starts_at<=now() and now()<g.ends_at and o.starts_at<=now() and now()<o.ends_at order by a.name,a.subject`,[u,scope.department])}
 const vehicles=()=>q("select id,plate,display_name,passenger_capacity,active from public.municipal_fleet_vehicles where unit_id=$1 order by active desc,display_name,plate",[u]);
 const drivers=()=>q("select d.id,d.subject,d.license_category,d.valid_until::text,d.active,a.name from public.health_transport_drivers d join pu_entry.account a on a.subject=d.subject where d.unit_id=$1 order by d.active desc,a.name",[u]);
 if(op==="ubs_transport_work_summary"){
  const dateParam="$"+(tripArgs.length+1);
  const [trips]=await q(`select count(*) filter(where stage='planned' and (planned_departure_at at time zone 'America/Sao_Paulo')::date=${dateParam}::date)::int planned_today,
    count(*) filter(where stage in ('departed','arrived'))::int in_progress from (${tripSql}) work`,[...tripArgs,today]);
  const common={role:scope.role,today,planned_today:trips.planned_today,in_progress:trips.in_progress};
  if(!manager)return common;
  const [requests]=await q(`select count(*) filter(where cancelled_at is null and not stale and outbound_count=0 and not outbound_done)::int awaiting_trip,
    count(*) filter(where cancelled_at is null and needs_return and outbound_done and return_count=0 and not return_done)::int awaiting_return,
    count(*) filter(where cancelled_at is null and stale and not outbound_done)::int requires_review
    from (${reqSql} where r.target_unit_id=$1) work`,[u]);
  return {...common,awaiting_trip:requests.awaiting_trip,awaiting_return:requests.awaiting_return,requires_review:requests.requires_review};
 }
 if(op==="ubs_transport_list"){
 const section=b.section??"trips",state=b.filter??"all";must(["requests","trips"].includes(String(section))&&["active","all"].includes(String(state)),"Confira os filtros.");
 const params=(name:string)=>section===name?b:{page:1,page_size:b.page_size??200};
 const trips=await queuePage(q,tripSql,tripArgs,params("trips"),must,{fields:["destination_label","origin_label","vehicle_label_snapshot","driver_name_snapshot"],order:"planned_departure_at desc,id",where:section==="trips"&&state==="active"?"stage not in ('closed','cancelled')":"true"});
 const requests=manager?await queuePage(q,reqSql+" where r.target_unit_id=$1",[u],params("requests"),must,{fields:["full_name","preferred_name","destination_label","pickup_label"],order:"scheduled_for,id",where:section==="requests"&&state==="active"?"cancelled_at is null and not (return_done or not needs_return and outbound_done)":"true"}):null;
 return {today,trips:trips.rows,requests:requests?.rows??[],pages:{trips:trips.meta,requests:requests?.meta??null},vehicles:manager?await vehicles():[],drivers:manager?await drivers():[],driver_options:manager?await driverOptions():[]}
 }
 if(op==="ubs_transport_trip_detail"){const t=await trip(b.trip);
 const candidateBase=t.leg==="return"?
  "select * from ("+reqSql+" where r.target_unit_id=$1) x where x.cancelled_at is null and x.needs_return and x.outbound_trip_id=$2::uuid and x.return_count=0":
  "select * from ("+reqSql+" where r.target_unit_id=$1) x where x.cancelled_at is null and not x.stale and x.outbound_count=0 and lower(trim(x.destination_label))=lower(trim($2::text)) and ($3::boolean or not x.needs_return)";
 const candidates=manager&&t.stage==="planned"?await queuePage(q,candidateBase,t.leg==="return"?[u,t.outbound_trip_id]:[u,t.destination_label,t.leg==="outbound"],{page:b.candidate_page??1,page_size:b.candidate_page_size??40,query:b.candidate_query??""},must,{fields:["full_name","preferred_name","destination_label","pickup_label"],order:"scheduled_for,id"}):null;
 // Candidate rows are always restricted to the current unit and filtered by the same eligibility rules as assignment.
 return {trip:t,passengers:await passengers(t.id),history:await q("select sequence_no,event_kind,occurred_at,reason from public.health_transport_events where trip_id=$1 order by sequence_no desc limit 100",[t.id]),candidate_rows:candidates?.rows??[],candidate_page:candidates?.meta??null}
 }
 async function finishRecord(object:string,record:string,extra:Input={}){return finish!({ok:true,id:record,...extra},{object,record,...extra})}
 if(op==="ubs_transport_request"){
  must(reg&&uid(b.demand)&&uid(b.target_unit));const d=await one(`select d.id,d.person_id,c.id case_id,e.sequence_no,e.schedule_event_id,e.scheduled_for,e.destination_label from public.health_demands d join public.health_regulation_cases c on c.demand_id=d.id join lateral(select * from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)e on true where d.id=$1 and d.receiving_unit_id=$2 and d.routed_department_code=$3 and e.event_kind='booked' and e.scheduled_for>=date_trunc('minute',now())`,[b.demand,u,scope.department]);must(d&&b.revision===String(d.sequence_no),"Escolha o agendamento regulado vigente.");
  must(await one("select 1 from public.health_units h join public.municipal_service_units mu on mu.id=h.unit_id and mu.active join public.municipal_departments md on md.secretariat_code=mu.secretariat_code and md.code=mu.department_code and md.active where h.unit_id=$1 and mu.secretariat_code='saude_vigilancia_sanitaria'",[b.target_unit]),"Unidade de transporte indisponível.");
  must(typeof b.needs_return==="boolean");const companions=number(b.companion_count,0,3),pickup=text(b.pickup_label);
  must(!await one("select 1 from public.health_transport_requests where demand_id=$1 and cancelled_at is null and schedule_event_id=$2",[d.id,d.schedule_event_id]),"Já existe solicitação de transporte para este agendamento.");
  const old=await one(`select r.id from public.health_transport_requests r where r.demand_id=$1 and r.cancelled_at is null and not exists(select 1 from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on pe.event_kind='disembarked' where p.request_id=r.id and ((r.needs_return and t.leg='return') or (not r.needs_return and t.leg in ('outbound','single')))) limit 1`,[d.id]);must(!old,"Solicitação anterior ainda aberta. Confira ou cancele antes de registrar outra.");
  const row=await one("insert into public.health_transport_requests(operation_key,demand_id,person_id,case_id,reg_sequence,schedule_event_id,scheduled_for,destination_label,pickup_label,target_unit_id,needs_return,companion_count,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id",[b.intent,d.id,d.person_id,d.case_id,d.sequence_no,d.schedule_event_id,d.scheduled_for,d.destination_label,pickup,b.target_unit,b.needs_return,companions,id,scope.assignment]);return finish!({ok:true,id:d.id,record_id:row.id},{request:row.id,demand:d.id,target_unit:b.target_unit})
 }
 if(op==="ubs_transport_request_cancel"){
  must(uid(b.request));let r:any;if(manager)r=await request(b.request);else r=await one("select r.* from public.health_transport_requests r join public.health_demands d on d.id=r.demand_id where r.id=$1 and d.receiving_unit_id=$2 and d.routed_department_code=$3",[b.request,u,scope.department]);must(r&&!r.cancelled_at);
  must(!await one(`select 1 from public.health_transport_passengers p join public.health_transport_trips t on t.id=p.trip_id left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)te on true left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on true where p.request_id=$1 and coalesce(te.event_kind,'planned')<>'cancelled' and coalesce(pe.event_kind,'pending') not in ('removed','absent','refused')`,[r.id]),"Retire as reservas não executadas antes de cancelar; embarques realizados serão preservados.");
  await q("update public.health_transport_requests set cancelled_at=now(),cancellation_reason=$2,cancelled_by=$3 where id=$1",[r.id,text(b.reason),id]);return finish!({ok:true,id:reg?r.demand_id:r.id},{request:r.id,demand:r.demand_id})
 }
 if(op==="ubs_transport_vehicle_create"){
  const plate=String(b.plate??"").trim().toUpperCase().replace(/-/g,"");must(/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate),"Confira a placa.");
  must(!await one("select 1 from public.municipal_fleet_vehicles where plate=$1",[plate]),"Placa já cadastrada.");
  const r=await one("insert into public.municipal_fleet_vehicles(unit_id,plate,display_name,passenger_capacity) values($1,$2,$3,$4) returning id",[u,plate,text(b.display_name,100),number(b.capacity,1,60)]);return finishRecord("vehicle",r.id)
 }
 if(op==="ubs_transport_vehicle_active"||op==="ubs_transport_driver_active"){
  must(typeof b.active==="boolean"&&uid(b.record));const vehicle=op==="ubs_transport_vehicle_active",table=vehicle?"municipal_fleet_vehicles":"health_transport_drivers",column=vehicle?"vehicle_id":"driver_authorization_id";
  const r=await one(`select id,active from public.${table} where id=$1 and unit_id=$2`,[b.record,u]);must(r&&r.active!==b.active,"Atualize o cadastro.");
  if(!b.active)must(!await one(`select 1 from public.health_transport_trips t left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)e on true where t.${column}=$1 and coalesce(e.event_kind,'planned') not in ('cancelled','closed')`,[r.id]),"Há viagem em aberto vinculada ao recurso.");
  await q(`update public.${table} set active=$2 where id=$1`,[r.id,b.active]);return finishRecord(vehicle?"vehicle":"driver",r.id,{active:b.active})
 }
 if(op==="ubs_transport_driver_verify"){
  must(uid(b.subject)&&(await driverOptions()).some(x=>x.subject===b.subject),"Selecione motorista operacional com jornada vigente nesta unidade.");
  must(["B","C","D","E"].includes(String(b.license_category))&&typeof b.valid_until==="string"&&validCivilDate(b.valid_until,"9999-12-31")&&b.valid_until>=today,"Confira categoria e validade documental.");
  const prior=await one("select id,active from public.health_transport_drivers where unit_id=$1 and subject=$2",[u,b.subject]);if(prior)must(!await one("select 1 from public.health_transport_trips t left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)e on true where t.driver_authorization_id=$1 and coalesce(e.event_kind,'planned') not in ('cancelled','closed')",[prior.id]),"Finalize viagens em aberto antes de revisar habilitação.");
  const r=await one("insert into public.health_transport_drivers(unit_id,subject,license_category,valid_until,verified_by,verification_assignment) values($1,$2,$3,$4,$5,$6) on conflict(unit_id,subject) do update set license_category=excluded.license_category,valid_until=excluded.valid_until,verified_at=now(),verified_by=excluded.verified_by,verification_assignment=excluded.verification_assignment,active=true returning id",[u,b.subject,b.license_category,b.valid_until,id,scope.assignment]);return finishRecord("driver",r.id)
 }
 async function compatible(t:any,r:any){
  must(t.stage==="planned"&&!r.cancelled_at,"Viagem ou solicitação indisponível.");
  const returning=t.leg==="return";
  let original:any=null;
  if(returning){must(r.needs_return&&t.outbound_trip_id,"A solicitação não prevê retorno.");original=await one("select p.id from public.health_transport_passengers p join public.health_transport_trips z on z.id=p.trip_id left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)e on true where p.trip_id=$1 and p.request_id=$2 and coalesce(e.event_kind,'pending') not in ('removed','absent','refused')",[t.outbound_trip_id,r.id]);must(original,"O passageiro não está vinculado à ida correspondente.");must(new Date(t.planned_departure_at)>=new Date(r.scheduled_for),"Planeje a volta após o horário de atendimento.");}
  else {must(!r.stale&&norm(t.destination_label)===norm(r.destination_label)&&(t.leg==="outbound"||t.leg==="single"&&!r.needs_return),"Confira agendamento vigente, destino e tipo de viagem.");must(new Date(t.planned_end_at)<=new Date(r.scheduled_for),"A chegada planejada deve ser antes ou no horário agendado.");}
  must(!await one(`select 1 from public.health_transport_passengers p join public.health_transport_trips z on z.id=p.trip_id left join lateral(select event_kind from public.health_transport_events where trip_id=z.id order by sequence_no desc limit 1)te on true left join lateral(select event_kind from public.health_transport_passenger_events where passenger_id=p.id order by sequence_no desc limit 1)pe on true where p.request_id=$1 and (case when $2='return' then z.leg='return' else z.leg in ('outbound','single') end) and coalesce(te.event_kind,'planned')<>'cancelled' and coalesce(pe.event_kind,'pending') not in ('removed','absent','refused')`,[r.id,t.leg]),"Já existe reserva desta etapa.");
  must(!await one("select 1 from public.health_transport_passengers where trip_id=$1 and person_id=$2",[t.id,r.person_id]),"Este cidadão já possui registro nesta viagem; preserve o histórico.");
  const seats=1+Number(r.companion_count);must(Number(t.reserved_seats)+seats<=Number(t.capacity),"Não há lugares suficientes para paciente e acompanhantes.");
  return {seats,original}
 }
 async function addPassenger(t:any,r:any,key:unknown){const {seats,original}=await compatible(t,r);return one("insert into public.health_transport_passengers(trip_id,demand_id,person_id,request_id,reserved_seats,unit_id,operation_key,outbound_passenger_id,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id",[t.id,r.demand_id,r.person_id,r.id,seats,u,key,original?.id??null,id,scope.assignment])}
 if(op==="ubs_transport_trip_create"){
  const r=await request(b.request),leg=String(b.leg);must(["outbound","return","single"].includes(leg)&&uid(b.vehicle)&&uid(b.driver),"Selecione viagem, veículo e motorista habilitado.");
  const departure=await civil(b.day,b.time),end=await civil(b.end_day,b.end_time);
  must(await one("select 1 where $1::timestamptz>=date_trunc('minute',now()) and $2::timestamptz>$1 and $2::timestamptz<=$1::timestamptz+interval '72 hours'",[departure,end]),"Confira intervalo planejado da viagem.");
  const v=await one("select id,plate,display_name,passenger_capacity from public.municipal_fleet_vehicles where id=$1 and unit_id=$2 and active",[b.vehicle,u]),a=await one("select d.id,d.subject,a.name from public.health_transport_drivers d join pu_entry.account a on a.subject=d.subject where d.id=$1 and d.unit_id=$2 and d.active and d.valid_until>=($3::timestamptz at time zone 'America/Sao_Paulo')::date",[b.driver,u,end]);must(v&&a&&(await driverOptions()).some(x=>x.subject===a.subject),"Confirme disponibilidade de veículo e habilitação do motorista.");
  must(b.compatibility_confirmed===true,"Confirme a compatibilidade do veículo, motorista e capacidade.");
  must(!await one(`select 1 from public.health_transport_trips t left join lateral(select event_kind from public.health_transport_events where trip_id=t.id order by sequence_no desc limit 1)e on true where (t.vehicle_id=$1 or t.driver_subject=$2) and coalesce(e.event_kind,'planned') not in ('cancelled','closed') and t.planned_departure_at<$4 and t.planned_end_at>$3`,[v.id,a.subject,departure,end]),"Veículo ou motorista já possui viagem no intervalo.");
  let origin=leg==="return"?"":text(b.origin_label),dest=r.destination_label,outbound=null;
  if(leg==="return"){const o=await trip(b.outbound_trip);must(o.leg==="outbound"&&!["cancelled"].includes(o.stage)&&new Date(departure)>=new Date(o.planned_end_at),"Selecione ida correspondente e intervalo posterior.");outbound=o.id;origin=o.destination_label;dest=o.origin_label}
  const tr=await one("insert into public.health_transport_trips(operation_key,unit_id,destination_label,planned_departure_at,capacity,origin_label,leg,outbound_trip_id,vehicle_id,driver_authorization_id,driver_subject,planned_end_at,actor_id,assignment_id,vehicle_label_snapshot,driver_name_snapshot) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id",[b.intent,u,dest,departure,v.passenger_capacity,origin,leg,outbound,v.id,a.id,a.subject,end,id,scope.assignment,v.display_name+" · "+v.plate,a.name]);const t=await trip(tr.id);const p=await addPassenger(t,r,b.intent);return finishRecord("trip",t.id,{passenger_id:p.id})
 }
 if(op==="ubs_transport_assign"){const t=await trip(b.trip),r=await request(b.request);must(b.revision===t.revision,"Atualize a viagem.");const p=await addPassenger(t,r,b.intent);return finishRecord("trip",t.id,{passenger_id:p.id})}
 const t=await trip(b.trip);must(b.revision===t.revision,"Atualize a viagem.");const ps=await passengers(t.id);
 async function tripEvent(kind:string,reason:string|null=null){await q("insert into public.health_transport_events(trip_id,sequence_no,event_kind,occurred_at,reason,operation_key,actor_id,assignment_id) values($1,$2,$3,now(),$4,$5,$6,$7)",[t.id,Number(t.revision)+1,kind,reason,b.intent,id,scope.assignment]);return finishRecord("trip",t.id,{stage:kind})}
 async function passengerEvent(p:any,kind:string,reason:string|null=null,companions:number|null=null){await q("insert into public.health_transport_passenger_events(passenger_id,sequence_no,event_kind,occurred_at,reason,operation_key,actor_id,assignment_id,companions_boarded) values($1,$2,$3,now(),$4,$5,$6,$7,$8)",[p.id,Number(p.revision)+1,kind,reason,b.intent,id,scope.assignment,companions]);return finishRecord("trip",t.id,{passenger_id:p.id,stage:kind})}
 if(op==="ubs_transport_trip_cancel"){must(manager&&t.stage==="planned"&&!ps.some(p=>p.stage==="boarded"),"Não cancele uma viagem iniciada ou com embarque registrado.");return tripEvent("cancelled",text(b.reason))}
 if(op==="ubs_transport_remove"){must(manager&&t.stage==="planned");const p=ps.find(x=>x.id===b.passenger);must(p&&["pending","unboarded"].includes(p.stage)&&b.passenger_revision===p.revision,"Atualize a reserva; desembarque ou embarque não pode ser apagado.");return passengerEvent(p,"removed",text(b.reason))}
 if(op==="ubs_transport_passenger_event"){
  must(driver);const p=ps.find(x=>x.id===b.passenger);must(p&&b.passenger_revision===p.revision,"Atualize o passageiro.");const action=String(b.action);
  if(action==="boarded"){
   must(t.stage==="planned"&&["pending","unboarded"].includes(p.stage),"Embarque indisponível.");must(await one("select 1 from public.health_transport_trips where id=$1 and (planned_departure_at at time zone 'America/Sao_Paulo')::date<= $2::date",[t.id,today]),"A viagem pertence a data futura.");
   must(await one("select 1 from public.municipal_fleet_vehicles where id=$1 and unit_id=$2 and active",[t.vehicle_id,u])&&await one("select 1 from public.health_transport_drivers where id=$1 and subject=$2 and unit_id=$3 and active and valid_until>=$4::date",[t.driver_authorization_id,id,u,today]),"Confirme disponibilidade de veículo e habilitação vigente.");
   if(t.leg==="return"){must(await one("select 1 from public.health_transport_passenger_events e where passenger_id=$1 and event_kind='disembarked' and sequence_no=(select max(z.sequence_no) from public.health_transport_passenger_events z where z.passenger_id=$1)",[p.outbound_passenger_id]),"Confirme desembarque na ida antes de embarcar no retorno.");}else must(!p.stale,"Agendamento mudou. Solicite revisão pela coordenação.");
   return passengerEvent(p,action,null,number(b.companions_boarded,0,Number(p.reserved_seats)-1))
  }
  if(action==="unboarded"){must(t.stage==="planned"&&p.stage==="boarded","Somente antes da saída.");return passengerEvent(p,action,text(b.reason))}
  if(action==="absent"||action==="refused"){must(t.stage==="planned"&&["pending","unboarded"].includes(p.stage),"Confirme somente um passageiro aguardando embarque.");if(action==="absent")must(await one("select 1 from public.health_transport_trips where id=$1 and planned_departure_at<=now()",[t.id]),"A saída prevista ainda não chegou.");return passengerEvent(p,action,text(b.reason))}
  if(action==="disembarked"){must(t.stage==="arrived"&&p.stage==="boarded","Confirme chegada antes de desembarcar.");return passengerEvent(p,action)}
  must(false,"Atividade indisponível.")
 }
 if(op==="ubs_transport_trip_event"){
  must(driver);const action=String(b.action);
  if(action==="departed"){
   must(t.stage==="planned"&&ps.some(p=>p.stage==="boarded")&&ps.every(p=>["boarded","absent","refused","removed"].includes(p.stage)),"Confirme a situação de todos os passageiros e pelo menos um embarque.");
   must(t.leg==="return"||ps.filter(p=>p.stage==="boarded").every(p=>!p.stale),"Agendamento alterado; revise os embarques antes da saída.");
   must(await one("select 1 from public.municipal_fleet_vehicles where id=$1 and unit_id=$2 and active",[t.vehicle_id,u])&&await one("select 1 from public.health_transport_drivers where id=$1 and subject=$2 and unit_id=$3 and active and valid_until>=$4::date",[t.driver_authorization_id,id,u,today]),"Confirme disponibilidade de veículo e habilitação vigente.");
   must(!await one(`select 1 from public.health_transport_trips z join lateral(select event_kind from public.health_transport_events where trip_id=z.id order by sequence_no desc limit 1)e on e.event_kind in ('departed','arrived') where z.id<>$1 and (z.vehicle_id=$2 or z.driver_subject=$3)`,[t.id,t.vehicle_id,id]),"Há outra viagem em execução com o veículo ou motorista.");return tripEvent(action)
  }
  if(action==="arrived"){must(t.stage==="departed","Registre a saída antes da chegada.");return tripEvent(action)}
  if(action==="closed"){must(t.stage==="arrived"&&ps.every(p=>["disembarked","absent","refused","removed"].includes(p.stage)),"Confirme o desembarque de todos os passageiros.");return tripEvent(action)}
 }
 must(false,"Atividade indisponível.")
}
