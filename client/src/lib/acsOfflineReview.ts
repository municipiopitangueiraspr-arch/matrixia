import {latestEsusRevision,safeEsusPrefill} from "./acsOfflineEsus";
import {fetchOfflineSearchNext} from "./acsOfflineSearch";
import {readComplement,type SubjectType,type Answers,type Question,type Block} from "./acsEsusBase";
import {supabase} from "./supabase";
import {contactAgenda,type ContactTask} from "./acsFieldContacts";
import {searchList,type SearchTask} from "./healthSearch";
import {listFollowups,type Followup} from "./acsFieldFollowups";
import {listFieldHouseholds,listFieldFamilies,type FieldHousehold,type FieldFamily} from "./acsFieldDrafts";
import {offlineSnapshot,sameScope,sameSnapshotAuthorization,invalidateOfflineAccess,lockOfflineVault,updateOfflineVault,type OfflineData,type OfflineOperation,type LocalInterview,type OfflineEsusDraft} from "./acsSecureOffline";
import {readOfflineLease,permittedOfflineRpc,resolveOfflineArgs} from "./acsOfflineQueue";
export type ReviewPlan={operationId:string;title:string;before:string;current:string;fingerprint:string;args?:Record<string,unknown>;draft?:LocalInterview;esusDraft?:OfflineEsusDraft;esusRead?:{key:string;data:{questions:Question[];blocks:Block[]}}};
async function lookup<T>(fn:(offset:number)=>Promise<T[]>,match:(row:T)=>boolean){
 for(let offset=0;offset<10000;){const page=await fn(offset),item=page.find(match);if(item)return item;if(!page.length)return undefined;offset+=page.length}throw Error("Não foi possível conferir o registro completo.");
}
function reviewable(data:OfflineData,id:string){const o=data.operations.find(x=>x.id===id);if(!o||!["conflict","rejected"].includes(o.status)||o.supersededBy||!data.lease.tasks.includes(o.task))throw Error("A atividade não está disponível para nova revisão.");return o}
const shown=(x:unknown)=>typeof x==="string"||typeof x==="number"?String(x):"Não informado";
function startOf(data:OfflineData,o:OfflineOperation){if(["health_acs_start_draft","health_acs_offline_start_update","health_acs_offline_open_family"].includes(o.rpc.name))return o;const ref=o.rpc.args.p_id as {offlineResult?:string}|undefined;return ref?.offlineResult?data.operations.find(x=>x.id===ref.offlineResult):undefined}
export async function inspectOfflineReview(userId:string,id:string):Promise<ReviewPlan>{
 const data=offlineSnapshot(userId);if(!data)throw Error("Desbloqueie o cofre.");
 const o=reviewable(data,id),fresh=await readOfflineLease(userId);
 if(!sameSnapshotAuthorization(data.lease,fresh)||!fresh.tasks.includes(o.task)){await invalidateOfflineAccess(userId);throw Error("Autorização ou mapa alterado. Renove a preparação; nenhuma pendência foi liberada.")}
 if(!offlineSnapshot(userId))throw Error("Cofre bloqueado.");
 const a=o.rpc.args;
 const revised=(title:string,before:string,current:string,args?:Record<string,unknown>,draft?:LocalInterview):ReviewPlan=>({operationId:id,title,before,current,args,draft,fingerprint:JSON.stringify({id,title,before,current,args,draft:draft?{...draft,id:undefined}:undefined})});
 if(o.rpc.name==="health_acs_change_task"||(["health_acs_record_contact","health_acs_record_contact_v2"].includes(o.rpc.name)&&typeof a.p_task==="string")){
 const taskId=o.rpc.name==="health_acs_change_task"?a.p_id:a.p_task;
 // Agenda RPC itself requires the appropriate view/record/reprogram task.
 const row=await lookup<ContactTask>(i=>contactAgenda(i),x=>x.id===taskId);if(!row||row.status!=="ABERTA")throw Error("A agenda atual não possui essa atividade aberta. Não repita sem conferência da gestão.");
 const key=o.rpc.name==="health_acs_change_task"?"p_expected":"p_task_version";
 return revised(row.label,"Versão "+shown(a[key])+" · data informada "+shown(a.p_date),"Versão "+row.version+" · agendada "+row.due_date+" · "+row.reason,{...a,[key]:row.version});
 }
 if(o.rpc.name==="health_acs_search_attempt"){
 const row=await fetchOfflineSearchNext();if(!row||row.task_id!==a.p_task||row.task_status!=="ABERTA")throw Error("A busca não está mais aberta. A origem precisa ser conferida.");
 return revised(row.person_name+" · "+row.label,"Versão "+shown(a.p_expected)+" · resultado "+shown(a.p_action),"Versão "+row.version+" · necessidade "+row.need_status+" · prazo "+row.due_date,{...a,p_expected:row.version});
 }
 if(o.rpc.name==="health_acs_followup_event"&&typeof a.p_followup==="string"){
 const row=await lookup<Followup>(i=>listFollowups(String(a.p_person),i),x=>x.id===a.p_followup);if(!row||row.status!=="ABERTO")throw Error("O acompanhamento não está mais aberto. Confira com a gestão.");
 return revised(row.name+" · acompanhamento","Versão "+shown(a.p_expected)+" · relato "+shown(a.p_report??a.p_close_reason),"Versão "+row.version+" · situação "+row.status+" · próximo retorno "+shown(row.next_due),{...a,p_expected:row.version});
 }
 if(o.rpc.name==="health_acs_save_observation"){
 if(a.p_map!==fresh.context.map_version_id)throw Error("Mapa alterado. Abra o reconhecimento atual antes de registrar outra observação.");
 const {data:rows,error}=await supabase.rpc("health_acs_observations",{p_lot:a.p_lot,p_map:a.p_map});
 if(error||!Array.isArray(rows))throw Error("Observação atual indisponível.");
 const row=rows[0] as {revision:number;observed_use:string;discrepancy:string;note:string}|undefined;
 return revised("Reconhecimento do lote","Revisão "+shown(a.p_revision)+" · "+shown(a.p_use)+" · "+shown(a.p_note),row?"Revisão "+row.revision+" · "+row.observed_use+" · "+row.note:"Nenhuma observação anterior",{...a,p_revision:row?.revision??0});
 }
 if(o.rpc.name==="health_acs_esus_save"){
 const args=resolveOfflineArgs(a,data.operations,o.dependsOn),kind=args.p_subject_type as SubjectType;
 if(!["DOMICILIO","FAMILIA","PESSOA"].includes(kind)||typeof args.p_subject!=="string")throw Error("Cadastro atual indisponível.");
 const results=await readComplement(kind,args.p_subject),block=results.blocks.find(x=>x.block===args.p_block);
 const revision=latestEsusRevision(results.questions,kind,String(args.p_block));if(!revision)throw Error("Catálogo de complemento mudou.");
 const previousAnswers=(args.p_answers??{}) as Answers,answers=safeEsusPrefill(results.questions.filter(q=>q.block===args.p_block&&q.revision===revision),block?.answers??{});
 const changed=[...new Set([...Object.keys(previousAnswers),...Object.keys(answers)])].filter(k=>previousAnswers[k]!==answers[k]).length;
 const commit=typeof a.p_subject==="object"&&a.p_subject&&"offlineResult" in a.p_subject?String(a.p_subject.offlineResult):undefined;
 const esusDraft:OfflineEsusDraft={id:"",kind,target:commit??args.p_subject,commit,label:"Complemento · nova conferência",block:String(args.p_block),revision,expected:block?.version??null,answers,reason:"",step:0,previousAnswers,replacesOperation:id};
 const before="Versão "+shown(args.p_expected)+" · "+Object.keys(previousAnswers).length+" respostas",current="Versão "+shown(block?.version)+" · "+changed+" respostas diferentes";
 const esusRead={key:"esus:"+kind+":"+args.p_subject,data:results};
 return {operationId:id,title:"Complemento cadastral local",before,current,esusDraft,esusRead,fingerprint:JSON.stringify({id,before,current,esusDraft,esusRead})};
 }
 const start=startOf(data,o);
 if(start&&["health_acs_offline_start_update","health_acs_offline_open_family"].includes(start.rpc.name)){
 const sa=start.rpc.args;if(sa.p_map!==fresh.context.map_version_id||typeof sa.p_household!=="string")throw Error("O vínculo local depende de outra atividade ou mapa. Resolva a dependência antes de abrir uma nova entrevista.");
 // Resolve building only in the encrypted, authorized map; query current
 // household and family contracts afresh on the server, not local labels.
 let home:FieldHousehold|undefined;
 for(const l of data.map?.lots??[]){const b=l.edificacoes.find(b=>((data.catalogs["households:"+b.id]??[]) as FieldHousehold[]).some(x=>x.id===sa.p_household));if(b){home=(await listFieldHouseholds(l.id,b.id,String(sa.p_map))).find(x=>x.id===sa.p_household);break}}
 if(!home)throw Error("Domicílio atual indisponível. Não reabra sem conferir a microárea.");
 const flow=start.rpc.name==="health_acs_offline_start_update"?"DOMICILIO":String(sa.p_flow) as LocalInterview["flow"];
 let family:FieldFamily|undefined;
 if(typeof sa.p_family==="string"){family=(await listFieldFamilies(home.id)).find(x=>x.id===sa.p_family);if(!family)throw Error("Família atual indisponível.")}
 const previousAnswers:Record<string,string|number|null>={};
 for(const p of data.operations){const ref=p.rpc.args.p_id as {offlineResult?:string}|undefined;if(p.rpc.name==="health_acs_answer_draft"&&ref?.offlineResult===start.id&&typeof p.rpc.args.p_key==="string")previousAnswers[p.rpc.args.p_key]=p.rpc.args.p_answer as string|number|null}
 const args=start.rpc.name==="health_acs_offline_start_update"?{...sa,p_snapshot_version:home.version}:{...sa,p_household_version:home.version,p_family_version:family?.version??null};
 const label=family?.reference??home.unit_reference;
 return revised(label,"Versão domicílio "+shown(sa.p_snapshot_version??sa.p_household_version)+" · família "+shown(sa.p_family_version),"Versão domicílio "+home.version+" · família "+shown(family?.version),undefined,{id:"",task:start.task,flow,revision:2,label:label+" · nova conferência",start:{name:start.rpc.name,args},answers:{},previousAnswers,replacesOperation:id});
 }
 throw Error("O servidor não oferece uma revisão segura automática para esta atividade. Confira a jornada correspondente online. O registro anterior continuará protegido.");
}
export async function confirmOfflineReview(userId:string,plan:ReviewPlan){
 const current=await inspectOfflineReview(userId,plan.operationId);
 if(current.fingerprint!==plan.fingerprint)throw Error("O registro mudou enquanto você revisava. Consulte novamente.");
 return updateOfflineVault(userId,v=>{
 const old=reviewable(v,plan.operationId),id=crypto.randomUUID();old.reviewedAt=Date.now();old.supersededBy=id;
 if(current.draft){const start=startOf(v,old);if(start)for(const related of v.operations){
 const ref=related.rpc.args.p_id as {offlineResult?:string}|undefined;
 if((related.id===start.id||ref?.offlineResult===start.id)&&related.status!=="applied"){
 related.supersededBy=id;related.reviewedAt=Date.now();if(related.status==="pending"){related.status="blocked";related.reason="Entrevista anterior preservada para nova conferência.";}
 }
 }v.drafts??=[];v.drafts.push({...current.draft,id});return}
 if(current.esusDraft){v.esusDrafts??=[];v.esusDrafts.push({...current.esusDraft,id});if(current.esusRead){v.catalogs[current.esusRead.key]=current.esusRead.data;const all=[...((v.catalogs.esusQuestions??[]) as Question[]),...current.esusRead.data.questions];v.catalogs.esusQuestions=[...new Map(all.map(q=>[q.subject_type+":"+q.block+":"+q.revision+":"+q.key,q])).values()]}return}
 if(!current.args||old.dependsOn.length)throw Error("Resolva as dependências antes de continuar.");
 if(v.operations.length>=2000)throw Error("Limite de pendências atingido.");
 const rpc={name:old.rpc.name,args:{...current.args,p_operation:id}};
 if(!permittedOfflineRpc(old.task,rpc))throw Error("Jornada não autorizada.");
 if(rpc.name==="health_acs_search_attempt")v.catalogs.searchNextConsumed=true;
 v.operations.push({id,task:old.task,rpc,dependsOn:[],createdAt:Date.now(),status:"pending"});
 });
}
