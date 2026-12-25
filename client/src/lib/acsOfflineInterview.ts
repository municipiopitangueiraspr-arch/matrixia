import {updateOfflineVault,type LocalInterview,type OfflineOperation,type OfflineData} from "./acsSecureOffline";
import {offlineRef,permittedOfflineRpc} from "./acsOfflineQueue";
import type {FieldQuestion} from "./acsFieldDrafts";
export type OfflineQuestion=FieldQuestion&{flow:LocalInterview["flow"];revision:number};
export function interviewQuestions(questions:unknown,d:LocalInterview){
 return (Array.isArray(questions)?questions as OfflineQuestion[]:[]).filter(q=>q.flow===d.flow&&q.revision===d.revision);
}
export function persistInterview(userId:string,draft:LocalInterview){
 return updateOfflineVault(userId,v=>{
 if(!v.lease.tasks.includes(draft.task))throw Error("Jornada não autorizada.");
 v.drafts??=[];const n=v.drafts.findIndex(x=>x.id===draft.id);
 if(n===-1)v.drafts.push(structuredClone(draft));else v.drafts[n]=structuredClone(draft);
 });
}
export function appendInterviewOperations(v:OfflineData,id:string){
 const d=v.drafts?.find(x=>x.id===id);if(!d||d.quarantined||!v.lease.tasks.includes(d.task))throw Error("Entrevista indisponível.");
 const qs=interviewQuestions(v.catalogs.questions,d);
 if(!qs.length||qs.some(q=>q.required&&(d.answers[q.key]===null||!Object.hasOwn(d.answers,q.key))))throw Error("Responda todas as perguntas obrigatórias.");
 if(v.operations.length+qs.length+2>2000)throw Error("Limite de pendências atingido.");
 const add=(name:string,args:Record<string,unknown>,deps:string[])=>{
 const id=crypto.randomUUID(),rpc={name,args:{...args,p_operation:id}};
 if(!permittedOfflineRpc(d.task,rpc))throw Error("Operação não autorizada.");
 const o:OfflineOperation={id,task:d.task,rpc,dependsOn:deps,status:"pending",createdAt:Date.now()};v.operations.push(o);return id;
 };
 const startDeps=Object.entries(d.start.args).filter(([,x])=>x&&typeof x==="object"&&"offlineResult" in x).map(([k,x])=>{
 const r=x as {offlineResult:string;field:string},isHome=k==="p_household"||k==="p_household_version",isFamily=k==="p_family"||k==="p_family_version";
 if((!isHome&&!isFamily)||r.field!==(k.endsWith("_version")?"version":"id")||!v.localEntities?.some(e=>!e.quarantined&&e.commit===r.offlineResult&&e.kind===(isHome?"DOMICILIO":"FAMILIA")))throw Error("Referência local inválida.");
 return r.offlineResult;
 });
 if(startDeps.some(id=>!v.localEntities?.some(e=>e.commit===id)||!v.operations.some(o=>o.id===id)))throw Error("Entidade local indisponível.");
 const started=add(d.start.name,d.start.args,[...new Set(startDeps)]);let previous=started;
 for(const q of qs){const next=add("health_acs_answer_draft",{p_id:offlineRef(started,"id"),p_expected:offlineRef(previous,"version"),p_key:q.key,p_answer:d.answers[q.key]??null},[...new Set([started,previous])]);previous=next;}
 const commit=add(d.flow==="DOMICILIO"?"health_acs_offline_commit_household":"health_acs_offline_commit_family_person",{p_id:offlineRef(started,"id"),p_expected:offlineRef(previous,"version")},[...new Set([started,previous])]);
 // Local IDs are queue references, never official entity UUIDs. The server
 // resolves parent IDs/versions only after an acknowledged creation.
 const a=d.start.args;
 const arg=(x:unknown)=>typeof x==="string"?x:x&&typeof x==="object"&&"offlineResult" in x?(x as {offlineResult:string}).offlineResult:undefined;
 if(d.start.name==="health_acs_start_draft"||(d.start.name==="health_acs_offline_open_family"&&(d.flow==="PESSOA"||a.p_family===null))){
 v.localEntities??=[];v.localEntities.push({commit,kind:d.flow,label:String(d.answers[d.flow==="DOMICILIO"?"unidade":d.flow==="FAMILIA"?"referencia":"nome"]??d.label),lot:arg(a.p_lot),building:arg(a.p_building),household:arg(a.p_household),family:arg(a.p_family)});
 }
 if(d.replacesOperation)for(const previous of v.operations)if(previous.supersededBy===d.id)previous.supersededBy=commit;
 v.drafts=v.drafts?.filter(x=>x.id!==id);
}
export function queueInterview(userId:string,id:string){return updateOfflineVault(userId,v=>appendInterviewOperations(v,id));}
