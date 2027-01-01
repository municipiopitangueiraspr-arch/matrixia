import {queuePage} from "./queue-pagination.ts";
import {multiRole, multiCbo, multiClose} from "./multiprofessional-s11.ts";
import {TRANSPORT_READS,TRANSPORT_WRITES,transportAllowed,transportS10} from "./transport-s10.ts";
import {REG_READS,REG_WRITES,regAllowed,examRegulation} from "./exam-regulation.ts";
import {VACCINE_READS,VACCINE_WRITES,vaccineAllowed,vaccinationS07} from "./vaccination-s07.ts";
import {PHARMACY_READS,PHARMACY_WRITES,pharmacyAllowed,pharmacyS06} from "./pharmacy-s06.ts";
import {CLINICAL_WRITES,CLINICAL_READS,clinicalS05} from "./clinical-s05.ts";
import type {DB} from "./service.ts";
import type {Context} from "./acs-field.ts";
import {HEALTH} from "./health-foundation.ts";
import {normalizedDocument,stableJson,validCivilDate} from "./registry-rules.ts";
type Input=Record<string,unknown>;
type Args={q:DB;id:string;op:string;b:Input;ctx:Context;audit:(q:DB,id:string,op:string,data:Input)=>Promise<void>;PublicError:new(s:string)=>Error};
const codes={reception:"saude.ubs.recepcao",triage:"saude.ubs.triagem",consultation:"saude.ubs.consultorio",nursing:"saude.ubs.enfermagem",panel:"saude.ubs.painel",pharmacy_manage:"saude.farmacia.gestao",pharmacy_dispense:"saude.farmacia.dispensacao",vaccination:"saude.vacinacao.registro",vaccination_manage:"saude.vacinacao.gestao",dental:"saude.bucal.atendimento",regulation_review:"saude.regulacao.avaliacao",regulation_ops:"saude.regulacao.agenda",exam_collection:"saude.exames.coleta",exam_result:"saude.exames.resultado",transport_manage:"saude.transporte.gestao",transport_driver:"saude.transporte.motorista",psychology:"saude.psicologia.atendimento",physiotherapy:"saude.fisioterapia.atendimento",nutrition:"saude.nutricao.atendimento",entomology:"saude.vigilancia.entomologia",epi_notify:"saude.vigilancia.notificacao",epi_investigate:"saude.vigilancia.investigacao",sanitary_registry:"saude.vigilancia.sanitaria.cadastro",sanitary_inspect:"saude.vigilancia.sanitaria.inspecao"} as const;
type Role=keyof typeof codes;
const nursing=["223505","223565"],doctors=["225125","225130","225142","225170"],dentists=["223208","223293","223272"];
const writes=new Set([...CLINICAL_WRITES,...PHARMACY_WRITES,...VACCINE_WRITES,...REG_WRITES,...TRANSPORT_WRITES,"ubs_demand_create","ubs_demand_decide","ubs_schedule","ubs_checkin","ubs_call","ubs_recall","ubs_triage_record","ubs_encounter_start","ubs_encounter_end","ubs_episode_close"]);
export const UBS_OPS=new Set([...writes,...CLINICAL_READS,...PHARMACY_READS,...VACCINE_READS,...REG_READS,...TRANSPORT_READS,"ubs_context","ubs_work_summary","ubs_people","ubs_reception","ubs_demand_detail","ubs_queue","ubs_episode_detail","ubs_panel","ubs_receipt","ubs_close_intent"]);
const uid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
export async function ubsScopes(q:DB,id:string,ctx:Context,lock=false){
 if(ctx.state!=="ready"||!ctx.functional_ready||ctx.origin?.sec!==HEALTH||!ctx.origin.id||!ctx.origin.placement_id)return [];
 const base=await q(`select a.id assignment,o.code,u.id unit_id,u.display_name unit_name,d.code department,d.display_name department_name,pl.role institution_role
 from pu_journey_candidate.assignments a join pu_journey_candidate.offers o on o.id=a.offer_id
 join pu_journey_candidate.catalog c on c.code=o.code join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
 join pu_journey_candidate.offer_resources r on r.offer_id=o.id and r.resource_id=a.resource_id
 join pu_entry.account_origin ao on ao.id=a.origin_id and ao.subject=a.recipient and ao.valid_until is null
 join pu_entry.placement pl on pl.id=ao.placement_id and pl.subject=a.recipient and pl.sec=o.destination and pl.unit_id=a.resource_id and pl.role in ('servidor','operacional')
 join pu_entry.placement_history ph on ph.id=pl.id and ph.subject=pl.subject and ph.closed_at is null
 join public.municipal_service_units u on u.id=a.resource_id and u.secretariat_code=o.destination and u.department_code=r.department_code and u.active
 join public.municipal_departments d on d.secretariat_code=u.secretariat_code and d.code=u.department_code and d.active
 join public.municipal_secretariats s on s.code=o.destination and s.active join public.health_units hu on hu.unit_id=u.id
 where a.recipient=$1 and a.origin_id=$2 and a.employment_id=$3 and a.activation_revision=$4::bigint and a.origin_destination_snapshot=$5 and o.destination=$5
 and o.code in(select jsonb_array_elements_text($6::text::jsonb)) and o.version=1 and v.contract_key=o.code||'.v1'
 and c.state in ('published','updating') and not c.blocked and not v.blocked and o.review_generation=c.review_generation
 and a.revoked_at is null and o.withdrawn_at is null and a.starts_at<=now() and now()<a.ends_at and o.starts_at<=now() and now()<o.ends_at
 order by o.code,a.id${lock?" for share of a,o,c,v,ao,pl,ph,u,d,s,hu":""}`,[id,ctx.origin.id,ctx.origin.placement_id,ctx.activation_revision,HEALTH,JSON.stringify(Object.values(codes))]);
 const out=[];
 for(const x of base){const role=(Object.keys(codes) as Role[]).find(r=>codes[r]===x.code);if(!role)continue;if(role==="panel"){if(x.institution_role==="operacional")out.push({...x,role,posting:null});continue}if(role==="transport_driver"){if(x.institution_role==="operacional")out.push({...x,role,posting:null});continue}if(role==="sanitary_inspect"){const [authority]=await q("select a.id from public.health_visa_authorities a cross join public.municipal_installation m where a.subject=$1 and a.unit_id=$2 and a.revoked_at is null and (now() at time zone m.civil_timezone)::date between a.starts_on and a.ends_on"+(lock?" for share of a":""),[id,x.unit_id]);if(authority)out.push({...x,role,posting:null,authority:authority.id});continue}if(role==="sanitary_registry"||role==="reception"||role==="regulation_ops"||role==="transport_manage"){out.push({...x,role,posting:null});continue}
  const ps=await q(`select p.id posting,p.cbo_code from pu_entry.health_professional_accounts l join public.health_professional_postings p on p.professional_id=l.person_id and p.valid_from<=now() and p.valid_until is null where l.subject=$1 and l.valid_from<=now() and l.valid_until is null and p.unit_id=$2 and p.cbo_code in(select jsonb_array_elements_text($3::text::jsonb)) order by p.id${lock?" for share of p,l":""}`,[id,x.unit_id,JSON.stringify(role==="epi_notify"?[...nursing,...doctors,...dentists,"221205","223415","223405","223445","251510","223605","223710"]:role==="epi_investigate"?[...nursing,...doctors]:(role==="triage"||role==="nursing")?nursing:role==="consultation"?doctors:role==="dental"?dentists:multiRole(role)?multiCbo(role):role==="regulation_review"?doctors:role==="exam_collection"?[...nursing,"322205","324205","221205","223415"]:(role==="exam_result"||role==="entomology")?["221205","223415"]:role==="vaccination"?[...nursing,...doctors,"322205","322245"]:role==="vaccination_manage"?[...nursing,"223405","223445"]:["223405","223445"])]);
  for(const p of ps)out.push({...x,...p,role});
 }
 return out;
}
export async function ubsFlow({q,id,op,b,ctx,audit,PublicError}:Args){
 function must(v:unknown,m="Atividade indisponível para sua unidade ou competência."):asserts v{if(!v)throw new PublicError(m)}
 const one=async(s:string,a:unknown[]=[]) => (await q(s,a))[0];
 const scopes=await ubsScopes(q,id,ctx);if(op==="ubs_context")return {scopes};
 must(uid(b.assignment)&&(b.posting==null||uid(b.posting)));const scope=scopes.find(x=>x.assignment===b.assignment&&x.posting===(b.posting??null));must(scope);must(scope.role!=="sanitary_registry"&&scope.role!=="sanitary_inspect");
 // Existing municipal-day constraint is tied to this installation. Fail closed if inconsistent.
 const municipal=await one("select civil_timezone,((now() at time zone civil_timezone)::date)::text today from public.municipal_installation");
 must(municipal?.civil_timezone==="America/Sao_Paulo","O calendário municipal precisa de revisão técnica antes da operação da UBS.");
 const write=writes.has(op)||op==="ubs_close_intent",today=municipal.today;
 // Serialize schedule, demand and episode transitions against existing institutional writes.
 must(await one("select 1 from public.municipal_secretariats where code=$1 and active for "+(write?"update":"share"),[HEALTH]));
 const current=await ubsScopes(q,id,ctx,true);must(current.some(x=>x.assignment===scope.assignment&&x.posting===scope.posting&&x.role===scope.role));
 const u=scope.unit_id,role=scope.role as Role;const reception=role==="reception",clinical=role==="triage"||role==="consultation"||role==="vaccination"||role==="dental"||role==="nursing"||multiRole(role),encounterRole=role==="consultation"||role==="dental"||role==="nursing"||multiRole(role);
 function opt(v:unknown,n=240){if(v==null||v==="")return null;must(typeof v==="string"&&v.trim().length<=n&&!/[\u0000-\u001f]/.test(v),"Confira o texto informado.");return v.trim()||null}
 function need(v:unknown,n=240){const s=opt(v,n);must(s&&s.length>=3,"Informe a justificativa ou descrição.");return s}
 function expected(v:unknown,current:unknown){must(typeof v==="string"&&v===String(current),"O registro mudou. Atualize a fila antes de confirmar.")}
 const civil=(expr:string)=>`to_char(${expr} at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI')`;
 const visibility=`d.routed_department_code=$2 and (d.receiving_unit_id=$1 or (d.receiving_unit_id is null and (src.department_code is distinct from $2 or d.requesting_unit_id=$1)))`;
 const demandSql=`select d.id,d.requested_at,d.person_id,d.service_id,d.requesting_unit_id,d.receiving_unit_id,d.routed_department_code,d.request_description,p.full_name,p.preferred_name,p.birth_date::text,s.display_name service,s.active service_active,s.care_flow,d.requested_return_on::text,
 coalesce(e.event_kind,'requested') status,coalesce(e.sequence_no,0)::text revision,e.id event_id,e.scheduled_for,${civil("e.scheduled_for")} schedule_label,e.reason last_reason,
 ap.id appointment_id,ap.posting_id,ap.scheduled_for appointment_start,ap.scheduled_until appointment_end, exists(select 1 from public.health_regulation_cases rc where rc.demand_id=d.id) regulated,
 ep.id episode_id from public.health_demands d join public.person_master p on p.id=d.person_id join public.health_services s on s.id=d.service_id
 join public.municipal_service_units src on src.id=d.requesting_unit_id
 left join lateral(select * from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1)e on true
 left join public.health_appointments ap on ap.schedule_event_id=e.id and e.event_kind in ('scheduled','rescheduled')
 left join public.health_episodes ep on ep.demand_id=d.id and ep.closed_at is null where ${visibility}`;
 async function demand(v:unknown){must(reception&&uid(v));const d=await one(demandSql+" and d.id=$3",[u,scope.department,v]);must(d);return d}
 async function practitionersList(flow="consultation"){return q(`select p.id posting,p.cbo_code,pm.full_name,pm.preferred_name from public.health_professional_postings p join public.person_master pm on pm.id=p.professional_id
 join pu_entry.health_professional_accounts l on l.person_id=p.professional_id and l.valid_from<=now() and l.valid_until is null
 join pu_entry.account a on a.subject=l.subject and a.active and not a.provisional and a.pending_reset is null
 where p.unit_id=$1 and p.valid_from<=now() and p.valid_until is null and p.cbo_code in(select jsonb_array_elements_text($2::text::jsonb))
 and exists(select 1 from pu_journey_candidate.assignments g join pu_journey_candidate.offers o on o.id=g.offer_id join pu_journey_candidate.catalog c on c.code=o.code join pu_journey_candidate.versions v on v.code=o.code and v.version=o.version
 join pu_entry.account_origin ao on ao.id=g.origin_id and ao.subject=g.recipient and ao.valid_until is null join pu_entry.placement pl on pl.id=ao.placement_id and pl.subject=ao.subject and pl.unit_id=p.unit_id and pl.sec=$3
 join pu_entry.placement_history ph on ph.id=pl.id and ph.closed_at is null join pu_journey_candidate.offer_resources r on r.offer_id=o.id and r.resource_id=g.resource_id and r.department_code=$4
 where g.recipient=l.subject and g.resource_id=p.unit_id and g.employment_id=ao.placement_id and g.activation_revision=a.activation_revision and g.origin_destination_snapshot=$3 and o.destination=$3 and o.code=$5 and o.version=1 and v.contract_key=o.code||'.v1' and c.state in ('published','updating') and not c.blocked and not v.blocked and o.review_generation=c.review_generation and g.revoked_at is null and o.withdrawn_at is null and g.starts_at<=now() and now()<g.ends_at and o.starts_at<=now() and now()<o.ends_at)
 order by pm.full_name,p.id`,[u,JSON.stringify(flow==="dental"?dentists:flow==="nursing"?nursing:multiRole(flow)?multiCbo(flow):doctors),HEALTH,scope.department,flow==="dental"?codes.dental:flow==="nursing"?codes.nursing:multiRole(flow)?codes[flow]:codes.consultation])}
 async function services(){const rows=await q(`select s.id,s.display_name,s.description,s.care_flow,s.responsible_department_code,d.active department_active,coalesce(d.display_name,fd.display_name) department_name,coalesce(s.responsible_department_code,fb.department_code) route
 from public.health_services s left join public.municipal_departments d on d.secretariat_code=s.secretariat_code and d.code=s.responsible_department_code
 left join public.health_demand_fallbacks fb on fb.requesting_unit_id=$1 and fb.secretariat_code=s.secretariat_code
 left join public.municipal_departments fd on fd.secretariat_code=fb.secretariat_code and fd.code=fb.department_code and fd.active
 where s.secretariat_code=$2 and s.active and ((s.responsible_department_code is not null and d.active) or (s.responsible_department_code is null and fd.active)) order by s.display_name`,[u,HEALTH]);return rows}
 const episodeSql=`select ep.id,ep.demand_id,ep.unit_id,ep.arrived_at::text arrived_at,ep.appointment_id,${civil("ep.arrived_at")} arrived_label,ep.closed_at, p.id person_id,p.full_name,p.preferred_name,p.birth_date::text,s.display_name service,ep.care_flow,
 coalesce(f.result_stage,case when ep.care_flow='vaccination' then 'waiting_vaccination' when ep.care_flow in ('dental','psychology','physiotherapy','nutrition','nursing') then 'waiting_consultation' else 'waiting_triage' end) stage,coalesce(f.sequence_no,0)::text revision,f.actor_id,f.posting_id flow_posting,f.call_id,f.encounter_id,ap.posting_id appointment_posting,
 call.room_id,call.caller_subject,call.caller_posting_id,call.call_stage,room.display_name room_name
 from public.health_episodes ep join public.health_demands d on d.id=ep.demand_id join public.person_master p on p.id=d.person_id join public.health_services s on s.id=d.service_id
 left join public.health_appointments ap on ap.id=ep.appointment_id left join lateral(select * from public.health_ubs_flow_operations where episode_id=ep.id order by sequence_no desc limit 1)f on true
 left join public.health_episode_calls call on call.id=f.call_id left join public.health_rooms room on room.id=call.room_id where ep.unit_id=$1 and ep.civil_day<=$2::date and ep.closed_at is null`;
 function eligible(e:any){
  if(role==="vaccination")return e.care_flow==="vaccination"&&(e.stage==="waiting_vaccination"||e.stage==="called_vaccination"&&e.caller_subject===id&&e.caller_posting_id===scope.posting);
  if(e.care_flow==="vaccination")return false;
  if(role==="triage"&&e.care_flow!=="consultation")return false;
  if(encounterRole&&e.care_flow!==(role==="consultation"?"consultation":role))return false;
  if(role==="triage")return e.stage==="waiting_triage"||e.stage==="called_triage"&&e.caller_subject===id&&e.caller_posting_id===scope.posting;
  if(encounterRole)return (!e.appointment_posting||e.appointment_posting===scope.posting)&&(e.stage==="waiting_consultation"||e.stage==="called_consultation"&&e.caller_subject===id&&e.caller_posting_id===scope.posting||["in_encounter","encounter_ended"].includes(e.stage)&&e.actor_id===id&&e.flow_posting===scope.posting);
  return false;
 }
 async function episode(v:unknown){must(clinical&&uid(v));const e=await one(episodeSql+" and ep.id=$3",[u,today,v]);must(e&&eligible(e));return e}
 const unitFields=(await one("select display_name from public.municipal_service_units where id=$1",[u]))?.display_name;
 async function queue(){const all=await q(episodeSql+" order by ep.arrived_at,ep.id",[u,today]);return all.filter(eligible)}
 // Read-only projection for the MIA desk. Use the actual operational queue rules,
 // never expose person names, episode IDs or clinical content in this response.
 if(op==="ubs_work_summary"){
  must(reception||clinical);
  if(reception){
   const [counts]=await q(`select count(*) filter(where status in ('requested','resubmitted'))::int new_requests,
    count(*) filter(where status in ('scheduled','rescheduled') and episode_id is null and
      (appointment_start at time zone 'America/Sao_Paulo')::date=$3::date)::int awaiting_arrival
    from (${demandSql}) work`,[u,scope.department,today]);
   return {role,today,new_requests:counts.new_requests,awaiting_arrival:counts.awaiting_arrival};
  }
  const waiting=role==="triage"?"waiting_triage":role==="vaccination"?"waiting_vaccination":"waiting_consultation";
  const rows=await queue();
  return {role,today,waiting:rows.filter(e=>e.stage===waiting).length,in_progress:rows.filter(e=>e.stage!==waiting).length};
 }
 if(TRANSPORT_READS.has(op))return transportS10({q,id,op,b,scope,today,must});
 if(REG_READS.has(op))return examRegulation({q,id,op,b,scope,today,must,practitionersList});
 if(VACCINE_READS.has(op))return vaccinationS07({q,id,op,b,scope,today,must,episode});
 if(PHARMACY_READS.has(op))return pharmacyS06({q,id,op,b,scope,today,must});
 if(CLINICAL_READS.has(op))return clinicalS05({q,id,op,b,scope,services,must});
 if(op==="ubs_people"){must(reception);let pSql=`select p.id,p.full_name,p.preferred_name,p.birth_date::text,(select coalesce(jsonb_agg(jsonb_build_object('kind',di.kind,'masked','••••'||right(di.normalized_value,4))),'[]'::jsonb) from public.person_identifiers di where di.person_id=p.id) documents from public.person_master p where `;if(b.kind==="CPF"||b.kind==="CNS"){let v;try{v=normalizedDocument(b.kind,b.query)}catch(e){throw new PublicError((e as Error).message)}must(v,"Informe o documento.");return q(pSql+"exists(select 1 from public.person_identifiers d where d.person_id=p.id and d.kind=$1 and d.normalized_value=$2)",[b.kind,v])}const term=need(b.query,120);return q(pSql+"(p.full_name ilike $1 or p.preferred_name ilike $1) order by p.full_name,p.id limit 30",["%"+term.replace(/[\\%_]/g,"\\$&")+"%"])}
 if(op==="ubs_reception"){
  must(reception);const day=typeof b.day==="string"?b.day:today;must(validCivilDate(day,"9999-12-31"),"Data inválida.");
  const section=b.section??"demands";must(["demands","appointments","waiting"].includes(String(section)),"Selecione a lista.");
  const params=(name:string)=>section===name?b:{page:1,page_size:b.page_size??200};
  const fields=["full_name","preferred_name","service"];
  const demandFields=[...fields,"case status when 'requested' then 'Nova solicitação' when 'accepted' then 'Recebida' when 'returned' then 'Devolvida' when 'resubmitted' then 'Reenviada' when 'scheduled' then 'Agendada' when 'rescheduled' then 'Reagendada' when 'completed' then 'Concluída' when 'absent' then 'Não compareceu' when 'cancelled' then 'Cancelada' when 'rejected' then 'Não aceita' else '' end"];
  const waitingFields=[...fields,"case stage when 'waiting_triage' then 'Aguardando triagem' when 'waiting_vaccination' then 'Aguardando vacinação' when 'called_vaccination' then 'Chamado para vacinação' when 'called_triage' then 'Chamado para triagem' when 'waiting_consultation' then 'Aguardando consulta' when 'called_consultation' then 'Chamado para consulta' when 'in_encounter' then 'Em consulta' when 'encounter_ended' then 'Consulta encerrada' when 'closed' then 'Atendimento concluído' else '' end"];
  const list=await queuePage(q,demandSql+" and coalesce(e.event_kind,'requested') in ('requested','returned','resubmitted','accepted','scheduled','rescheduled','absent')",[u,scope.department],params("demands"),must,{fields:demandFields,order:"requested_at desc,id"});
  const appointments=await queuePage(q,demandSql+" and ap.id is not null and (ap.scheduled_for at time zone 'America/Sao_Paulo')::date=$3::date",[u,scope.department,day],params("appointments"),must,{fields:demandFields,order:"appointment_start,appointment_id,id"});
  const waitingBase=`select ep.id,ep.arrived_at,p.full_name,p.preferred_name,s.display_name service,coalesce(f.result_stage,case when ep.care_flow='vaccination' then 'waiting_vaccination' when ep.care_flow in ('dental','psychology','physiotherapy','nutrition','nursing') then 'waiting_consultation' else 'waiting_triage' end) stage,${civil("ep.arrived_at")} arrived_label from public.health_episodes ep join public.health_demands d on d.id=ep.demand_id join public.person_master p on p.id=d.person_id join public.health_services s on s.id=d.service_id left join lateral(select result_stage from public.health_ubs_flow_operations where episode_id=ep.id order by sequence_no desc limit 1) f on true where ep.unit_id=$1 and ep.civil_day<=$2::date and ep.closed_at is null`;
  const waiting=await queuePage(q,waitingBase,[u,today],params("waiting"),must,{fields:waitingFields,order:"arrived_at,id"});
  const pending=(await one("select count(*)::int n from ("+demandSql+" and coalesce(e.event_kind,'requested') in ('requested','resubmitted')) v",[u,scope.department]))?.n??0;
  return {today,day,unit_name:unitFields,demands:list.rows,appointments:appointments.rows,waiting:waiting.rows,pages:{demands:list.meta,appointments:appointments.meta,waiting:waiting.meta},pending_total:pending,services:await services(),doctors:await practitionersList(),dentists:await practitionersList("dental"),psychology:await practitionersList("psychology"),physiotherapy:await practitionersList("physiotherapy"),nutrition:await practitionersList("nutrition"),nursing:await practitionersList("nursing")}
 }
 if(op==="ubs_demand_detail"){const d=await demand(b.demand);return {demand:d,history:await q(`select sequence_no,event_kind,reason,${civil("occurred_at")} occurred_label,${civil("scheduled_for")} schedule_label from public.health_demand_events where demand_id=$1 order by sequence_no desc limit 80`,[d.id])}}
 if(op==="ubs_queue"){must(clinical);return {today,unit_name:unitFields,episodes:await queue(),rooms:await q("select id,display_name from public.health_rooms where unit_id=$1 and kind=$2 order by display_name",[u,role==="triage"?"triage":role==="vaccination"?"vaccination":role==="dental"?"dental":role==="nursing"?"nursing":multiRole(role)?role:"consultation"])}}
 if(op==="ubs_episode_detail"){const e=await episode(b.episode);const records=role==="consultation"&&(e.appointment_posting===scope.posting||e.caller_subject===id||e.actor_id===id)||e.stage==="called_triage"?await q("select measured_at,reported_symptoms,weight_kg,height_cm,temperature_c,systolic_mmhg,diastolic_mmhg,pulse_bpm,respiratory_rate,oxygen_saturation,glucose_mg_dl from public.health_triage_records where episode_id=$1 order by measured_at desc limit 1",[e.id]):[];return {episode:e,triage:records[0]??null}}
 if(op==="ubs_panel"){
  must(role==="panel");const rows=await q(`select call.id,call.called_at,room.display_name room_name,p.full_name,p.preferred_name
  from public.health_episodes ep join public.health_demands d on d.id=ep.demand_id join public.person_master p on p.id=d.person_id
  join lateral(select result_stage,call_id from public.health_ubs_flow_operations where episode_id=ep.id order by sequence_no desc limit 1)f on f.result_stage in ('called_triage','called_consultation','called_vaccination')
  join public.health_episode_calls call on call.id=f.call_id and call.unit_id=ep.unit_id join public.health_rooms room on room.id=call.room_id and room.unit_id=ep.unit_id
  where ep.unit_id=$1 and ep.closed_at is null and ep.civil_day=$2::date and call.called_at>=now()-interval '5 minutes' order by call.called_at desc,call.id limit 4`,[u,today]);
  const names=rows.map(x=>{const n=String(x.preferred_name||x.full_name).trim().split(/\s+/);return n.length>1?n[0]+" "+n.at(-1)!.slice(0,1)+".":n[0]});
  return {unit_name:unitFields,calls:rows.map((x,i)=>({id:x.id,called_at:x.called_at,room_name:x.room_name,name:names[i]}))};
 }
 must(uid(b.intent),"Solicitação sem identificação.");const prior=await one("select operation,request_digest,result from pu_entry.registry_receipts where actor=$1 and intent=$2",[id,b.intent]);
 if(op==="ubs_receipt")return prior&&writes.has(prior.operation)&&permitted(prior.operation)?{operation:prior.operation,result:prior.result}:{pending:true};
 must((writes.has(op)||op==="ubs_close_intent")&&b.confirmed===true,"Confirme a operação.");
 function permitted(op:string){return TRANSPORT_WRITES.has(op)?transportAllowed(op,role):REG_WRITES.has(op)?regAllowed(op,role):VACCINE_WRITES.has(op)?vaccineAllowed(op,role):PHARMACY_WRITES.has(op)?pharmacyAllowed(op,role):CLINICAL_WRITES.has(op)?(role==="nursing"?["ubs_clinical_note","ubs_clinical_addendum"].includes(op):op.startsWith("ubs_dental_")?role==="dental":op.startsWith("ubs_multi_")?multiRole(role):["ubs_exam_request","ubs_exam_review"].includes(op)&&multiRole(role)?false:encounterRole):op==="ubs_call"||op==="ubs_recall"?clinical:op==="ubs_triage_record"?role==="triage":op==="ubs_episode_close"?encounterRole||role==="vaccination":["ubs_encounter_start","ubs_encounter_end"].includes(op)?encounterRole:["ubs_demand_create","ubs_demand_decide","ubs_schedule","ubs_checkin"].includes(op)&&reception}
 if(op==="ubs_close_intent"){must(typeof b.operation==="string"&&writes.has(b.operation)&&permitted(b.operation));if(prior){must(prior.operation===b.operation);return prior.result}const result={closed:true};await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,'closed',$4::text::jsonb)",[id,b.intent,b.operation,JSON.stringify(result)]);await audit(q,id,"ubs.intent_closed",{intent:b.intent,operation:b.operation});return result;}
 must(permitted(op));const digest=await sha(stableJson(b));if(prior){must(prior.operation===op&&prior.request_digest===digest,"Esta intenção já foi utilizada.");return prior.result}
 async function finish(result:Input,meta:Input){await q("insert into pu_entry.registry_receipts(actor,intent,operation,request_digest,result) values($1,$2,$3,$4,$5::text::jsonb)",[id,b.intent,op,digest,JSON.stringify(result)]);await audit(q,id,op,{...meta,unit:u,assignment:scope.assignment,posting:scope.posting,intent:b.intent});return result}
 if(TRANSPORT_WRITES.has(op))return transportS10({q,id,op,b,scope,today,must,finish,digest});
 if(REG_WRITES.has(op))return examRegulation({q,id,op,b,scope,today,must,finish,digest,practitionersList});
 if(VACCINE_WRITES.has(op))return vaccinationS07({q,id,op,b,scope,today,must,finish,digest,episode});
 if(PHARMACY_WRITES.has(op))return pharmacyS06({q,id,op,b,scope,today,must,finish,digest});
 if(CLINICAL_WRITES.has(op))return clinicalS05({q,id,op,b,scope,services,must,finish,digest});
 async function claim(d:any){must(!d.receiving_unit_id||d.receiving_unit_id===u);if(!d.receiving_unit_id)await q("update public.health_demands set receiving_unit_id=$2 where id=$1 and receiving_unit_id is null",[d.id,u]);}
 async function demandEvent(d:any,kind:string,reason:string|null,when:any=null,key:unknown=b.intent){
  const seq=Number((await one("select coalesce(max(sequence_no),0)::int n from public.health_demand_events where demand_id=$1",[d.id])).n)+1;
  const e=await one("insert into public.health_demand_events(demand_id,sequence_no,event_kind,occurred_at,scheduled_for,reason,actor_id,assignment_id) values($1,$2,$3,now(),$4,$5,$6,$7) returning id,sequence_no",[d.id,seq,kind,when,reason,id,scope.assignment]);await q("insert into public.health_demand_operations(operation_key,demand_id,event_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,$3,'advance',$4,now(),$5)",[key,d.id,e.id,digest,kind]);return e;
 }
 if(op==="ubs_demand_create"){must(uid(b.person)&&await one("select 1 from public.person_master where id=$1",[b.person]),"Selecione um cidadão do cadastro único.");must(uid(b.service));const s=(await services()).find(x=>x.id===b.service);must(s,"Serviço indisponível ou sem destino configurado.");const description=opt(b.description,400);const duplicate=await one("select d.id from public.health_demands d left join lateral(select event_kind from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1)e on true where d.person_id=$1 and d.service_id=$2 and d.requesting_unit_id=$3 and coalesce(e.event_kind,'requested') not in ('completed','cancelled','rejected','absent') limit 1",[b.person,s.id,u]);must(!duplicate||b.confirm_distinct===true&&need(b.distinct_reason,200),"Já existe solicitação em andamento. Consulte a caixa de entrada antes de criar outra.");const d=await one("insert into public.health_demands(operation_key,person_id,service_id,requesting_unit_id,requested_at,secretariat_code,routed_department_code,request_description,requested_by,origin_assignment_id,receiving_unit_id) values($1,$2,$3,$4,now(),$5,$6,$7,$8,$9,$10) returning id",[b.intent,b.person,s.id,u,HEALTH,s.route,description,id,scope.assignment,s.route===scope.department?u:null]);await q("insert into public.health_demand_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,'create',$3,now(),'requested')",[b.intent,d.id,digest]);return finish({ok:true,id:d.id,status:"requested",routed:s.department_name},{demand:d.id,distinct:!!duplicate,reason:duplicate?b.distinct_reason:null})}
 if(op==="ubs_demand_decide"){
  const d=await demand(b.demand);must(!["exam","regulation"].includes(d.care_flow),"Esta solicitação é tratada na Regulação.");must(!d.regulated,"Solicitação sob responsabilidade da Regulação.");expected(b.revision,d.revision);must(!d.episode_id,"O paciente já está em atendimento.");
  const kind=String(b.action);const admissible=kind==="accepted"&&["requested","resubmitted"].includes(d.status)||["returned","rejected"].includes(kind)&&["requested","resubmitted","accepted"].includes(d.status)||kind==="cancelled"&&["requested","resubmitted","accepted","scheduled","rescheduled"].includes(d.status)||kind==="absent"&&["scheduled","rescheduled"].includes(d.status)&&d.appointment_id;
  must(admissible,"A solicitação não aceita esta transição.");if(kind==="absent")must(await one("select 1 from public.health_appointments where id=$1 and scheduled_until<=now()",[d.appointment_id]),"O período agendado ainda não terminou.");
  const why=kind==="accepted"?null:need(b.reason,240);await claim(d);const event=await demandEvent(d,kind,why);
  if(kind==="absent"){
   const c=await one("insert into public.acs_search_cases(person_id,source_kind,demand_id,demand_event_id,opened_at,opened_by,assignment_id) values($1,'missed_appointment',$2,$3,now(),$4,$5) returning id",[d.person_id,d.id,event.id,id,scope.assignment]);
   await q("insert into public.acs_search_events(case_id,sequence_no,event_kind,occurred_at,due_on,reason,actor,assignment_id) values($1,1,'scheduled',now(),$2,'Não comparecimento registrado na agenda; confira a situação da pessoa',$3,$4)",[c.id,today,id,scope.assignment]);
  }
  return finish({ok:true,id:d.id,status:kind,revision:String(event.sequence_no)},{demand:d.id,event:event.id,status:kind});
 }
 if(op==="ubs_schedule"){
  const d=await demand(b.demand);must(!["exam","regulation"].includes(d.care_flow),"Agende pela Regulação.");must(!d.regulated,"Agendamento sob responsabilidade da Regulação.");expected(b.revision,d.revision);must(!d.episode_id&&["requested","resubmitted","accepted","scheduled","rescheduled","absent"].includes(d.status),"Solicitação indisponível para agendamento.");const day=b.day;must(typeof day==="string"&&validCivilDate(day,"9999-12-31")&&day>=today&&typeof b.time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.time),"Informe data e horário válidos na agenda municipal.");const minutes=Number(b.duration);must(Number.isInteger(minutes)&&minutes>=5&&minutes<=240,"Informe duração entre 5 e 240 minutos.");const ts=await one("select (($1::date+$2::time) at time zone $3) as starts, (($1::date+$2::time+make_interval(mins=>$4::int)) at time zone $3) as ends, (($1::date+$2::time) at time zone $3)>=now() as future",[day,b.time,municipal.civil_timezone,minutes]);must(ts.future,"Para uma chegada imediata, use Registrar chegada.");
  const posting=b.posting_target??null;must(d.care_flow!=="vaccination"||posting===null,"A vacinação é agendada na fila da sala, não no consultório médico.");if(posting)must(uid(posting)&&(await practitionersList(d.care_flow)).some(p=>p.posting===posting),"Selecione profissional habilitado para este serviço e unidade.");
  if(posting)must(!await one(`select 1 from public.health_appointments a join lateral(select id,event_kind from public.health_demand_events where demand_id=a.demand_id order by sequence_no desc limit 1)e on e.id=a.schedule_event_id and e.event_kind in ('scheduled','rescheduled') where a.posting_id=$1 and a.demand_id<>$2 and a.scheduled_for<$4 and a.scheduled_until>$3`,[posting,d.id,ts.starts,ts.ends]),"Este profissional já possui agendamento nesse horário.");
  await claim(d);if(["requested","resubmitted"].includes(d.status))await demandEvent(d,"accepted",null,null,crypto.randomUUID());const event=await demandEvent(d,["scheduled","rescheduled"].includes(d.status)?"rescheduled":"scheduled",opt(b.reason,240),ts.starts);
  const a=await one("insert into public.health_appointments(demand_id,schedule_event_id,unit_id,scheduled_for,scheduled_until,posting_id) values($1,$2,$3,$4,$5,$6) returning id",[d.id,event.id,u,ts.starts,ts.ends,posting]);await q("insert into public.health_ubs_schedule_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,appointment_id,actor_id,assignment_id) values($1,$2,'schedule',$3,now(),$4,$5,$6)",[b.intent,d.id,digest,a.id,id,scope.assignment]);return finish({ok:true,id:a.id,demand_id:d.id},{demand:d.id,appointment:a.id,event:event.id,posting_target:posting});
 }
 if(op==="ubs_checkin"){
  const d=await demand(b.demand);must(!["exam","regulation"].includes(d.care_flow),"Registro de execução pertence à Regulação e ao serviço de exames.");expected(b.revision,d.revision);if(d.regulated)must(d.appointment_id&&await one("select 1 from public.health_regulation_cases c join lateral(select event_kind,schedule_event_id from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)r on true where c.demand_id=$1 and r.event_kind='booked' and r.schedule_event_id=$2",[d.id,d.event_id]),"A chegada depende de agendamento local confirmado pela Regulação.");if(d.episode_id){const same=await one("select id from public.health_episodes where id=$1 and unit_id=$2 and closed_at is null",[d.episode_id,u]);must(same);return finish({ok:true,id:same.id,existing:true},{episode:same.id,demand:d.id,existing:true})}
  must(["requested","resubmitted","accepted","scheduled","rescheduled"].includes(d.status),"Solicitação indisponível para chegada.");if(d.appointment_id)must(await one("select 1 from public.health_appointments where id=$1 and unit_id=$2 and (scheduled_for at time zone $3)::date=$4::date",[d.appointment_id,u,municipal.civil_timezone,today]),"Agendamento não pertence ao dia atual desta unidade.");
  await claim(d);if(["requested","resubmitted"].includes(d.status))await demandEvent(d,"accepted",null,null,crypto.randomUUID());
  const next=await one("select coalesce(max(ticket_number),0)::int+1 n from public.health_episodes where unit_id=$1 and civil_day=$2::date",[u,today]);
  const ep=await one("insert into public.health_episodes(operation_key,demand_id,unit_id,appointment_id,appointment_start,arrived_at,ticket_number,care_flow) values($1,$2,$3,$4,$5,now(),$6,$7) returning id",[b.intent,d.id,u,d.appointment_id??null,d.appointment_start??null,next.n,d.care_flow??"consultation"]);
  await q("insert into public.health_ubs_schedule_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,appointment_id,episode_id,actor_id,assignment_id) values($1,$2,'check_in',$3,now(),$4,$5,$6,$7)",[b.intent,d.id,digest,d.appointment_id??null,ep.id,id,scope.assignment]);return finish({ok:true,id:ep.id,stage:d.care_flow==="vaccination"?"waiting_vaccination":d.care_flow==="dental"||d.care_flow==="nursing"||multiRole(d.care_flow)?"waiting_consultation":"waiting_triage"},{demand:d.id,episode:ep.id});
 }
 must(clinical);
 let ep:any;let kind:string,stage:string,callId=null,triageId=null,encounterId=null,eventId=null;
 if(op==="ubs_call"){
  const waiting=role==="triage"?"waiting_triage":role==="vaccination"?"waiting_vaccination":"waiting_consultation";const own=await queue();must(!own.some(e=>role==="triage"?e.stage==="called_triage":role==="vaccination"?e.stage==="called_vaccination": ["called_consultation","in_encounter","encounter_ended"].includes(e.stage)),"Conclua a atividade em andamento antes de chamar outra pessoa.");const list=own.filter(e=>e.stage===waiting);must(list.length,"Nenhum paciente disponível na fila.");
  ep=b.episode?list.find(e=>e.id===b.episode):list[0];must(ep,"Paciente indisponível.");if(b.episode&&ep.id!==list[0].id)need(b.reason,240);if(b.revision!=null)expected(b.revision,ep.revision);
  must(uid(b.room)&&await one("select 1 from public.health_rooms where id=$1 and unit_id=$2 and kind=$3",[b.room,u,role==="triage"?"triage":role==="vaccination"?"vaccination":role==="dental"?"dental":role==="nursing"?"nursing":multiRole(role)?role:"consultation"]),"Selecione uma sala válida desta unidade.");
  const c=await one("insert into public.health_episode_calls(operation_key,episode_id,unit_id,arrived_at,room_id,called_at,caller_subject,caller_posting_id,assignment_id,call_stage) values($1,$2,$3,(select arrived_at from public.health_episodes where id=$2 and unit_id=$3),$4,now(),$5,$6,$7,$8) returning id",[b.intent,ep.id,u,b.room,id,scope.posting,scope.assignment,role]);callId=c.id;kind=role==="triage"?"call_triage":role==="vaccination"?"call_vaccination":"call_consultation";stage=role==="triage"?"called_triage":role==="vaccination"?"called_vaccination":"called_consultation";
 }else{
  ep=await episode(b.episode);expected(b.revision,ep.revision);
  if(op==="ubs_recall"){
   must(ep.stage===(role==="triage"?"called_triage":role==="vaccination"?"called_vaccination":"called_consultation")&&ep.caller_subject===id&&ep.caller_posting_id===scope.posting&&ep.room_id);const c=await one("insert into public.health_episode_calls(operation_key,episode_id,unit_id,arrived_at,room_id,called_at,caller_subject,caller_posting_id,assignment_id,call_stage) values($1,$2,$3,(select arrived_at from public.health_episodes where id=$2 and unit_id=$3),$4,now(),$5,$6,$7,$8) returning id",[b.intent,ep.id,u,ep.room_id,id,scope.posting,scope.assignment,role]);callId=c.id;kind="recall";stage=ep.stage;
  }else if(op==="ubs_triage_record"){
   must(role==="triage"&&ep.stage==="called_triage"&&ep.caller_subject===id&&ep.caller_posting_id===scope.posting,"A triagem precisa ser registrada pelo profissional que chamou a pessoa.");
   const metrics=["weight_kg","height_cm","temperature_c","systolic_mmhg","diastolic_mmhg","pulse_bpm","respiratory_rate","oxygen_saturation","glucose_mg_dl"];const values=metrics.map(k=>{if(b[k]===null||b[k]===undefined||b[k]==="")return null;must((typeof b[k]==="string"||typeof b[k]==="number")&&String(b[k]).trim()!=="","Medição inválida.");const n=Number(b[k]);must(Number.isFinite(n)&&n>=0&&(k==="oxygen_saturation"?n<=100:k==="glucose_mg_dl"?n>=0:n>0)&&(!["systolic_mmhg","diastolic_mmhg","pulse_bpm","respiratory_rate"].includes(k)||Number.isInteger(n)),"Confira o valor medido.");return n});const symptoms=opt(b.reported_symptoms,800);must(symptoms||values.some(x=>x!==null),"Registre o relato ou pelo menos uma medição efetivamente realizada.");must(values[3]===null||values[4]===null||values[3]>=values[4],"Confira os valores de pressão informados.");
   const args=[b.intent,ep.id,u,scope.posting,symptoms,...values];const t=await one("insert into public.health_triage_records(operation_key,episode_id,unit_id,arrived_at,posting_id,measured_at,reported_symptoms,"+metrics.join(",")+") values($1,$2,$3,(select arrived_at from public.health_episodes where id=$2 and unit_id=$3),$4,now(),"+args.slice(4).map((_,i)=>"$"+(i+5)).join(",")+") returning id",args);triageId=t.id;kind="record_triage";stage="waiting_consultation";
  }else if(op==="ubs_encounter_start"){
   must(encounterRole&&ep.stage==="called_consultation"&&ep.caller_subject===id&&ep.caller_posting_id===scope.posting);const e=await one("insert into public.health_encounters(operation_key,episode_id,unit_id,arrived_at,posting_id,started_at) values($1,$2,$3,(select arrived_at from public.health_episodes where id=$2 and unit_id=$3),$4,now()) returning id",[b.intent,ep.id,u,scope.posting]);await q("insert into public.health_encounter_details(encounter_id,practice_kind,attendance_kind,participation_kind,s05_documentation_required) values($1,$3,$2,'individual',true)",[e.id,ep.appointment_id?"scheduled":"spontaneous",role==="dental"?"dental":role==="nursing"?"nursing":multiRole(role)?role:"medical"]);encounterId=e.id;kind="start_encounter";stage="in_encounter";
  }else if(op==="ubs_encounter_end"){
   must(encounterRole&&ep.stage==="in_encounter"&&ep.flow_posting===scope.posting&&ep.actor_id===id&&ep.encounter_id);must(await one("select 1 from public.health_encounter_details d where d.encounter_id=$1 and (not d.s05_documentation_required or (d.final_conduct is not null and exists(select 1 from public.health_clinical_notes n where n.encounter_id=d.encounter_id)))",[ep.encounter_id])||!await one("select 1 from public.health_encounter_details where encounter_id=$1",[ep.encounter_id]),"Registre e confirme a evolução clínica antes de encerrar a consulta.");if(role==="nursing")must(await one("select 1 from public.health_clinical_notes where encounter_id=$1 and nursing_implementation is not null and nursing_evolution is not null and revision_no=(select max(revision_no) from public.health_clinical_notes where encounter_id=$1)",[ep.encounter_id]),"Confirme o registro do Processo de Enfermagem antes de encerrar.");if(role==="dental")must(await one("select 1 from public.health_dental_assessments where encounter_id=$1",[ep.encounter_id]),"Confirme a ficha de Saúde Bucal antes de encerrar.");const e=await one("update public.health_encounters set ended_at=now() where id=$1 and episode_id=$2 and posting_id=$3 and ended_at is null returning id",[ep.encounter_id,ep.id,scope.posting]);must(e);encounterId=e.id;kind="end_encounter";stage="encounter_ended";
  }else if(op==="ubs_episode_close"&&role==="vaccination"){
   must(ep.stage==="called_vaccination"&&ep.caller_subject===id&&ep.caller_posting_id===scope.posting&&b.completed===true,"Confirme a conclusão do atendimento vacinal.");
   const outcome=String(b.vaccination_outcome);must(["administered","historical_only","not_administered"].includes(outcome),"Informe o resultado factual do atendimento.");
   const counts=await one("select count(*) filter(where record_kind='administered')::int applied,count(*) filter(where record_kind='historical')::int historical from public.health_vaccination_records v where episode_id=$1 and not exists(select 1 from public.health_vaccination_operations o where o.vaccination_id=v.id and o.operation_kind='void')",[ep.id]);
   must(outcome==="administered"?counts.applied>0:outcome==="historical_only"?counts.applied===0&&counts.historical>0:counts.applied===0,"O resultado precisa corresponder aos registros efetivamente confirmados.");
   const why=outcome==="not_administered"?need(b.reason,240):null;
   const label=outcome==="administered"?"Atendimento vacinal concluído com aplicação registrada.":outcome==="historical_only"?"Atendimento vacinal concluído com transcrição de histórico.":"Atendimento vacinal concluído sem aplicação registrada.";
   const evt=await demandEvent({id:ep.demand_id},"completed",label,null,crypto.randomUUID());eventId=evt.id;
   await q("update public.health_episodes set closed_at=now(),vaccination_outcome=$2,vaccination_outcome_reason=$3 where id=$1 and closed_at is null",[ep.id,outcome,why]);kind="close_episode";stage="closed";
  }else if(op==="ubs_episode_close"){
   must(encounterRole&&ep.stage==="encounter_ended"&&ep.flow_posting===scope.posting&&ep.actor_id===id&&ep.encounter_id&&b.completed===true,"Confirme a consulta efetivamente concluída.");
   must(await one("select 1 from public.health_encounters where id=$1 and episode_id=$2 and posting_id=$3 and ended_at is not null",[ep.encounter_id,ep.id,scope.posting]));
   const evt=await demandEvent({id:ep.demand_id},"completed",null,null,crypto.randomUUID());eventId=evt.id;
   if(multiRole(role)){await multiClose({q,id,scope,episode:ep,digest,services,must});const reg=await one("select c.id,re.sequence_no from public.health_regulation_cases c join lateral(select sequence_no,event_kind from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)re on re.event_kind='booked' where c.demand_id=$1",[ep.demand_id]);if(reg)await q("insert into public.health_regulation_events(case_id,demand_id,sequence_no,event_kind,occurred_at,operation_key,actor_id,assignment_id,completion_reference) values($1,$2,$3,'completed',now(),$4,$5,$6,$7)",[reg.id,ep.demand_id,Number(reg.sequence_no)+1,crypto.randomUUID(),id,scope.assignment,"Atendimento local concluído e evolução registrada."]);}
   if(role==="dental"){
    const a=await one("select id,revision_no,return_due::text from public.health_dental_assessments where encounter_id=$1 order by revision_no desc limit 1",[ep.encounter_id]);
    if(a?.return_due){
     const original=await one("select service_id,person_id,routed_department_code from public.health_demands where id=$1",[ep.demand_id]);
     const svc=(await services()).find(x=>x.id===original.service_id);must(svc&&svc.route===scope.department,"O serviço de retorno precisa estar ativo nesta unidade.");
     const key=crypto.randomUUID();const target=await one("insert into public.health_demands(operation_key,person_id,service_id,requesting_unit_id,requested_at,secretariat_code,routed_department_code,request_description,requested_by,origin_assignment_id,receiving_unit_id,origin_posting_id,requested_return_on) values($1,$2,$3,$4,now(),$5,$6,'Retorno odontológico solicitado pelo profissional.',$7,$8,$4,$9,$10) returning id",[key,ep.person_id,original.service_id,u,HEALTH,svc.route,id,scope.assignment,scope.posting,a.return_due]);
     await q("insert into public.health_demand_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,'create',$3,now(),'requested')",[key,target.id,digest]);
     await q("insert into public.health_referral_sources(target_demand_id,person_id,source_demand_id,source_episode_id,source_encounter_id,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7)",[target.id,ep.person_id,ep.demand_id,ep.id,ep.encounter_id,id,scope.assignment]);
     await q("insert into public.health_dental_returns(encounter_id,assessment_id,assessment_revision,target_demand_id) values($1,$2,$3,$4)",[ep.encounter_id,a.id,a.revision_no,target.id]);
    }
   }
   await q("update public.health_episodes set closed_at=now() where id=$1 and closed_at is null",[ep.id]);kind="close_episode";stage="closed";
  }else throw new PublicError("Operação indisponível.");
 }
 const n=Number(ep.revision)+1;await q("insert into public.health_ubs_flow_operations(operation_key,episode_id,sequence_no,operation_kind,result_stage,request_digest,occurred_at,call_id,triage_id,encounter_id,demand_event_id,actor_id,posting_id,assignment_id) values($1,$2,$3,$4,$5,$6,now(),$7,$8,$9,$10,$11,$12,$13)",[b.intent,ep.id,n,kind,stage,digest,callId,triageId,encounterId,eventId,id,scope.posting,scope.assignment]);return finish({ok:true,id:ep.id,stage,revision:String(n)},{episode:ep.id,stage,room:b.room??null,reason:role==="vaccination"?null:opt(b.reason,240)});
}
