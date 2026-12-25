import {assertNextSearch,fetchOfflineSearchNext} from "./acsOfflineSearch";
import {supabase} from "./supabase";
import {offlineSnapshot,updateOfflineVault,sameScope,sameSnapshotAuthorization,quarantineOfflineData,invalidateOfflineAccess,forgetOfflineOwner,lockOfflineVault,type OfflineLease,type OfflineRuntimeScope,type OfflineOperation,type OfflineRpc} from "./acsSecureOffline";
type RpcReply={data:unknown;error:{code?:string;message?:string}|null};
const taskRules:Record<string,readonly string[]>={
 health_acs_start_draft:["acs.cadastro.domicilio"],
 health_acs_offline_start_update:["acs.cadastro.atualizar_domicilio"],
 health_acs_offline_open_family:["acs.cadastro.familia_pessoa"],
 health_acs_start_household_update:["acs.cadastro.atualizar_domicilio"],
 health_acs_open_family_person:["acs.cadastro.familia_pessoa"],
 health_acs_answer_draft:["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa"],
 health_acs_offline_commit_household:["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio"],
 health_acs_offline_commit_family_person:["acs.cadastro.familia_pessoa"],
 health_acs_save_observation:["acs.territorio.reconhecer"],
 health_acs_record_contact_v2:["acs.visita.registrar"],
 health_acs_commit_household:["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio"],
 health_acs_commit_family_person:["acs.cadastro.familia_pessoa"],
 health_acs_plan_visit:["acs.visita.agendar"],
 health_acs_change_task:["acs.visita.reprogramar"],
 health_acs_record_contact:["acs.visita.registrar"],
 health_acs_followup_event:["acs.acompanhamento.registrar"],
 health_acs_open_need:["acs.busca.registrar"],
 health_acs_search_attempt:["acs.busca.registrar"],
 health_acs_create_demand:["acs.demanda.criar"],
 health_acs_demand_from_need:["acs.demanda.criar"],
 health_acs_record_movement:["acs.cadastro.obito"],
 health_acs_record_family_move:["acs.cadastro.movimentar"],
 health_acs_esus_save:["acs.esus.complementar"],
 health_acs_confirm_inventory:["acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio"]
};
export type OfflineRef={offlineResult:string;field:"id"|"version"|"person_id"};
export const offlineRef=(id:string,field:"id"|"version"|"person_id"):OfflineRef=>({offlineResult:id,field});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function permittedOfflineRpc(task:string,rpc:OfflineRpc){
 return (rpc.name!=="health_acs_record_movement"||rpc.args.p_kind==="OBITO")&&(rpc.name!=="health_acs_record_family_move"||rpc.args.p_kind==="GESTAO"&&rpc.args.p_target===null)&&taskRules[rpc.name]?.includes(task)===true&&typeof rpc.args.p_operation==="string"&&uuid.test(rpc.args.p_operation);
}
export function resolveOfflineArgs(args:Record<string,unknown>,operations:OfflineOperation[],dependencies:string[]){
 return Object.fromEntries(Object.entries(args).map(([k,v])=>{
 if(v&&typeof v==="object"&&!Array.isArray(v)&&"offlineResult" in v){
 const ref=v as OfflineRef;const allowed:Record<string,string>={p_id:"id",p_expected:"version",p_household:"id",p_household_version:"version",p_family:"id",p_family_version:"version"};if(!dependencies.includes(ref.offlineResult)||(k==="p_subject"?!(["id","person_id"].includes(ref.field)):allowed[k]!==ref.field))throw new Error("Dependência inválida.");
 const parent=operations.find(o=>o.id===ref.offlineResult);
 const val=(parent?.result as Record<string,unknown>|undefined)?.[ref.field];
 if(["REVISAO_PENDENTE","PENDENTE"].includes(String((parent?.result as Record<string,unknown>|undefined)?.status)))throw Error("Dependência aguarda decisão institucional.");
 if(parent?.status!=="applied"||!(typeof val==="string"||typeof val==="number"))throw new Error("Dependência pendente.");
 return [k,val];
 }return [k,v];
 }));
}
export class OfflineConnectionFailure extends Error {constructor(){super("Servidor indisponível. Continue somente com a autorização local ainda válida.");this.name="OfflineConnectionFailure";}}
export function knownConnectionFailure(error:unknown):boolean {
 const e=error as {name?:string;status?:number;code?:string;message?:string}|null;
 if(!e||[401,403].includes(e.status??0)||["42501","PGRST301"].includes(e.code??""))return false;
 return e.name==="AuthRetryableFetchError"&&[0,502,503,504].includes(e.status??0)||["PGRST000","PGRST001","PGRST002"].includes(e.code??"")||(e.name==="TypeError"||!e.code&&/^TypeError:/i.test(e.message??""))&&/failed to fetch|networkerror|load failed/i.test(e.message??"");
}
export class OfflineAuthorizationFailure extends Error{constructor(message:string,public differentAccount=false){super(message);this.name="OfflineAuthorizationFailure";}}
async function denyOffline(userId:string,message:string,differentAccount=false):Promise<never>{
 try{await invalidateOfflineAccess(userId);}catch{/* deny marker or selector removal performed by the vault */}
 if(differentAccount)forgetOfflineOwner();
 throw new OfflineAuthorizationFailure(message,differentAccount);
}
async function readServerScope(userId:string,name:"health_acs_offline_lease"|"health_acs_offline_runtime"):Promise<OfflineRuntimeScope>{
 if(!navigator.onLine)throw new OfflineConnectionFailure();
 try{
 const {data:user,error:authError}=await supabase.auth.getUser();
 if(authError){if(knownConnectionFailure(authError))throw new OfflineConnectionFailure();return await denyOffline(userId,"É necessária nova autenticação.");}
 if(user.user?.id!==userId)return await denyOffline(userId,"É necessária nova autenticação.",!!user.user?.id);
 const {data,error}=await supabase.rpc(name);
 if(error){if(knownConnectionFailure(error))throw new OfflineConnectionFailure();return await denyOffline(userId,"Lotação não autorizada.");}
 if(!data||data.userId!==userId||!data.context?.assignment_id||!data.context?.microarea_id||!Array.isArray(data.tasks)||!data.tasks.length)return await denyOffline(userId,"Lotação não autorizada.",!!data?.userId&&data.userId!==userId);
 return data as OfflineRuntimeScope;
 }catch(error){if(error instanceof OfflineConnectionFailure||error instanceof OfflineAuthorizationFailure)throw error;if(knownConnectionFailure(error))throw new OfflineConnectionFailure();return await denyOffline(userId,"Não foi possível validar a autorização institucional.");}
}
export async function readOfflineLease(userId:string):Promise<OfflineLease>{
 const data=await readServerScope(userId,"health_acs_offline_lease") as OfflineLease;
 if(typeof data.scopeRevision!=="string"||! /^[a-f0-9]{64}$/.test(data.scopeRevision))return await denyOffline(userId,"Revise a versão do servidor; a autorização territorial não foi validada.");
 return data;
}
const readOfflineRuntimeScope=(userId:string)=>readServerScope(userId,"health_acs_offline_runtime");
export async function enqueueOffline(userId:string,task:string,name:string,args:Record<string,unknown>,dependencies:string[]=[],finishActivityDraft=false){
 const id=crypto.randomUUID();const rpc={name,args:{...structuredClone(args),p_operation:id}};
 if(!permittedOfflineRpc(task,rpc))throw new Error("Esta operação não pode ser registrada sem internet.");
 const next=await updateOfflineVault(userId,d=>{
 if(!d.lease.tasks.includes(task))throw new Error("Jornada não autorizada.");
 if(d.operations.length>=2000)throw new Error("Limite de pendências atingido. Sincronize antes de continuar.");
 if(new Set(dependencies).size!==dependencies.length||!dependencies.every(x=>d.operations.some(o=>o.id===x)))throw new Error("Dependências indisponíveis.");
 if(name==="health_acs_search_attempt"){assertNextSearch(d,rpc.args);d.catalogs.searchNextConsumed=true;}
 d.operations.push({id,task,rpc,dependsOn:[...dependencies],createdAt:Date.now(),status:"pending"});if(finishActivityDraft)delete d.activityDraft;
 });
 return next.operations.find(o=>o.id===id)!;
}
export function classifyOfflineError(error:{code?:string;message?:string}):"pending"|"conflict"|"rejected"|"blocked"{
 if(!error.code||["PGRST000","PGRST001","PGRST002","PGRST202","42883"].includes(error.code)||error.code.startsWith("08"))return "pending";
 if(error.code==="42501"||error.code==="PGRST301")return "blocked";
 if(["40001","23505","55P03"].includes(error.code))return "conflict";
 return "rejected";
}
const running=new Set<string>();
const syncListeners=new Set<()=>void>();
export const isOfflineSyncing=(userId:string)=>running.has(userId);
export function subscribeOfflineSync(fn:()=>void){syncListeners.add(fn);return()=>{syncListeners.delete(fn)}}
const emitSync=()=>syncListeners.forEach(f=>f());
export async function synchronizeOffline(userId:string,rpc:(name:string,args:Record<string,unknown>)=>Promise<RpcReply>=async(n,a)=>await supabase.rpc(n,a)){
 if(running.has(userId))return;running.add(userId);emitSync();
 let replayAttempted=false,finalVerified=false;
 try{
 const starting=offlineSnapshot(userId);if(!starting||!navigator.onLine)return;
 const initial=await readOfflineLease(userId);let fresh:OfflineRuntimeScope=initial;
 if(!sameScope(starting.lease,fresh))return await denyOffline(userId,"Lotação alterada. As pendências permanecem cifradas para revisão.");
 const rejectRevoked=async(old:OfflineLease,next:OfflineRuntimeScope)=>{
 if(old.tasks.some(t=>!next.tasks.includes(t))||old.context.map_version_id!==next.context.map_version_id){
 await invalidateOfflineAccess(userId,v=>{for(const o of v.operations)if(o.status==="pending"){
 if(!next.tasks.includes(o.task)){o.status="blocked";o.reason="Jornada revogada.";}
 else if(o.rpc.args.p_map&&o.rpc.args.p_map!==next.context.map_version_id){o.status="conflict";o.reason="Mapa atualizado.";}
 }});
 throw new OfflineAuthorizationFailure("Autorização ou mapa alterados. Renove o acesso; as pendências continuam cifradas.");
 }
 };
 await rejectRevoked(starting.lease,fresh);
 if(!sameSnapshotAuthorization(starting.lease,initial)){
 return await denyOffline(userId,"Vínculos territoriais alterados sem mudança de mapa. Renove a autorização; pendências preservadas.");
 }
 for(const entry of starting.operations){
 if(entry.status!=="pending")continue;
 const current=offlineSnapshot(userId);if(!current||!navigator.onLine)break;
 fresh=await readOfflineRuntimeScope(userId);
 if(!sameScope(current.lease,fresh))return await denyOffline(userId,"Lotação alterada.");
 await rejectRevoked(current.lease,fresh);
 const status=async(s:OfflineOperation["status"],reason?:string,result?:unknown)=>await updateOfflineVault(userId,v=>{
 const o=v.operations.find(x=>x.id===entry.id);if(o?.status==="pending"){o.status=s;o.reason=reason;o.result=result;if(s==="applied"){const at=Date.parse(String((result as {synced_at?:string}|null)?.synced_at??""));if(Number.isFinite(at)){o.syncedAt=at;v.lastSync=Math.max(v.lastSync??0,at);}}}
 });
 if(!fresh.tasks.includes(entry.task)||!permittedOfflineRpc(entry.task,entry.rpc)){await status("blocked","Jornada revogada ou indisponível.");continue;}
 if(entry.rpc.args.p_map&&entry.rpc.args.p_map!==fresh.context.map_version_id){await status("conflict","Mapa operacional atualizado; revise o vínculo.");continue;}
 if(entry.dependsOn.some(i=>{const o=current.operations.find(o=>o.id===i);return ["blocked","rejected","conflict"].includes(o?.status??"")||["REVISAO_PENDENTE","PENDENTE"].includes(String((o?.result as Record<string,unknown>|undefined)?.status));})){await status("blocked","Uma atividade anterior precisa de revisão.");continue;}
 let args:Record<string,unknown>;
 try{args=resolveOfflineArgs(entry.rpc.args,current.operations,entry.dependsOn);if(entry.dependsOn.some(i=>current.operations.find(o=>o.id===i)?.status!=="applied"))continue;}catch{continue;}
 let result:RpcReply;replayAttempted=true;try{result=await rpc("health_acs_offline_replay",{p_task:entry.task,p_rpc:entry.rpc.name,p_args:args});}catch(e){if(knownConnectionFailure(e))throw new OfflineConnectionFailure();break;}
 if(result.error){const s=classifyOfflineError(result.error);if(s==="pending"){if(knownConnectionFailure(result.error))throw new OfflineConnectionFailure();if(["PGRST202","42883"].includes(result.error.code??""))throw Error("O contrato de sincronização não está disponível no servidor. As pendências continuam guardadas.");break;}await status(s,s==="conflict"?"O registro mudou no servidor. Revise antes de tentar novamente.":s==="blocked"?"A autorização ou lotação não é mais válida.":"O servidor não aceitou os dados. Revise com a gestão.");continue;}
 if(!result.data||typeof result.data!=="object"||!Number.isFinite(Date.parse(String((result.data as {synced_at?:string}).synced_at??"")))){throw Error("O servidor ainda não confirmou a sincronização; as pendências foram preservadas.");}
 if(["health_acs_start_draft","health_acs_offline_start_update","health_acs_offline_open_family"].includes(entry.rpc.name)&&(result.data as {revision?:number}|null)?.revision!==2){await status("conflict","A versão do questionário mudou. Revise com a gestão.");continue;}
 await status("applied",["REVISAO_PENDENTE","PENDENTE"].includes((result.data as {status?:string}|null)?.status??"")?"Recebido; aguarda revisão institucional.":undefined,result.data);
 }
 // Recheck the population fingerprint once after replay, rather than after
 // each individual ACK (new household/family/person legitimately changes it).
 const after=offlineSnapshot(userId);
 if(after&&navigator.onLine){
 const latest=await readOfflineLease(userId);
 if(!sameScope(after.lease,latest))return await denyOffline(userId,"Lotação alterada.");
 await rejectRevoked(after.lease,latest);
 if(!sameSnapshotAuthorization(after.lease,latest)){
 await updateOfflineVault(userId,v=>{quarantineOfflineData(v);v.lease=latest;});
 // New authorized preparation is staged and compared start/end; even if it
 // fails, the previous nominal view stays cleared, ACKs and drafts preserved.
 finalVerified=true;
 try{const {refreshOfflinePreparation}=await import("./acsOfflinePrepare");await refreshOfflinePreparation(userId);}
 catch(e){throw Error("Os vínculos de campo mudaram. Dados anteriores protegidos; atualize a preparação quando conectado.");}
 }else {finalVerified=true;if(latest.tasks.includes("acs.busca.registrar")&&!after.operations.some(o=>o.rpc.name==="health_acs_search_attempt"&&o.status==="pending")){const next=await fetchOfflineSearchNext();const verified=await readOfflineLease(userId);if(!sameSnapshotAuthorization(latest,verified)){await invalidateOfflineAccess(userId);throw Error("Autorização alterada durante a atualização da fila.");}await updateOfflineVault(userId,v=>{v.catalogs.searchNext=next;v.catalogs.searchNextConsumed=false;});}}
 }
 }finally{
 try{if(replayAttempted&&!finalVerified&&offlineSnapshot(userId))await updateOfflineVault(userId,quarantineOfflineData);}catch{lockOfflineVault();}
 running.delete(userId);emitSync();
 }

}
