import {buildMiaModelRequest,validateMiaIntent} from "./mia-intent.ts";
import {focusMiaMetric,type Section} from "./mia-desk.ts";
export type QueueDB=(sql:string,args?:unknown[])=>Promise<any[]>;
type DB=QueueDB;
export type QueueActor = {state:string};
export type QueueError = new(message:string)=>Error;
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
type RoleSection=Section;
type Snapshot={sections:RoleSection[];unavailable:string[]};
const getRoles=(s:Snapshot)=>[...new Set(s.sections.map(x=>x.role))].sort();
const sameRoles=(a:string[],b:string[])=>a.length===b.length&&a.every((r,i)=>r===b[i]);
export async function miaQueueUser(q:DB,subject:string,op:string,input:Record<string,unknown>,snapshot:()=>Promise<Snapshot>,PublicError:QueueError,missed?:()=>Promise<unknown>,searches?:()=>Promise<unknown>,demands?:()=>Promise<unknown>){
 const must=(v:unknown,m="A conversa experimental não está disponível para esta conta.")=>{if(!v)throw new PublicError(m)};
 // Caller is already authenticated, active and linked by canonical actor().
 must((await q("select 1 from pu_entry.mia_pilot_actor where subject=$1 and expires_at>now() for share",[subject])).length);
 if(op==="mia_chat_start"){
  const question=typeof input.question==="string"?input.question.trim():"";
  must(question.length>0&&question.length<=500,"Escreva uma pergunta de até 500 caracteres.");
  await q("update pu_entry.mia_text_job set state='cancelled',question=null,result=null where subject=$1 and state in ('pending','leased') and expires_at<=now()",[subject]);
  must((await q("select 1 from pu_entry.mia_model_worker w join pu_entry.account a on a.subject=w.subject and a.active and not a.provisional and a.pending_reset is null where w.expires_at>now() and w.last_seen_at>now()-interval '2 minutes' and not exists(select 1 from pu_entry.placement p where p.subject=w.subject) and not exists(select 1 from pu_journey_candidate.assignments j where j.recipient=w.subject and j.revoked_at is null) limit 1")).length,"A MIA está sem conexão com o motor agora. Tente novamente em instantes.");
  const roles=getRoles(await snapshot());
  let previous:string|null=null;
  if(input.previous_id!==undefined&&input.previous_id!==null){
   must(uuid(input.previous_id),"A conversa anterior não foi identificada.");
   const [p]=await q("select id,roles from pu_entry.mia_text_job where id=$1 and subject=$2 and state='complete' and created_at>now()-interval '30 minutes'",[input.previous_id,subject]);
   must(p&&sameRoles(p.roles,roles),"O contexto anterior mudou. Comece uma nova conversa.");
   previous=p.id;
  }
  const [job]=await q("insert into pu_entry.mia_text_job(subject,question,roles,previous_id) values($1,$2,$3::text::jsonb,$4) on conflict(subject) where state in ('pending','leased') do nothing returning id",[subject,question,JSON.stringify(roles),previous]);
  must(job?.id,"Você já tem uma pergunta em processamento. Aguarde ou cancele.");
  return {state:"pending",id:job.id};
 }
 must(uuid(input.id),"Conversa não identificada.");
 const [job]=await q("select state,roles,result,expires_at>now() current from pu_entry.mia_text_job where id=$1 and subject=$2 for update",[input.id,subject]);
 must(job,"Conversa indisponível.");
 if(op==="mia_chat_cancel"||!job.current){
  if(job.state==="pending"||job.state==="leased")await q("update pu_entry.mia_text_job set state='cancelled',question=null,result=null where id=$1 and subject=$2",[input.id,subject]);
  return {state:"cancelled"};
 }
 if(job.state!=="complete")return {state:job.state};
 const current=await snapshot(),roles=getRoles(current);
 must(Array.isArray(job.roles)&&sameRoles(job.roles,roles),"Seus acessos foram atualizados. Envie novamente a pergunta.");
 const intent=validateMiaIntent(job.result,roles);
 const sections=intent.kind==="metric"?focusMiaMetric(current.sections,intent.roles[0],intent.metric!):intent.kind==="overview"?current.sections:intent.kind==="select"?current.sections.filter(s=>intent.roles.includes(s.role)):[];
 if(intent.kind==="acs_missed"){
  must(missed&&roles.includes("acs_care"),"Esta consulta não está disponível para sua competência.");
  return {state:"complete",engine:"qwen3.5:4b",kind:intent.kind,sections:[],unavailable:current.unavailable,missed:await missed!()};
 }
 if(intent.kind==="acs_search"||intent.kind==="acs_demand_list"){
  must(roles.includes("acs_care")&&(intent.kind==="acs_search"?searches:demands),"Esta consulta não está disponível para sua competência.");
  return {state:"complete",engine:"qwen3.5:4b",kind:intent.kind,sections:[],unavailable:current.unavailable,...(intent.kind==="acs_search"?{searches:await searches!()}:{demands:await demands!()})};
 }
 return {state:"complete",engine:"qwen3.5:4b",kind:intent.kind,sections,unavailable:current.unavailable};
}
export async function miaQueueWorker(q:DB,worker:string,op:string,input:Record<string,unknown>,PublicError:QueueError){
 const must=(v:unknown,m="Trabalhador experimental não autorizado.")=>{if(!v)throw new PublicError(m)};
 must((await q("select 1 from pu_entry.mia_model_worker w join pu_entry.account a on a.subject=w.subject and a.active and not a.provisional and a.pending_reset is null where w.subject=$1 and w.expires_at>now() and not exists(select 1 from pu_entry.placement p where p.subject=w.subject) and not exists(select 1 from pu_journey_candidate.assignments j where j.recipient=w.subject and j.revoked_at is null) for update of w for share of a",[worker])).length);
 if(op==="claim"){
  await q("update pu_entry.mia_model_worker set last_seen_at=now() where subject=$1",[worker]);
  // Expired payloads no longer need to be retained. No job may be leased twice.
  await q("update pu_entry.mia_text_job set state='cancelled',question=null,result=null where state in ('pending','leased') and expires_at<=now()");
  const [job]=await q("select j.id,j.question,j.roles,prev.result previous from pu_entry.mia_text_job j left join pu_entry.mia_text_job prev on prev.id=j.previous_id and prev.subject=j.subject and prev.state='complete' join pu_entry.mia_pilot_actor p on p.subject=j.subject and p.expires_at>now() join pu_entry.account a on a.subject=j.subject and a.active and not a.provisional and a.pending_reset is null where j.state='pending' and j.expires_at>now() order by j.created_at,j.id limit 1 for update of j skip locked");
  if(!job)return {job:null};
  const [lease]=await q("update pu_entry.mia_text_job set state='leased',question=null,worker=$2,lease=gen_random_uuid() where id=$1 returning lease",[job.id,worker]);
  return {job:{id:job.id,lease:lease.lease,request:buildMiaModelRequest(job.question,job.roles,job.previous)}};
 }
 must(op==="complete"||op==="fail");
 must(uuid(input.id)&&uuid(input.lease),"Resposta não identificada.");
 const [job]=await q("select j.roles from pu_entry.mia_text_job j join pu_entry.mia_pilot_actor p on p.subject=j.subject and p.expires_at>now() join pu_entry.account a on a.subject=j.subject and a.active and not a.provisional and a.pending_reset is null where j.id=$1 and j.worker=$2 and j.lease=$3 and j.state='leased' and j.expires_at>now() for update of j",[input.id,worker,input.lease]);
 must(job,"Solicitação não está mais disponível.");
 const result=op==="complete"?validateMiaIntent(input.result,job.roles):null;
 await q("update pu_entry.mia_text_job set state=$2,result=$3::text::jsonb where id=$1",[input.id,op==="complete"?"complete":"failed",result?JSON.stringify(result):null]);
 return {ok:true};
}
