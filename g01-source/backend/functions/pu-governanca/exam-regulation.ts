import type {DB} from "./service.ts";
import {validCivilDate} from "./registry-rules.ts";
type Input=Record<string,unknown>;
type Scope={assignment:string;posting:string|null;unit_id:string;department:string;role:string};
type Args={q:DB;id:string;op:string;b:Input;scope:Scope;today:string;must:(v:unknown,m?:string)=>void;finish?:(r:Input,m:Input)=>Promise<any>;digest?:string};
export const REG_READS=new Set(["ubs_regulation_list","ubs_regulation_detail","ubs_exam_lab_list","ubs_exam_lab_detail"]);
export const REG_WRITES=new Set(["ubs_regulation_advance","ubs_exam_sample","ubs_exam_report"]);
export function regAllowed(op:string,role:string){return op.startsWith("ubs_regulation_")?["regulation_review","regulation_ops"].includes(role):op==="ubs_exam_sample"?["exam_collection","exam_result"].includes(role):op==="ubs_exam_report"?role==="exam_result":["exam_collection","exam_result"].includes(role)}
const uid=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
export async function examRegulation({q,id,op,b,scope,today,must,finish,digest}:Args){
 must(regAllowed(op,scope.role),"Atividade indisponível para sua competência.");
 const one=async(s:string,a:unknown[]=[]) => (await q(s,a))[0],u=scope.unit_id,p=scope.posting,review=scope.role==="regulation_review",ops=scope.role==="regulation_ops",reg=review||ops;
 function opt(v:unknown,n=240){if(v==null||v==="")return null;must(typeof v==="string"&&v.trim().length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v),"Confira a informação.");return String(v).trim()||null}
 function need(v:unknown,n=240){const s=opt(v,n);must(s&&s.length>=3,"Informe a referência ou justificativa.");return s!}
 function short(v:unknown,n:number){const x=opt(v,n);must(x,"Preencha o valor ou unidade.");return x!}
 const base=`select d.id demand_id,d.person_id,d.receiving_unit_id,d.requested_at,d.request_description,pm.full_name,pm.preferred_name,pm.birth_date::text,s.display_name service,s.care_flow,
 coalesce(de.event_kind,'requested') demand_status,coalesce(de.sequence_no,0)::text demand_revision,
 c.id case_id,c.external_system_label,c.external_reference,coalesce(re.event_kind,'new') stage,coalesce(re.sequence_no,0)::text revision,re.scheduled_for,re.destination_label,
 (select priority_label from public.health_regulation_events z where z.case_id=c.id and z.priority_label is not null order by sequence_no desc limit 1) priority_label,
 eo.id order_id,coalesce(eo.exam_label_snapshot,ec.display_name) exam_name,eo.instructions,coalesce(eo.requires_sample_snapshot,ec.requires_sample,false) requires_sample,
 (select count(*)::int from public.health_exam_samples where exam_order_id=eo.id) sample_count,
 (select count(*)::int from public.health_exam_reports where exam_order_id=eo.id) report_count
 from public.health_demands d join public.person_master pm on pm.id=d.person_id join public.health_services s on s.id=d.service_id
 join public.municipal_service_units src on src.id=d.requesting_unit_id
 left join lateral(select * from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1)de on true
 left join public.health_regulation_cases c on c.demand_id=d.id
 left join lateral(select * from public.health_regulation_events where case_id=c.id order by sequence_no desc limit 1)re on true
 left join public.health_exam_orders eo on eo.demand_id=d.id left join public.health_exam_catalog ec on ec.id=eo.exam_id
 where s.care_flow in ('exam','regulation') and d.routed_department_code=$2 and (d.receiving_unit_id=$1 ${reg?"or (d.receiving_unit_id is null and (src.department_code is distinct from $2 or d.requesting_unit_id=$1))":""})${reg?"":" and eo.id is not null and re.event_kind in ('booked','completed')"}`;
 function summary(row:any){if(!row)return row;const {instructions,request_description,...rest}=row;return review?{...rest,request_description}:ops?rest:{...rest,instructions}}
 async function item(){must(uid(b.demand));const rows=await q(base+" and d.id=$3",[u,scope.department,b.demand]);must(rows.length===1,"Solicitação indisponível ou exige conciliação de pedidos.");return rows[0]}
 async function history(caseId:unknown){if(!caseId)return [];return q(`select sequence_no,event_kind,occurred_at,scheduled_for,destination_label,priority_label,completion_reference,${review?"reason":"case when event_kind in ('returned','denied','cancelled') then 'Decisão registrada; confira com o setor responsável.' when event_kind='absent' then 'Não comparecimento confirmado.' end as reason"} from public.health_regulation_events where case_id=$1 order by sequence_no desc limit 100`,[caseId])}
 async function reports(order:unknown){if(!order)return [];return q(`select r.id,r.sample_id,r.reported_at,r.received_at,r.source_reference,r.revision_no,r.correction_reason,(select coalesce(jsonb_agg(jsonb_build_object('component_code',o.component_code,'numeric_value',o.numeric_value::text,'text_value',o.text_value,'unit_label',o.unit_label,'reference_label',o.reference_label) order by o.component_code),'[]'::jsonb) from public.health_exam_observations o where o.report_id=r.id) observations from public.health_exam_reports r where r.exam_order_id=$1 order by revision_no desc`,[order])}
 if(op==="ubs_regulation_list"||op==="ubs_exam_lab_list"){const rows=await q(base+" order by d.requested_at,d.id limit 200",[u,scope.department]);return {today,rows:rows.map(summary)}}
 const d=await item();
 if(op==="ubs_regulation_detail")return {item:summary(d),history:await history(d.case_id),clinical_reason:review?(await one("select clinical_reason from public.health_referral_sources where target_demand_id=$1 and person_id=$2",[d.demand_id,d.person_id]))?.clinical_reason??null:null};
 if(op==="ubs_exam_lab_detail")return {item:summary(d),samples:await q("select id,collected_at,specimen_label,source_reference from public.health_exam_samples where exam_order_id=$1 order by collected_at desc",[d.order_id]),reports:scope.role==="exam_result"?await reports(d.order_id):[]};
 must(b.revision===d.revision,"A solicitação mudou. Atualize antes de confirmar.");
 async function examEvent(kind:string,record:any,sample:any=null){await q("insert into public.health_exam_operation_events(operation_key,operation_kind,request_digest,occurred_at,demand_id,exam_order_id,sample_id,report_id,actor_id,assignment_id) values($1,$2,$3,now(),$4,$5,$6,$7,$8,$9)",[b.intent,kind,digest,d.demand_id,d.order_id,sample,kind==="report"?record:null,id,scope.assignment]);return finish!({ok:true,id:d.demand_id,record_id:record},{demand:d.demand_id,order:d.order_id,kind})}
 if(op==="ubs_exam_sample"){
  must(d.stage==="booked"&&d.requires_sample&&!d.report_count,"A coleta exige agendamento confirmado e exame que utilize amostra, antes do resultado.");must(uid(d.order_id));const specimen=need(b.specimen_label,120),source=opt(b.source_reference,240);must(!await one("select 1 from public.health_exam_samples where exam_order_id=$1 and lower(specimen_label)=lower($2)",[d.order_id,specimen]),"A identificação da amostra já está registrada.");
  const row=await one("insert into public.health_exam_samples(operation_key,exam_order_id,collected_at,specimen_label,source_reference,actor_id,assignment_id) values($1,$2,now(),$3,$4,$5,$6) returning id",[b.intent,d.order_id,specimen,source,id,scope.assignment]);return examEvent("sample",row.id,row.id)
 }
 if(op==="ubs_exam_report"){
  must(d.stage==="booked"||d.stage==="completed");const prior=await one("select id,revision_no from public.health_exam_reports where exam_order_id=$1 order by revision_no desc limit 1",[d.order_id]);const rev=Number(prior?.revision_no??0);must(b.report_revision===String(rev),"O resultado mudou. Confira a revisão.");must(d.stage!=="completed"||rev>0,"Atendimento já concluído.");
  let sample:any=null;if(b.sample){must(uid(b.sample));sample=await one("select id,collected_at from public.health_exam_samples where id=$1 and exam_order_id=$2",[b.sample,d.order_id]);must(sample,"Selecione amostra deste pedido.");}must(!d.requires_sample||sample,"Confirme a amostra correspondente.");
  const day=b.reported_day,time=b.reported_time;must(typeof day==="string"&&validCivilDate(day,today)&&typeof time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),"Confira data e horário do documento.");
  const when=await one("select (($1::date+$2::time) at time zone 'America/Sao_Paulo') reported, (($1::date+$2::time) at time zone 'America/Sao_Paulo')<=now() valid,($3::timestamptz is null or (($1::date+$2::time) at time zone 'America/Sao_Paulo')>=date_trunc('minute',$3::timestamptz)) after_sample",[day,time,sample?.collected_at??null]);must(when.valid&&when.after_sample,"Resultado futuro ou anterior à coleta.");
  const source=need(b.source_reference,240),observations=Array.isArray(b.observations)?b.observations:[];must(observations.length>=1&&observations.length<=30,"Registre de 1 a 30 componentes confirmados.");
  const seen=new Set<string>();const lines=observations.map((r:any)=>{const component=opt(r.component_code,120);must(component,"Informe componente.");must(!seen.has(String(component).toLowerCase()),"Componente repetido.");seen.add(String(component).toLowerCase());const numeric=r.kind==="numeric";must(numeric||r.kind==="text","Selecione resultado numérico ou textual.");let value:string|null=null;if(numeric){must(typeof r.value==="string"&&/^-?\d{1,15}(?:\.\d{1,10})?$/.test(r.value),"Informe número finito com ponto decimal.");value=r.value;}return {component,numeric:value,text:numeric?null:short(r.value,1500),unit:numeric?short(r.unit_label,60):opt(r.unit_label,60),reference:opt(r.reference_label,200)}});
  const row=await one("insert into public.health_exam_reports(operation_key,exam_order_id,sample_id,reported_at,received_at,source_reference,revision_no,previous_report_id,previous_revision_no,correction_reason,actor_id,assignment_id) values($1,$2,$3,$4,now(),$5,$6,$7,$8,$9,$10,$11) returning id",[b.intent,d.order_id,sample?.id??null,when.reported,source,rev+1,prior?.id??null,rev||null,rev?need(b.correction_reason,500):null,id,scope.assignment]);
  for(const r of lines)await q("insert into public.health_exam_observations(report_id,component_code,numeric_value,text_value,unit_label,reference_label) values($1,$2,$3,$4,$5,$6)",[row.id,r.component,r.numeric,r.text,r.unit,r.reference]);return examEvent("report",row.id,sample?.id??null)
 }
 must(reg&&op==="ubs_regulation_advance"&&b.demand_revision===d.demand_revision,"Atualize a situação da demanda.");
 const action=String(b.action),stage=d.stage;let publicEvent:string|null=null,scheduled:any=null,destination=null,priority=null,reason:null|string=null,completion=null;
 must(d.demand_status!=="completed"&&d.demand_status!=="cancelled"&&d.demand_status!=="rejected","Demanda encerrada.");
 let cid=d.case_id;
 if(action==="queued"){
  must((stage==="new"&&["requested","resubmitted","accepted"].includes(d.demand_status))||(["returned","resubmitted"].includes(stage)&&d.demand_status==="resubmitted"),"Solicitação não disponível para receber.");
  if(!cid){const row=await one("insert into public.health_regulation_cases(demand_id,requested_at) values($1,$2) returning id",[d.demand_id,d.requested_at]);cid=row.id}
  if(!d.receiving_unit_id)await q("update public.health_demands set receiving_unit_id=$2 where id=$1 and receiving_unit_id is null",[d.demand_id,u]);if(d.demand_status!=="accepted")publicEvent="accepted";
 }else if(action==="authorized"){
  must(review&&stage==="queued"&&(d.care_flow!=="exam"||d.order_id),"A autorização clínica exige revisão por profissional habilitado e pedido estruturado de exame.");priority=String(b.priority_label);must(["routine","priority","urgent"].includes(priority),"Selecione a prioridade conferida pelo regulador.");reason=need(b.reason,500);
 }else if(action==="returned"||action==="denied"){
  must(review&&stage==="queued","Somente revisão clínica de solicitação em análise.");reason=need(b.reason,500);publicEvent=action==="returned"?"returned":"rejected";
 }else if(action==="booked"){
  must(ops&&["authorized","booked","absent"].includes(stage),"Confirme autorização antes do agendamento.");must(!d.sample_count&&!d.report_count,"Não reagende pedido com fato de execução registrado.");
  const day=b.day,time=b.time;must(typeof day==="string"&&validCivilDate(day,"9999-12-31")&&day>=today&&typeof time==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time),"Informe data e horário confirmados.");
  const when=await one("select (($1::date+$2::time) at time zone 'America/Sao_Paulo') as at, (($1::date+$2::time) at time zone 'America/Sao_Paulo')>=date_trunc('minute',now()) valid",[day,time]);must(when.valid,"O horário informado já passou.");scheduled=when.at;destination=need(b.destination_label,160);const sys=opt(b.external_system_label,80),ref=opt(b.external_reference,160);must((!sys&&!ref)||!!sys&&!!ref,"Registre sistema e referência juntos, quando houver confirmação externa.");
  if(sys&&ref){must(!await one("select 1 from public.health_regulation_cases where external_system_label=$1 and external_reference=$2 and id<>$3",[sys,ref,cid]),"Referência já vinculada a outra solicitação.");must(!d.external_reference||d.external_reference===ref&&d.external_system_label===sys,"Referência registrada exige conferência para alteração.");await q("update public.health_regulation_cases set external_system_label=$2,external_reference=$3 where id=$1",[cid,sys,ref])}
  publicEvent=stage==="booked"?"rescheduled":"scheduled";
 }else if(action==="absent"){
  must(ops&&stage==="booked"&&!d.sample_count&&!d.report_count&&await one("select 1 from public.health_regulation_events where case_id=$1 and sequence_no=$2 and scheduled_for<now()",[cid,d.revision]),"Registre ausência apenas após o horário confirmado, sem execução registrada.");reason=need(b.reason);publicEvent="absent";
 }else if(action==="completed"){
  must(ops&&stage==="booked"&&await one("select 1 from public.health_regulation_events where case_id=$1 and sequence_no=$2 and scheduled_for<=now()",[cid,d.revision]),"Confirme a execução depois do horário.");must(d.care_flow!=="exam"||d.report_count>0,"A conclusão de exame exige resultado registrado.");completion=need(b.completion_reference,240);publicEvent="completed";
 }else if(action==="cancelled"){
  must(ops&&["queued","authorized","booked","absent"].includes(stage)&&!d.sample_count&&!d.report_count,"Não cancele uma execução registrada.");reason=need(b.reason);publicEvent="cancelled";
 }else must(false,"Transição indisponível.");
 let ev:any=null;if(publicEvent){const publicReason=publicEvent==="returned"?"Solicitação devolvida para conferência pela regulação.":publicEvent==="rejected"?"Solicitação não autorizada. Consulte o setor responsável.":publicEvent==="cancelled"?"Cancelamento registrado pela regulação.":publicEvent==="absent"?"Não comparecimento confirmado.":null;ev=await one("insert into public.health_demand_events(demand_id,sequence_no,event_kind,occurred_at,scheduled_for,reason,actor_id,assignment_id) values($1,$2,$3,now(),$4,$5,$6,$7) returning id",[d.demand_id,Number(d.demand_revision)+1,publicEvent,scheduled,publicReason,id,scope.assignment]);await q("insert into public.health_demand_operations(operation_key,demand_id,event_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,$3,'advance',$4,now(),$5)",[b.intent,d.demand_id,ev.id,digest,publicEvent]);
 if(publicEvent==="absent"){const c=await one("insert into public.acs_search_cases(person_id,source_kind,demand_id,demand_event_id,opened_at,opened_by,assignment_id) values($1,'missed_appointment',$2,$3,now(),$4,$5) returning id",[d.person_id,d.demand_id,ev.id,id,scope.assignment]);await q("insert into public.acs_search_events(case_id,sequence_no,event_kind,occurred_at,due_on,reason,actor,assignment_id) values($1,1,'scheduled',now(),$2,'Não comparecimento confirmado pela regulação; conferir situação.',$3,$4)",[c.id,today,id,scope.assignment])}}
 await q("insert into public.health_regulation_events(case_id,demand_id,sequence_no,event_kind,occurred_at,schedule_event_id,scheduled_for,destination_label,reason,operation_key,actor_id,assignment_id,priority_label,completion_reference) values($1,$2,$3,$4,now(),$5,$6,$7,$8,$9,$10,$11,$12,$13)",[cid,d.demand_id,Number(d.revision)+1,action,action==="booked"?ev?.id:null,scheduled,destination,reason,b.intent,id,scope.assignment,priority,completion]);
 return finish!({ok:true,id:d.demand_id,stage:action},{demand:d.demand_id,regulation:cid,stage:action})
}
