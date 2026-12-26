import {supabase} from "@/lib/supabase";
import {GovError,govError,missingRpc,verifyIdentity,checkDraft,loadSnapshot,validateDraft,type Assignment,type Draft,type Snapshot,type Named} from "./service";

export type TransferScope={scope_type:string;scope_key:string};
export type TransferScopeOption=TransferScope&{label:string};
export type TransferAssignment=Assignment&{scopes:TransferScope[];task_grants:{id:string;active:boolean;from:string|null;until:string|null}[]};
export type TransferState={user_id:number;name:string|null;email:string;active:boolean;first_access_pending:boolean;today:string;assignments:TransferAssignment[]};
export type TransferDraft={sourceId:string;unit:string;role:string;modules:string[];tasks:string[];scopes:TransferScope[];scopeReviewed:boolean;from:string;until:string;reason:string};
export type AccessRecord={user_id:number;user_name:string;user_email:string;assignment_id:string;role_label:string;org_unit_name:string;module_id:string;module_label:string;task_ids:string[];scopes:TransferScope[];valid_from:string;valid_until:string|null};
export type AuditRecord={id:string;source:string;action:string;created_at:string;actor_name:string|null;actor_email:string|null;target_name:string|null;target_email:string|null;justification:string|null};
export type Page<T>={rows:T[];has_more:boolean};
export const PAGE_SIZE=25;
export const blankTransfer=(today=""):TransferDraft=>({sourceId:"",unit:"",role:"",modules:[],tasks:[],scopes:[],scopeReviewed:false,from:today,until:"",reason:""});
export const byId=(id:string,items:Named[])=>items.find(x=>x.id===id)?.name||items.find(x=>x.id===id)?.label||"Item indisponível no catálogo";
export const scopesKey=(s:TransferScope[])=>JSON.stringify(s.map(x=>[x.scope_type,x.scope_key]).sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])));
const ids=(x:string[])=>JSON.stringify([...new Set(x)].sort());
const roleProtected=(r:string)=>["SYSTEM_ADMIN","GOVERNANCE_ADMIN"].includes(r);
export function sourceEligible(a:TransferAssignment,today:string){return a.active&&a.valid_from<=today&&(!a.valid_until||a.valid_until>=today)&&!roleProtected(a.role_id);}
export function transferReviewKey(state:TransferState,d:TransferDraft){
 return JSON.stringify([state,d.sourceId,d.unit,d.role,ids(d.modules),ids(d.tasks),scopesKey(d.scopes),d.scopeReviewed,d.from,d.until,d.reason.trim()]);
}
function oldDraft(d:TransferDraft,s:TransferState):Draft {return {userId:s.user_id,name:s.name||s.email,email:s.email,mode:"CONVITE",assignmentId:null,role:d.role,unit:d.unit,modules:d.modules,tasks:d.tasks,active:true,from:d.from,until:d.until,justification:d.reason};}
export function validateTransfer(d:TransferDraft,s:TransferState,cat:Snapshot,options:TransferScopeOption[]){
 const source=s.assignments.find(a=>a.id===d.sourceId);
 if(!s.active||s.first_access_pending||!source||!sourceEligible(source,s.today))throw new GovError("invalid","Escolha uma atribuição vigente de uma conta ativa com primeiro acesso concluído.");
 if(d.unit===source.org_unit_id||roleProtected(d.role)||!d.from||d.from<s.today||d.reason.trim().length>400)throw new GovError("invalid","Selecione outra unidade, um papel de trabalho e vigência válida. Papéis administrativos exigem revisão específica.");
 if(!d.scopeReviewed||new Set(d.scopes.map(s=>s.scope_type+"\0"+s.scope_key)).size!==d.scopes.length||d.scopes.some(s=>!options.some(o=>o.scope_type===s.scope_type&&o.scope_key===s.scope_key)))throw new GovError("invalid","Revise explicitamente as áreas de atuação do destino.");
 if(s.assignments.some(a=>a.active&&a.org_unit_id===d.unit&&a.role_id===d.role&&(!a.valid_until||a.valid_until>=d.from)&&(!d.until||a.valid_from<=d.until)))throw new GovError("conflict","Já existe um vínculo sobreposto no destino para esse papel. Revise a atribuição existente.");
 checkDraft(oldDraft(d,s),cat);
}
export function sourceEnd(d:TransferDraft,s:TransferState):string|null{
 if(d.from<=s.today)return null;
 const prev=new Date(d.from+"T12:00:00Z");prev.setUTCDate(prev.getUTCDate()-1);
 const day=prev.toISOString().slice(0,10),old=s.assignments.find(a=>a.id===d.sourceId)?.valid_until;
 return old&&old<day?old:day;
}
function unwrap<T>(r:{data:unknown;error:any}):T{
 if(missingRpc(r.error))throw new GovError("incomplete","A versão do servidor ainda não oferece esta jornada. Peça ao administrador para concluir a atualização; nenhuma gravação será tentada.");
 if(r.error)throw govError(r.error);
 return r.data as T;
}
function expectState(x:unknown):TransferState{
 const s=x as Partial<TransferState>|null;
 if(!s||!Number.isInteger(s.user_id)||typeof s.today!=="string"||typeof s.email!=="string"||!Array.isArray(s.assignments)||s.assignments.some(a=>!Array.isArray(a.scopes)||!Array.isArray(a.task_grants)||!Array.isArray(a.module_ids)||!Array.isArray(a.task_ids)))throw new GovError("incomplete","Não consegui verificar todos os vínculos e áreas de atuação.");
 return s as TransferState;
}
function expectPage<T>(value:unknown):Page<T>{
 const p=value as Partial<Page<T>>|null;if(!p||!Array.isArray(p.rows)||typeof p.has_more!=="boolean"||p.rows.length>PAGE_SIZE)throw new GovError("incomplete","Não consegui confirmar o resultado da consulta.");
 return p as Page<T>;
}
export async function loadTransferState(uid:string,id:number){
 await verifyIdentity(uid,true);
 const r=await supabase.rpc("municipal_governance_mia_transfer_snapshot",{p_user_id:id});
 return expectState(unwrap(r));
}
export async function loadDestinationOptions(uid:string,unit:string,modules:string[]){
 await verifyIdentity(uid,true);
 const v=unwrap<TransferScopeOption[]>(await supabase.rpc("municipal_governance_mia_scope_destination_options",{p_org_unit_id:unit,p_module_ids:modules}));
 if(!Array.isArray(v)||v.length>=1000||v.some(x=>typeof x.label!=="string"||!x.scope_type||!x.scope_key))throw new GovError("incomplete","A lista de áreas de atuação não pôde ser confirmada.");
 return v;
}
export async function prepareTransfer(uid:string,target:TransferState,d:TransferDraft){
 const [actual,cat,opts]=await Promise.all([loadTransferState(uid,target.user_id),loadSnapshot(uid),loadDestinationOptions(uid,d.unit,d.modules)]);
 if(JSON.stringify(actual)!==JSON.stringify(target))throw new GovError("conflict","Os vínculos mudaram. Consulte a pessoa novamente.");
 validateTransfer(d,target,cat,opts);
 await validateDraft(uid,oldDraft(d,target),cat);
 return transferReviewKey(target,d);
}
export async function commitTransfer(uid:string,target:TransferState,d:TransferDraft,review:string){
 if(!review||review!==transferReviewKey(target,d))throw new GovError("invalid","Confira novamente o resumo vigente.");
 await prepareTransfer(uid,target,d);
 const reply=unwrap<{destination_id:string;state:unknown}>(await supabase.rpc("municipal_governance_mia_transfer",{p_user_id:target.user_id,p_source_id:d.sourceId,p_unit_id:d.unit,p_role_id:d.role,p_modules:d.modules,p_tasks:d.tasks,p_valid_from:d.from,p_valid_until:d.until||null,p_scopes:d.scopes,p_justification:d.reason.trim(),p_expected:target}));
 if(!reply||typeof reply.destination_id!=="string")throw new GovError("unknown","Não consegui confirmar o destino. Consulte o estado antes de repetir.");
 return {destinationId:reply.destination_id,state:expectState(reply.state)};
}
export function reconcileTransfer(original:TransferState,d:TransferDraft,actual:TransferState){
 const source=actual.assignments.find(a=>a.id===d.sourceId);
 const end=sourceEnd(d,original);
 const sourceEnded=!!source&&(end===null?!source.active:source.valid_until===end);
 const dest=actual.assignments.filter(a=>!original.assignments.some(o=>o.id===a.id)&&a.active&&a.org_unit_id===d.unit&&a.role_id===d.role&&ids(a.module_ids)===ids(d.modules)&&ids(a.task_ids)===ids(d.tasks)&&scopesKey(a.scopes)===scopesKey(d.scopes)&&a.valid_from===d.from&&(a.valid_until||"")===d.until);
 // Reconciliation proves current state, not who executed a request. Never replay automatically.
 return actual.user_id===original.user_id&&sourceEnded&&dest.length===1?dest[0].id:null;
}
export async function loadAccessCatalog(uid:string){
 await verifyIdentity(uid,true);
 const [u,m]=await Promise.all([supabase.rpc("municipal_governance_list_org_units"),supabase.from("municipal_modules").select("id,label,is_ready").order("id").limit(200)]);
 const units=unwrap<Named[]>(u),modules=unwrap<Named[]>(m);
 if(!Array.isArray(units)||!Array.isArray(modules)||units.length>=1000||modules.length>=200)throw new GovError("incomplete","Catálogo incompleto; não vou apresentar uma lista parcial como se estivesse completa.");
 return {units,modules};
}
export async function loadAccessPage(uid:string,module:string,unit:string,page:number){
 await verifyIdentity(uid,true);
 return expectPage<AccessRecord>(unwrap(await supabase.rpc("municipal_governance_mia_access_page",{p_module_id:module||null,p_org_unit_id:unit||null,p_page:page,p_limit:PAGE_SIZE})));
}
export function localWeek(now=new Date()):{from:string;until:string}{
 const local=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const d=new Date(local+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 const from=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+6);
 return {from,until:d.toISOString().slice(0,10)};
}
export async function loadAuditPage(uid:string,filter:{from:string;until:string;onlyMine:boolean;search:string},page:number){
 await verifyIdentity(uid,true);
 if(!filter.from||!filter.until||filter.from>filter.until||new Date(filter.until+"T12:00:00Z").getTime()-new Date(filter.from+"T12:00:00Z").getTime()>30*86400000)throw new GovError("invalid","Escolha um período de até 31 dias.");
 return expectPage<AuditRecord>(unwrap(await supabase.rpc("municipal_governance_mia_audit_page",{p_from:filter.from,p_until:filter.until,p_only_mine:filter.onlyMine,p_search:filter.search.trim(),p_page:page,p_limit:PAGE_SIZE})));
}
