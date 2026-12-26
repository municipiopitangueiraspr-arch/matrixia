import {supabase} from "@/lib/supabase";
import {normalizePendingInviteRequests,type GovernanceInvite} from "@/lib/governanceInvites";
import {normalizeGovernanceTaskCatalog,type GovernanceTask} from "@/lib/governanceTasks";

export type Assignment={id:string;role_id:string;org_unit_id:string;role_label?:string;org_unit_name?:string;module_ids:string[];task_ids:string[];active:boolean;valid_from:string;valid_until:string|null};
export type GovUser={user_id:number;uuid?:string;name:string|null;email:string;ativo:boolean;primeiro_acesso:boolean;assignments:Assignment[]};
export type Named={id:string;label?:string;name?:string;is_active?:boolean;is_ready?:boolean};
export type Effective={user_id:number;user_name?:string;user_email?:string;assignment_id:string;role_id:string;role_label:string;org_unit_name:string;module_id:string;module_label:string;task_ids:string[];scopes:unknown[]};
export type Snapshot={users:GovUser[];invites:GovernanceInvite[];roles:Named[];units:Named[];modules:Named[];tasks:GovernanceTask[];complete:boolean;accountOnlySupported?:boolean};
export type Draft={userId:number|null;name:string;email:string;mode:"CONVITE"|"TEMPORARIA";assignmentId:string|null;role:string;unit:string;modules:string[];tasks:string[];active:boolean;from:string;until:string;justification:string;accountOnly?:boolean};
export type ScopeContext={module_id:string;module_ready?:boolean;catalog:{id:string;label:string;active:boolean}[];assignments:{id:string;user_id:number;name:string;email:string;unit:string;role:string;pending_first_access:boolean;task_ids:string[]}[]};
export class GovError extends Error {constructor(public code:"denied"|"incomplete"|"conflict"|"invalid"|"unknown"|"offline",message:string){super(message);}}
export function govError(error:unknown):GovError {
 if(error instanceof GovError)return error;
 const code=typeof error==="object"&&error!==null&&"code" in error?String(error.code):"";
 return code==="42501"?new GovError("denied","Seu acesso administrativo não permite esta operação."):
 ["23505","40001","CONFLITO"].includes(code)?new GovError("conflict","Os dados mudaram ou já existem. Consulte novamente antes de repetir."):
 ["23514","22023"].includes(code)?new GovError("invalid","Confira os campos e as regras do vínculo."):
 new GovError("unknown","Não foi possível confirmar a operação. Consulte o estado antes de repetir.");
}
function read<T>(r:{data:unknown;error:unknown}):T {if(r.error)throw govError(r.error);return r.data as T;}
function array<T>(x:unknown):T[]{if(!Array.isArray(x))throw new GovError("incomplete","A consulta não retornou uma lista completa.");return x as T[];}
export function missingRpc(error:{code?:string;message?:string}|null){return !!error&&(error.code==="PGRST202"||error.code==="42883"||/could not find the function|function .* does not exist/i.test(error.message||""));}
export async function queryPendingInvites(){const r=await supabase.rpc("municipal_governance_list_pending_invite_requests_v2");return missingRpc(r.error)?supabase.rpc("municipal_governance_list_pending_invite_requests"):r;}
export async function queryTaskCatalog(moduleId:string){const r=await supabase.rpc("municipal_governance_list_task_catalog_v2",{p_module_id:moduleId});return missingRpc(r.error)?supabase.rpc("municipal_governance_list_task_catalog",{p_module_id:moduleId}):r;}
export function normalizedEmail(value:string){return value.trim().toLowerCase();}
export function validEmail(value:string){return value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail(value));}
export function dateToday(){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}
const sorted=(a:string[])=>[...new Set(a)].sort();
export function canonicalAssignment(a:Assignment){return {id:a.id,role_id:a.role_id,org_unit_id:a.org_unit_id,module_ids:sorted(a.module_ids||[]),task_ids:sorted(a.task_ids||[]),active:a.active===true,valid_from:a.valid_from,valid_until:a.valid_until||null};}
export function fingerprintAssignments(a:Assignment[]){return JSON.stringify(a.map(canonicalAssignment).sort((x,y)=>x.id.localeCompare(y.id)));}
export function assignmentMatches(a:Assignment,d:Draft){return a.role_id===d.role&&a.org_unit_id===d.unit&&a.active===d.active&&a.valid_from===d.from&&(a.valid_until||"")===d.until&&JSON.stringify(sorted(a.module_ids||[]))===JSON.stringify(sorted(d.modules))&&JSON.stringify(sorted(a.task_ids||[]))===JSON.stringify(sorted(d.tasks));}
export function reviewKey(d:Draft,base:string){return JSON.stringify([d.userId,normalizedEmail(d.email),d.name,d.mode,d.assignmentId,d.role,d.unit,sorted(d.modules),sorted(d.tasks),d.active,d.from,d.until,d.justification.trim(),base,d.accountOnly===true]);}
export function findIdentity(snapshot:Snapshot,query:string,name=""){
 const q=normalizedEmail(query), n=name.trim().toLowerCase();
 const emailSearch=q.includes("@");const candidates=snapshot.users.filter(u=>emailSearch?normalizedEmail(u.email)===q:(u.name||"").toLowerCase().includes(q));
 const pending=snapshot.invites.filter(i=>emailSearch?normalizedEmail(i.invitee_email)===q:i.invitee_name.toLowerCase().includes(q));
 if(emailSearch&&n&&(candidates.length||pending.length)&&candidates.every(u=>!(u.name||"").toLowerCase().includes(n))&&pending.every(u=>!u.invitee_name.toLowerCase().includes(n)))return {kind:"conflict" as const,candidates:[],pending:[]};
 if(candidates.length||pending.length)return {kind:"found" as const,candidates,pending};
 return {kind:snapshot.complete?"absent" as const:"incomplete" as const,candidates:[],pending:[]};
}
export async function verifyIdentity(uid:string,admin:boolean){
 if(typeof navigator!=="undefined"&&!navigator.onLine)throw new GovError("offline","Sem conexão. Não há gravações em fila.");
 const auth=await supabase.auth.getUser();
 if(auth.error||auth.data.user?.id!==uid)throw new GovError("denied","Sessão encerrada ou alterada. Entre novamente.");
 const c=read<Record<string,unknown>>(await supabase.rpc("municipal_governance_get_my_context"));
 const actor=c?.user as {auth_user_id?:string;first_access_pending?:boolean}|undefined;
 if(c?.status!=="ready"||actor?.auth_user_id!==uid||actor.first_access_pending!==false)throw new GovError("denied","Conclua seu primeiro acesso e confirme sua sessão.");
 if(admin&&(c.is_administrator!==true||read<boolean>(await supabase.rpc("municipal_governance_is_admin"))!==true))throw new GovError("denied","Seu perfil não permite consultar o diretório ou criar contas.");
 return c;
}
export async function loadSnapshot(uid:string):Promise<Snapshot>{
 await verifyIdentity(uid,true);
 const [users,invites,roles,units,modules,accountOnly]=await Promise.all([
  supabase.rpc("municipal_governance_list_users_v2"),queryPendingInvites(),supabase.rpc("municipal_governance_list_roles"),supabase.rpc("municipal_governance_list_org_units"),
  supabase.from("municipal_modules").select("id,label,is_ready").order("id").limit(200),
  supabase.rpc("municipal_governance_account_only_supported")
 ]);
 const us=array<GovUser>(read(users)),invs=array<unknown>(read(invites)),rs=array<Named>(read(roles)),un=array<Named>(read(units)),ms=array<Named>(read(modules));
 const results=await Promise.all(ms.filter(x=>x.is_ready===true).map(m=>queryTaskCatalog(m.id)));
 const rawTasks=results.map(x=>array<unknown>(read(x)));
 if(ms.length>=200||rawTasks.some(x=>x.length>=500))throw new GovError("incomplete","O catálogo pode estar incompleto. Não é seguro gravar.");
 return {users:us,invites:normalizePendingInviteRequests(invs),roles:rs,units:un,modules:ms,tasks:normalizeGovernanceTaskCatalog(rawTasks.flat()),complete:us.length<500&&invs.length<500,accountOnlySupported:!accountOnly.error&&accountOnly.data===true};
}
export function checkDraft(d:Draft,s:Snapshot){
 if(!s.complete)throw new GovError("incomplete","Diretório incompleto: atualize antes de alterar permissões.");
 if(d.accountOnly){
  if(s.accountOnlySupported!==true)throw new GovError("invalid","A criação somente da conta não está disponível nesta versão do serviço. Nenhuma atribuição será criada.");
  if(d.userId!==null||d.assignmentId!==null||!d.name.trim()||d.name.trim().length<2||d.name.trim().length>160||!validEmail(d.email)||d.role||d.unit||d.modules.length||d.tasks.length||d.justification.trim().length<3||d.justification.trim().length>400)throw new GovError("invalid","Confira nome, e-mail e justificativa. A conta isolada não pode ter unidade, papel, módulos ou jornadas.");
  return;
 }
 if(!d.role||!d.unit||!d.modules.length||!d.from||d.until&&d.until<d.from||d.justification.trim().length<3)throw new GovError("invalid","Informe papel, unidade, módulos, vigência válida e justificativa.");
 if(!s.roles.some(x=>x.id===d.role&&x.is_active===true)||!s.units.some(x=>x.id===d.unit&&x.is_active===true)||d.modules.some(m=>!s.modules.some(x=>x.id===m&&x.is_ready===true))||d.tasks.some(t=>!s.tasks.some(x=>x.id===t&&x.status==="ATIVA"&&d.modules.includes(x.module_id))))throw new GovError("invalid","Papel, unidade ou jornada não está disponível no catálogo atual.");
}
export async function validateDraft(uid:string,d:Draft,s:Snapshot){await verifyIdentity(uid,true);checkDraft(d,s);if(d.accountOnly)return;read(await supabase.rpc("municipal_governance_validate_assignment",{p_role_id:d.role,p_module_ids:d.modules}));}
export async function loadEffective(uid:string,userId:number){await verifyIdentity(uid,true);const r=await supabase.rpc("municipal_governance_list_effective_access").eq("user_id",userId).limit(500);const a=array<Effective>(read(r));if(a.length>=500)throw new GovError("incomplete","A conferência de acessos está incompleta.");return a;}
export async function loadModuleAccess(uid:string,moduleId:string){await verifyIdentity(uid,true);const r=await supabase.rpc("municipal_governance_list_effective_access").eq("module_id",moduleId).limit(500);const a=array<Effective>(read(r));if(a.length>=500)throw new GovError("incomplete","Consulta de acessos incompleta.");return a;}
export async function loadAudit(uid:string,email:string){await verifyIdentity(uid,true);return array<Record<string,unknown>>(read(await supabase.rpc("municipal_governance_list_audit",{p_search:email||null})));}
export async function saveAssignment(uid:string,d:Draft,baseline:string):Promise<{id:string;already:boolean}>{
 const s=await loadSnapshot(uid);await validateDraft(uid,d,s);
 const u=s.users.find(x=>x.user_id===d.userId&&normalizedEmail(x.email)===normalizedEmail(d.email));
 if(!u||u.ativo!==true||u.primeiro_acesso===true)throw new GovError("invalid","A conta precisa estar ativa e concluir o primeiro acesso.");
 const existing=u.assignments.find(a=>assignmentMatches(a,d)&&(!d.assignmentId||a.id===d.assignmentId));
 if(existing)return {id:existing.id,already:true};
 if(fingerprintAssignments(u.assignments)!==baseline)throw new GovError("conflict","A atribuição mudou depois da revisão. Confira novamente.");
 // New guarded server entrypoint; never fall back to an unguarded write.
 const r=await supabase.rpc("municipal_governance_mia_save_assignment",{
  p_assignment_id:d.assignmentId,p_user_id:u.user_id,p_org_unit_id:d.unit,p_role_id:d.role,p_module_ids:d.modules,p_active:d.active,p_valid_from:d.from,p_valid_until:d.until||null,p_justification:d.justification.trim(),p_task_ids:d.tasks,p_expected_assignments:JSON.parse(baseline)
 });
 const id=read<unknown>(r);if(typeof id!=="string"||!id)throw new GovError("unknown","O servidor não confirmou o identificador. Consulte antes de repetir.");return {id,already:false};
}
export function checkJointCreationConsent(d:Draft,authorization:{reviewKey:string;consentKey:string;base:string}){
 if(d.userId!==null||!authorization.reviewKey||authorization.base!=="[]"||authorization.reviewKey!==reviewKey(d,authorization.base)||authorization.consentKey!==authorization.reviewKey)throw new GovError("invalid",d.accountOnly?"Autorize explicitamente somente a conta na revisão atual.":"Autorize explicitamente as duas operações na revisão atual.");
}
export async function createAccount(uid:string,d:Draft,authorization:{reviewKey:string;consentKey:string;base:string}){
 checkJointCreationConsent(d,authorization);
 const s=await loadSnapshot(uid);await validateDraft(uid,d,s);
 if(!d.name.trim()||!validEmail(d.email)||findIdentity(s,d.email).kind!=="absent")throw new GovError("conflict","Confira o cadastro/convite existente; a ausência não está confirmada.");
 const r=await supabase.functions.invoke("invite-municipal-user",{body:{nome:d.name.trim(),email:normalizedEmail(d.email),perfil_municipal:"ADMINISTRATIVO",role_id:d.role,org_unit_id:d.unit,assignment_module_ids:d.modules,assignment_task_ids:d.tasks,secretariat_ids:[],module_ids:d.modules,creation_mode:d.mode,...(d.accountOnly?{assignment_mode:"ACCOUNT_ONLY",justification:d.justification.trim()}:{})}});
 if(r.error||r.data?.registration_pending||r.data?.ok!==true||!Number.isSafeInteger(Number(r.data.user_id))||Number(r.data.user_id)<=0||d.accountOnly&&(r.data.account_only!==true||r.data.assignment_id!==null))throw new GovError("unknown","Cadastro não confirmado. Consulte a recuperação de cadastros antes de repetir.");
 return {pending:true as const,accountOnly:d.accountOnly===true,userId:Number(r.data.user_id),credential:d.mode==="TEMPORARIA"&&typeof r.data.temporary_password==="string"?{password:r.data.temporary_password,expires:String(r.data.credential_expires_at||"")}:null};
}
export type DelegableModule={id:string;label:string;is_ready:boolean};
export async function loadDelegableModules(uid:string){
 await verifyIdentity(uid,false);
 const r=await supabase.rpc("municipal_governance_mia_delegable_modules");
 if(missingRpc(r.error))throw new GovError("incomplete","A consulta de módulos delegáveis precisa da atualização do servidor. Nenhuma alteração foi preparada.");
 const rows=array<DelegableModule>(read(r));
 if(rows.length>=500||rows.some(m=>typeof m.id!=="string"||typeof m.label!=="string"||typeof m.is_ready!=="boolean"))throw new GovError("incomplete","Não foi possível confirmar os módulos delegáveis.");
 return rows;
}
export async function loadScoped(uid:string,moduleId:string){
 if(!moduleId)throw new GovError("invalid","Escolha o módulo antes de consultar.");
 await verifyIdentity(uid,false);
 const d=read<ScopeContext>(await supabase.rpc("municipal_governance_scoped_task_context",{p_module_id:moduleId}));
 if(!d||d.module_id!==moduleId||!Array.isArray(d.assignments)||!Array.isArray(d.catalog))throw new GovError("incomplete","Não foi possível confirmar a delegação.");
 return d;
}
export async function saveScoped(uid:string,moduleId:string,assignmentId:string,taskIds:string[],original:string[],justification:string){
 const context=await loadScoped(uid,moduleId);const a=context.assignments.find(x=>x.id===assignmentId);
 if(!a)throw new GovError("denied","A atribuição não está mais em seu escopo.");
 if(JSON.stringify(sorted(a.task_ids))!==JSON.stringify(sorted(original)))throw new GovError("conflict","As tarefas mudaram. Revise novamente.");
 if(justification.trim().length<3||justification.trim().length>400||new Set(taskIds).size!==taskIds.length||taskIds.some(t=>!context.catalog.some(x=>x.id===t&&x.active)||(!a.task_ids.includes(t)&&context.module_ready!==true)))throw new GovError("invalid","Confira catálogo e justificativa.");
 read(await supabase.rpc("municipal_governance_mia_save_scoped_tasks",{p_assignment_id:assignmentId,p_module_id:moduleId,p_task_ids:taskIds,p_justification:justification.trim(),p_expected_task_ids:original}));
 const after=await loadScoped(uid,moduleId);
 const saved=after.assignments.find(x=>x.id===assignmentId);
 if(!saved||JSON.stringify(sorted(saved.task_ids))!==JSON.stringify(sorted(taskIds)))throw new GovError("unknown","O servidor não retornou as concessões revisadas. Consulte novamente antes de alterar.");
 return after;
}
