import {supabase} from "@/lib/supabase";
import {GovError,govError,verifyIdentity,loadEffective,loadSnapshot,findIdentity,validEmail,queryPendingInvites,type GovUser} from "./service";
import {normalizePendingInviteRequests,type GovernanceInvite} from "@/lib/governanceInvites";
export {loadEffective,govError};
export type IdentityReview={token:string;name:string;email:string;active:boolean;pending:boolean;self:boolean;assignments:number};
export type QueueItem={request_id:string;name:string;email:string;mode:"CONVITE"|"TEMPORARIA";created_at:string;expires_at:string|null;action:"AGUARDAR"|"LIBERAR_RESERVA"|"RECUPERAR"|"REEMITIR"|"BLOQUEADO"};
export type CredentialStatus={token:string;state:"SUSPENDED"|"ACTIVE"|"TEMPORARY"|"INVITED"|"FIRST_ACCESS";sent_at?:string;expires_at?:string;last_attempt?:string;last_accepted?:string;can_resend:boolean;can_recover:boolean};
export type RequestReview={id:string;token:string;status:string;name:string;email:string;requested_by:string;requested_at:string;invitation_sent_at?:string;accesses:{module_id:string;module_label?:string;unit_label?:string;role_label?:string}[];tasks:{id:string;label:string;active:boolean;valid:boolean}[]};
export type QueueSelection={kind:"queue";item:QueueItem}|{kind:"account";user:GovUser;status:CredentialStatus};
export const validReason=(reason:string)=>reason.trim().length>=3&&reason.trim().length<=400;
function requireReason(reason:string){if(!validReason(reason))throw new GovError("invalid","Informe um motivo entre 3 e 400 caracteres.");return reason.trim()}
const uncertain=()=>new GovError("unknown","Não consegui confirmar a operação. Consulte novamente antes de repetir.");
function read<T>(r:{error:unknown;data:unknown}):T{if(r.error)throw govError(r.error);if(r.data===null||r.data===undefined)throw uncertain();return r.data as T}
async function edge<T>(body:Record<string,unknown>){
 const r=await supabase.functions.invoke("invite-municipal-user",{body});
 if(r.error){
  const context=typeof r.error==="object"&&r.error!==null&&"context" in r.error?r.error.context:null;
  if(context instanceof Response&&context.status===403)throw new GovError("denied","Seu perfil não permite esta operação.");
  throw uncertain();
 }
 if(r.data?.ok!==true)throw uncertain();
 return r.data as T;
}
export function maskEmail(email:string){
 const [name,domain]=email.split("@");if(!name||!domain)return "destino não informado";
 const pieces=domain.split(".");return name.slice(0,1)+"•••@"+pieces[0].slice(0,1)+"•••"+(pieces.length>1?"."+pieces.slice(1).join("."):"");
}
export async function searchAccounts(uid:string,query:string){
 if(!query.trim()||query.includes("@")&&!validEmail(query))throw new GovError("invalid","Informe um nome ou um e-mail válido.");
 const s=await loadSnapshot(uid);
 const result=findIdentity(s,query);
 return {users:result.candidates,pending:result.pending,complete:s.complete};
}
export async function identityReview(uid:string,userId:number){
 await verifyIdentity(uid,true);
 const status=read<IdentityReview>(await supabase.rpc("municipal_g03_identity_review",{p_user_id:userId}));
 if(typeof status.token!=="string"||typeof status.active!=="boolean")throw uncertain();
 return status;
}
export async function applyActive(uid:string,userId:number,review:IdentityReview,active:boolean,reason:string){
 const justification=requireReason(reason);
 if(review.self&&!active)throw new GovError("denied","Não é permitido suspender a própria conta administrativa.");
 await verifyIdentity(uid,true);
 const r=read<{active:boolean;already:boolean}>(await supabase.rpc("municipal_g03_set_user_active",{p_user_id:userId,p_active:active,p_expected:review.token,p_reason:justification}));
 if(r.active!==active)throw uncertain();
 return r;
}
export async function loadQueue(uid:string):Promise<QueueItem[]>{
 await verifyIdentity(uid,true);
 const r=await edge<{items:QueueItem[]}>({action:"credential_queue"});
 if(!Array.isArray(r.items))throw uncertain();
 return r.items;
}
export async function loadCredentialStatus(uid:string,userId:number){
 await verifyIdentity(uid,true);
 const s=await edge<CredentialStatus>({action:"g03_credential_status",user_id:userId});
 if(typeof s.token!=="string"||typeof s.state!=="string")throw uncertain();
 return s;
}
export async function applyQueue(uid:string,item:QueueItem,reason:string){
 const justification=requireReason(reason);
 if(!["RECUPERAR","LIBERAR_RESERVA","REEMITIR"].includes(item.action))throw new GovError("invalid","A recuperação ainda não está disponível para este cadastro.");
 await verifyIdentity(uid,true);
 const r=await edge<{action?:string;temporary_password?:string;credential_expires_at?:string}>({action:item.action==="REEMITIR"?"reissue_credential":"recover_provision",request_id:item.request_id,expected:item,reason:justification});
 if(item.action==="REEMITIR"&&(typeof r.temporary_password!=="string"||typeof r.credential_expires_at!=="string"))throw uncertain();
 if(item.action!=="REEMITIR"&&!["RESERVA_LIBERADA","REEMISSAO_NECESSARIA","VINCULO_RECUPERADO","CONTA_RECUPERADA"].includes(String(r.action)))throw uncertain();
 return r;
}
export async function applyDelivery(uid:string,userId:number,status:CredentialStatus,reason:string){
 const justification=requireReason(reason);
 if(!status.can_recover&&!status.can_resend)throw new GovError("invalid","O envio não está disponível para esta conta.");
 await verifyIdentity(uid,true);
 const r=await edge<{accepted:boolean;delivery_confirmed:boolean}>({action:status.can_resend?"g03_resend_invite":"g03_recover_access",user_id:userId,expected:status.token,reason:justification});
 if(r.accepted!==true)throw uncertain();
 return r;
}
export async function loadRequests(uid:string):Promise<GovernanceInvite[]>{
 await verifyIdentity(uid,true);
 const r=await queryPendingInvites();if(r.error)throw govError(r.error);
 if(!Array.isArray(r.data))throw uncertain();
 if(r.data.length>=200)throw new GovError("incomplete","A fila pode estar incompleta. Use os filtros da retaguarda.");
 return normalizePendingInviteRequests(r.data);
}
export async function loadRequestReview(uid:string,id:string){
 await verifyIdentity(uid,true);
 const s=read<RequestReview>(await supabase.rpc("municipal_g03_request_review",{p_request_id:id}));
 if(s.id!==id||!s.token||!Array.isArray(s.tasks)||!Array.isArray(s.accesses))throw uncertain();
 return s;
}
export async function applyRequest(uid:string,s:RequestReview,decision:"approve"|"reject"|"tasks",reason:string,taskIds:string[]){
 const justification=requireReason(reason);
 if(s.status!=="PENDING_ADMIN_APPROVAL")throw new GovError("conflict","O pedido já foi decidido. Atualize a consulta.");
 if(decision==="approve"&&s.tasks.some(t=>t.active&&!t.valid))throw new GovError("invalid","Corrija as jornadas indisponíveis antes de aprovar.");
 await verifyIdentity(uid,true);
 if(decision==="tasks"){
  if(taskIds.some(id=>!s.tasks.some(t=>t.id===id&&t.valid)))throw new GovError("invalid","Apenas jornadas válidas desta solicitação podem permanecer.");
  return {decision,status:read<RequestReview>(await supabase.rpc("municipal_g03_update_request_tasks",{p_request_id:s.id,p_expected:s.token,p_task_ids:taskIds,p_reason:justification})).status};
 }
 if(decision==="approve"&&!s.invitation_sent_at){
  const r=await edge<{status:string;invitation_sent?:boolean}>({action:"approve_delegate",request_id:s.id,expected:s.token,reason:justification});
  if(r.status!=="APPROVED")throw uncertain();
  return {decision,status:r.status};
 }
 const r=read<{success:boolean;status:string}>(await supabase.rpc("municipal_g03_decide_request",{p_request_id:s.id,p_expected:s.token,p_decision:decision,p_reason:justification}));
 if(r.success!==true||r.status!==(decision==="approve"?"APPROVED":"REJECTED"))throw uncertain();
 return {decision,status:r.status};
}
