import {visibleAnswers,visibleQuestions,type Question} from "./acsEsusBase";
import {updateOfflineVault,type OfflineData,type OfflineEsusDraft} from "./acsSecureOffline";
import {offlineRef,permittedOfflineRpc} from "./acsOfflineQueue";
export function latestEsusRevision(qs:Question[],kind:string,block:string){return Math.max(0,...qs.filter(q=>q.subject_type===kind&&q.block===block).map(q=>q.revision));}
export function safeEsusPrefill(qs:Question[],answers:Record<string,string|null>){
 const result:Record<string,string|null>={};for(const q of qs){const v=answers[q.key];if(v===null||typeof v==="string"&&(q.kind==="SELECT"?q.options?.includes(v):q.kind==="INTEGER"?/^\d{1,4}$/.test(v):q.kind==="DATE"?/^\d{4}-\d{2}-\d{2}$/.test(v):v.trim().length>0&&v.length<=500))result[q.key]=v;}
 for(const q of qs)if(q.parent_key&&result[q.parent_key]!==q.parent_value)delete result[q.key];return result;
}
export function appendEsusOperation(data:OfflineData,id:string){
 const d=data.esusDrafts?.find(x=>x.id===id);
 if(!d||d.quarantined||!data.lease.tasks.includes("acs.esus.complementar")||!Number.isInteger(d.revision)||d.revision<1||d.reason.trim().length<3||d.reason.length>500)throw Error("Complemente as informações da jornada.");
 const catalogue=(data.catalogs.esusQuestions??[]) as Question[];if(latestEsusRevision(catalogue,d.kind,d.block)!==d.revision)throw Error("O catálogo mudou. Revise a entrevista atual; o rascunho original permanece protegido.");
 const qs=catalogue.filter(q=>q.subject_type===d.kind&&q.block===d.block&&q.revision===d.revision);
 if(!qs.length||visibleQuestions(qs,d.answers).some(q=>!Object.hasOwn(d.answers,q.key)))throw Error("Responda ou marque não informado em cada pergunta.");
 if(data.operations.length>=2000)throw Error("Limite de pendências atingido.");
 let subject:unknown=d.target;
 if(d.commit){const entity=data.localEntities?.find(e=>!e.quarantined&&e.commit===d.commit&&e.kind===d.kind);if(!entity||!data.operations.some(o=>o.id===d.commit))throw Error("Cadastro local não encontrado.");subject=offlineRef(d.commit,d.kind==="PESSOA"?"person_id":"id");}
 else if(!data.catalogs["esus:"+d.kind+":"+d.target])throw Error("O cadastro não foi preparado para esta jornada.");
 const op=crypto.randomUUID(),rpc={name:"health_acs_esus_save",args:{p_operation:op,p_subject_type:d.kind,p_subject:subject,p_block:d.block,p_revision:d.revision,p_expected:d.expected,p_answers:visibleAnswers(qs,d.answers),p_reason:d.reason}};
 if(!permittedOfflineRpc("acs.esus.complementar",rpc))throw Error("Jornada indisponível.");
 data.operations.push({id:op,task:"acs.esus.complementar",rpc,dependsOn:d.commit?[d.commit]:[],createdAt:Date.now(),status:"pending"});
 if(d.replacesOperation){const old=data.operations.find(o=>o.id===d.replacesOperation);if(old?.supersededBy===d.id)old.supersededBy=op;}
 data.esusDrafts=data.esusDrafts?.filter(x=>x.id!==id);
}
export function saveEsusDraft(userId:string,d:OfflineEsusDraft){
 return updateOfflineVault(userId,v=>{if(!v.lease.tasks.includes("acs.esus.complementar"))throw Error("Jornada não autorizada.");v.esusDrafts??=[];const n=v.esusDrafts.findIndex(x=>x.id===d.id);if(n<0)v.esusDrafts.push(structuredClone(d));else v.esusDrafts[n]=structuredClone(d);});
}
export const queueEsusDraft=(userId:string,id:string)=>updateOfflineVault(userId,v=>appendEsusOperation(v,id));
