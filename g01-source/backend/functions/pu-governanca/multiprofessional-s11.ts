import type {DB} from "./service.ts";
import {validCivilDate} from "./registry-rules.ts";
const cbo={psychology:["251510"],physiotherapy:["223605"],nutrition:["223710"]} as const;
type Practice=keyof typeof cbo;
export const multiRole=(v:unknown):v is Practice=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(cbo,v);
export const multiCbo=(v:Practice)=>cbo[v];
type Scope={role:string;unit_id:string;posting:string;assignment:string;department:string};
type Base={q:DB;id:string;scope:Scope;e:any};
type Must=(v:unknown,m?:string)=>void;
type Input=Record<string,unknown>;
const uuid=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
async function plans({q,id,scope,e}:Base){
 // Only the current encounter or a confirmed return explicitly linked to this plan, same qualified professional.
 return q(`select p.id,p.goal_text,p.opened_at,coalesce(ev.event_kind,'opened') status,coalesce(ev.sequence_no,0)::text revision
  from public.health_care_plans p join public.health_encounters origin on origin.id=p.origin_encounter_id
  left join lateral(select event_kind,sequence_no from public.health_care_plan_events where plan_id=p.id order by sequence_no desc nulls last limit 1)ev on true
  where p.person_id=$1 and p.actor_id=$2 and p.posting_id=$3 and p.practice_kind=$4 and origin.unit_id=$5
  and (p.origin_encounter_id=$6 or exists(select 1 from public.health_multiprofessional_returns r where r.plan_id=p.id and r.target_demand_id=$7 and r.person_id=p.person_id and r.practice_kind=p.practice_kind))
  order by p.opened_at`,[e.person_id,id,scope.posting,scope.role,scope.unit_id,e.id,e.demand_id]);
}
export async function multiDetail(x:Base){const {q,e,scope}=x;const entries=await plans(x);return {
 plans:await Promise.all(entries.map(async p=>({...p,events:await q("select sequence_no,event_kind,occurred_at,note from public.health_care_plan_events where plan_id=$1 and sequence_no is not null order by sequence_no",[p.id])}))),
 measurements:scope.role==="physiotherapy"?await q("select id,measurement_label,measurement_value::text,unit_label,method_label,recorded_at from public.health_rehab_observations where encounter_id=$1 order by recorded_at,id",[e.id]):scope.role==="nutrition"?await q("select id,weight_kg::text,height_cm::text,method_label,recorded_at from public.health_nutrition_measurements where encounter_id=$1 order by recorded_at,id",[e.id]):[],
 return_request:(await q("select return_due::text,note,target_demand_id,plan_id from public.health_multiprofessional_returns where encounter_id=$1",[e.id]))[0]??null
};}
export async function multiWrite(x:Base&{b:Input;op:string;must:Must;str:(v:unknown,max:number,required?:boolean)=>string|null;record:(kind:string,recordId:string,rev?:number|null)=>Promise<any>}){
 const {q,id,scope,e,b,op,must,str,record}=x;must(multiRole(scope.role));const rows=await plans(x);
 const one=async(s:string,a:unknown[]) => (await q(s,a))[0];
 if(op==="ubs_multi_plan_open"){
  must(!rows.length,"Já existe um plano vinculado a este atendimento.");
  const r=await one("insert into public.health_care_plans(operation_key,person_id,origin_demand_id,origin_episode_id,origin_encounter_id,opened_at,goal_text,actor_id,assignment_id,posting_id,practice_kind) values($1,$2,$3,$4,$5,now(),$6,$7,$8,$9,$10) returning id",[b.intent,e.person_id,e.demand_id,e.episode_id,e.id,str(b.goal,2000,true),id,scope.assignment,scope.posting,scope.role]);return record("plan_open",r.id);
 }
 if(op==="ubs_multi_plan_event"){
  const p=rows.find(r=>r.id===b.plan);must(p&&b.revision===p.revision,"Confira a revisão do plano vinculado.");
  const k=String(b.action);must((["opened","reviewed","adjusted","resumed"].includes(p.status)&&["reviewed","adjusted","paused","completed","cancelled"].includes(k))||(p.status==="paused"&&["resumed","cancelled"].includes(k)),"Transição indisponível.");
  const r=await one("insert into public.health_care_plan_events(operation_key,plan_id,person_id,demand_id,episode_id,encounter_id,event_kind,occurred_at,note,actor_id,assignment_id,sequence_no) values($1,$2,$3,$4,$5,$6,$7,now(),$8,$9,$10,$11) returning id",[b.intent,p.id,e.person_id,e.demand_id,e.episode_id,e.id,k,str(b.note,2000,true),id,scope.assignment,Number(p.revision)+1]);return record("plan_event",r.id);
 }
 if(op==="ubs_multi_measure"){
  const number=(v:unknown)=>{if(v==null||v==="")return null;must(typeof v==="string"&&/^-?\d{1,8}(?:\.\d{1,4})?$/.test(v),"Informe medida numérica válida.");return Number(v)};
  const method=str(b.method,160,true);let r;
  if(scope.role==="physiotherapy"){const value=number(b.value);must(value!==null);r=await one("insert into public.health_rehab_observations(encounter_id,practice_kind,measurement_label,measurement_value,unit_label,method_label,operation_key,actor_id,assignment_id,recorded_at) values($1,'physiotherapy',$2,$3,$4,$5,$6,$7,$8,now()) returning id",[e.id,str(b.label,160,true),value,str(b.unit,60,true),method,b.intent,id,scope.assignment]);}
  else {must(scope.role==="nutrition","Medição específica da Fisioterapia ou Nutrição.");const weight=number(b.weight_kg),height=number(b.height_cm);must((weight!==null||height!==null)&&(weight===null||weight>0)&&(height===null||height>0),"Informe medidas efetivamente realizadas.");r=await one("insert into public.health_nutrition_measurements(operation_key,encounter_id,weight_kg,height_cm,method_label,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7) returning id",[b.intent,e.id,weight,height,method,id,scope.assignment]);}return record("rehab",r.id);
 }
 if(op==="ubs_multi_return"){
  const today=(await one("select ((now() at time zone civil_timezone)::date)::text today from public.municipal_installation",[])).today;
  must(typeof b.due==="string"&&validCivilDate(b.due,"9999-12-31")&&b.due>today,"Informe data futura para a solicitação de retorno.");
  const p=b.plan?rows.find(r=>r.id===b.plan):null;must(!b.plan||p&&!["completed","cancelled"].includes(p.status),"Selecione plano ativo vinculado ao atendimento.");
  must(!await one("select 1 from public.health_multiprofessional_returns where encounter_id=$1",[e.id]),"Retorno já registrado neste atendimento.");
  await q("insert into public.health_multiprofessional_returns(encounter_id,episode_id,demand_id,person_id,practice_kind,plan_id,return_due,note,actor_id,assignment_id,operation_key) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[e.id,e.episode_id,e.demand_id,e.person_id,scope.role,p?.id??null,b.due,str(b.note,800,true),id,scope.assignment,b.intent]);
  return record("plan_event",e.id);
 }
 throw Error("Operação multiprofissional desconhecida.");
}
export async function multiClose({q,id,scope,episode:ep,digest,services,must}:{q:DB;id:string;scope:Scope;episode:any;digest:string;services:()=>Promise<any[]>;must:Must}){
 const one=async(s:string,a:unknown[]) => (await q(s,a))[0];
 const r=await one("select * from public.health_multiprofessional_returns where encounter_id=$1 and actor_id=$2 and person_id=$3 and practice_kind=$4",[ep.encounter_id,id,ep.person_id,scope.role]);if(!r||r.target_demand_id)return;
 const original=await one("select service_id from public.health_demands where id=$1 and person_id=$2",[ep.demand_id,ep.person_id]);const svc=(await services()).find(s=>s.id===original?.service_id&&s.route===scope.department&&s.care_flow===scope.role);
 must(svc,"Serviço de retorno indisponível na unidade. Confira o cadastro antes de concluir.");
 const key=crypto.randomUUID();const d=await one("insert into public.health_demands(operation_key,person_id,service_id,requesting_unit_id,requested_at,secretariat_code,routed_department_code,request_description,requested_by,origin_assignment_id,receiving_unit_id,origin_posting_id,requested_return_on) values($1,$2,$3,$4,now(),'saude_vigilancia_sanitaria',$5,'Retorno solicitado pelo profissional.',$6,$7,$4,$8,$9) returning id",[key,ep.person_id,svc.id,scope.unit_id,svc.route,id,scope.assignment,scope.posting,r.return_due]);
 await q("insert into public.health_demand_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,'create',$3,now(),'requested')",[key,d.id,digest]);
 await q("insert into public.health_referral_sources(target_demand_id,person_id,source_demand_id,source_episode_id,source_encounter_id,clinical_reason,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7,$8)",[d.id,ep.person_id,ep.demand_id,ep.id,ep.encounter_id,r.note,id,scope.assignment]);
 await q("update public.health_multiprofessional_returns set target_demand_id=$2 where encounter_id=$1 and target_demand_id is null",[ep.encounter_id,d.id]);
}
