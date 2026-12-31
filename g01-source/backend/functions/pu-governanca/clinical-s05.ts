import type {DB} from "./service.ts";
type Input=Record<string,unknown>;
type Scope={assignment:string;posting:string;unit_id:string;department:string;role:string};
type Args={q:DB;id:string;op:string;b:Input;scope:Scope;services:()=>Promise<any[]>;must:(v:unknown,m?:string)=>void;finish?:(result:Input,meta:Input)=>Promise<any>;digest?:string};
export const CLINICAL_WRITES=new Set(["ubs_clinical_note","ubs_clinical_condition","ubs_clinical_procedure","ubs_clinical_referral"]);
export const CLINICAL_READS=new Set(["ubs_clinical_detail","ubs_clinical_history"]);
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
export async function clinicalS05({q,id,op,b,scope,services,must,finish,digest}:Args){
 must(scope.role==="consultation","Atendimento clínico indisponível para sua competência.");
 const one=async(sql:string,args:unknown[]=[]) => (await q(sql,args))[0];
 const write=CLINICAL_WRITES.has(op),u=scope.unit_id,p=scope.posting;
 // The encounter must originate from this clinician's recorded S04 start in this unit.
 // A current matching G03 grant is already verified and locked by ubsFlow.
 const base=`select e.id,e.episode_id,e.started_at,e.ended_at,ep.closed_at,ep.demand_id,ep.appointment_id,d.person_id,pm.full_name,pm.preferred_name,pm.birth_date::text,s.display_name service,dt.practice_kind,dt.attendance_kind,dt.final_conduct,dt.s05_documentation_required
 from public.health_encounters e join public.health_episodes ep on ep.id=e.episode_id and ep.unit_id=e.unit_id
 join public.health_demands d on d.id=ep.demand_id join public.person_master pm on pm.id=d.person_id join public.health_services s on s.id=d.service_id
 left join public.health_encounter_details dt on dt.encounter_id=e.id
 join public.health_ubs_flow_operations o on o.encounter_id=e.id and o.episode_id=e.episode_id and o.operation_kind='start_encounter' and o.posting_id=e.posting_id and o.actor_id=$3
 where e.unit_id=$1 and e.posting_id=$2`;
 if(op==="ubs_clinical_history")return await q(base+" and e.ended_at is not null and ep.closed_at is not null order by e.ended_at desc,e.id limit 100",[u,p,id]);
 must(uuid(b.episode),"Selecione o atendimento.");
 const e=await one(base+" and e.episode_id=$4 order by e.started_at desc limit 1",[u,p,id,b.episode]);must(e);
 if(write)must(e.ended_at==null&&e.closed_at==null,"A consulta já foi encerrada. Nenhum registro foi alterado.");
 const active=await one("select result_stage,actor_id,posting_id,encounter_id from public.health_ubs_flow_operations where episode_id=$1 order by sequence_no desc limit 1",[e.episode_id]);
 if(write)must(active?.result_stage==="in_encounter"&&active.actor_id===id&&active.posting_id===p&&active.encounter_id===e.id);
 if(!e.practice_kind&&write)await q("insert into public.health_encounter_details(encounter_id,practice_kind,attendance_kind,participation_kind,s05_documentation_required) values($1,'medical',$2,'individual',true)",[e.id,e.appointment_id?"scheduled":"spontaneous"]);
 const notes=await q("select id,revision_no,recorded_at,subjective,objective,assessment,plan_text,correction_reason,attendance_kind,final_conduct from public.health_clinical_notes where encounter_id=$1 order by revision_no desc",[e.id]);
 if(op==="ubs_clinical_detail"){
  const conditions=await q("select id,code_system,code_version,condition_code,status,note,recorded_at from public.health_condition_observations where encounter_id=$1 order by recorded_at,id",[e.id]);
  const procedures=await q("select r.id,c.display_name,c.local_code,c.official_code,c.official_catalog_version,r.quantity,r.performed_at from public.health_performed_procedures r join public.health_procedure_catalog c on c.id=r.procedure_id where r.encounter_id=$1 order by r.performed_at,r.id",[e.id]);
  const referrals=await q(`select r.target_demand_id,d.requested_at,s.display_name service,r.clinical_reason,coalesce(ev.event_kind,'requested') status from public.health_referral_sources r join public.health_demands d on d.id=r.target_demand_id and d.person_id=r.person_id join public.health_services s on s.id=d.service_id left join lateral (select event_kind from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1) ev on true where r.source_encounter_id=$1 order by d.requested_at`,[e.id]);
  const incoming=await one("select clinical_reason from public.health_referral_sources where target_demand_id=$1 and person_id=$2",[e.demand_id,e.person_id]);
  return {encounter:e,notes,conditions,procedures,referrals,incoming:incoming?.clinical_reason??null,services:e.ended_at?[]:await services(),catalog:e.ended_at?[]:await q("select id,display_name,local_code,official_code,official_catalog_version from public.health_procedure_catalog order by display_name limit 500")};
 }
 function str(v:unknown,max:number,required=false){must(v==null||typeof v==="string","Confira o texto informado.");const s=String(v??"").trim();must(s.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)&&(!required||s.length>=3),"Confira o texto informado.");return s||null}
 async function record(kind:string,recordId:string,rev:number|null=null){await q("insert into public.health_clinical_operations(operation_key,encounter_id,operation_kind,request_digest,recorded_at,record_id,revision_no,actor_id,assignment_id) values($1,$2,$3,$4,now(),$5,$6,$7,$8)",[b.intent,e.id,kind,digest,recordId,rev,id,scope.assignment]);return finish!({ok:true,id:e.episode_id,encounter_id:e.id,record_id:recordId,revision:rev==null?null:String(rev)},{episode:e.episode_id,encounter:e.id,record:recordId,kind})}
 if(op==="ubs_clinical_note"){
  const prior=notes[0];const rev=Number(prior?.revision_no??0);must(b.note_revision===String(rev),"A anotação foi atualizada. Confira a revisão antes de salvar.");
  const subjective=str(b.subjective,4000),objective=str(b.objective,4000),assessment=str(b.assessment,4000,true),plan=str(b.plan_text,4000,true);
  const attendance=String(b.attendance_kind);must(["scheduled","programmed","spontaneous","initial_listening","other"].includes(attendance),"Informe o tipo de atendimento.");
  const conduct=str(b.final_conduct,240,true);const reason=rev?str(b.correction_reason,500,true):null;
  const n=await one("insert into public.health_clinical_notes(operation_key,encounter_id,revision_no,previous_note_id,previous_revision_no,correction_reason,recorded_at,subjective,objective,assessment,plan_text,actor_id,assignment_id,attendance_kind,final_conduct) values($1,$2,$3,$4,$5,$6,now(),$7,$8,$9,$10,$11,$12,$13,$14) returning id",[b.intent,e.id,rev+1,prior?.id??null,rev||null,reason,subjective,objective,assessment,plan,id,scope.assignment,attendance,conduct]);
  await q("update public.health_encounter_details set attendance_kind=$2,final_conduct=$3 where encounter_id=$1",[e.id,attendance,conduct]);return record("note",n.id,rev+1)
 }
 if(op==="ubs_clinical_condition"){
  const system=String(b.code_system),code=str(b.condition_code,12,true)?.toUpperCase();must(system==="CIAP2"||system==="CID10","Selecione CIAP-2 ou CID-10.");must(system==="CIAP2"?/^[A-Z][0-9]{2}$/.test(code??""):/^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/.test(code??""),"Confira o formato do código.");const version=str(b.code_version,40);must(version,"Informe a versão da classificação.");const status=String(b.status);must(["active","latent","resolved","suspected","other"].includes(status),"Informe a situação observada.");
  const n=await one("insert into public.health_condition_observations(encounter_id,code_system,code_version,condition_code,status,recorded_at,note) values($1,$2,$3,$4,$5,now(),$6) returning id",[e.id,system,version,code,status,str(b.note,800)]);return record("condition",n.id)
 }
 if(op==="ubs_clinical_procedure"){
  must(uuid(b.procedure)&&await one("select id from public.health_procedure_catalog where id=$1",[b.procedure]),"Selecione um procedimento do catálogo.");const quantity=Number(b.quantity);must(Number.isInteger(quantity)&&quantity>=1&&quantity<=100,"Informe quantidade válida.");
  const n=await one("insert into public.health_performed_procedures(operation_key,encounter_id,procedure_id,performed_at,quantity) values($1,$2,$3,now(),$4) returning id",[b.intent,e.id,b.procedure,quantity]);return record("procedure",n.id)
 }
 if(op==="ubs_clinical_referral"){
  must(uuid(b.service),"Selecione o serviço de destino.");const s=(await services()).find(x=>x.id===b.service);must(s,"Serviço sem destino ativo.");
  const reason=str(b.clinical_reason,2000,true);
  const duplicate=await one("select d.id from public.health_demands d left join lateral(select event_kind from public.health_demand_events where demand_id=d.id order by sequence_no desc limit 1)x on true where d.person_id=$1 and d.service_id=$2 and coalesce(x.event_kind,'requested') not in ('completed','cancelled','rejected','absent') limit 1",[e.person_id,s.id]);must(!duplicate,"Já existe solicitação ativa para este cidadão e serviço. Confira com o setor responsável antes de abrir outra.");
  const d=await one("insert into public.health_demands(operation_key,person_id,service_id,requesting_unit_id,requested_at,secretariat_code,routed_department_code,request_description,requested_by,origin_assignment_id,receiving_unit_id,origin_posting_id) values($1,$2,$3,$4,now(),'saude_vigilancia_sanitaria',$5,'Encaminhamento do atendimento clínico.',$6,$7,$8,$9) returning id",[b.intent,e.person_id,s.id,u,s.route,id,scope.assignment,s.route===scope.department?u:null,p]);
  await q("insert into public.health_demand_operations(operation_key,demand_id,operation_kind,request_digest,occurred_at,result_status) values($1,$2,'create',$3,now(),'requested')",[b.intent,d.id,digest]);
  await q("insert into public.health_referral_sources(target_demand_id,person_id,source_demand_id,source_episode_id,source_encounter_id,clinical_reason,actor_id,assignment_id) values($1,$2,$3,$4,$5,$6,$7,$8)",[d.id,e.person_id,e.demand_id,e.episode_id,e.id,reason,id,scope.assignment]);
  return finish!({ok:true,id:e.episode_id,encounter_id:e.id,record_id:d.id},{episode:e.episode_id,encounter:e.id,referral:d.id,service:s.id})
 }
 throw Error("Operação clínica desconhecida.");
}
