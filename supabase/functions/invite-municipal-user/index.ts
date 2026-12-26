import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {governanceRpcFailure} from "../_shared/governance-errors.ts";

const fallbackPortal = "https://municipiopitangueiraspr-arch.github.io/matrixia/";
const portalUrl = (Deno.env.get("MUNICIPAL_PORTAL_URL") || fallbackPortal).replace(/^https:\/\/municipiopitangueiraspr-arch\.github\.io\/inteligencia-municipal\/?$/, fallbackPortal);
const allowedOrigins = new Set<string>([new URL(portalUrl).origin, "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4000"]);
const profiles = new Set(["ADMIN", "PREFEITO", "SECRETARIO", "ADMINISTRATIVO"]);
type JsonBody = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient>;
type AuditContext = { actor_user_id: string; municipality_id: string };

function headers(origin: string | null): HeadersInit {
  const value: Record<string, string> = { "Content-Type": "application/json", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store" };
  if (origin && allowedOrigins.has(origin)) value["Access-Control-Allow-Origin"] = origin;
  return value;
}
function json(request: Request, payload: unknown, status = 200): Response { return new Response(JSON.stringify(payload), { status, headers: headers(request.headers.get("Origin")) }); }
function rpcFailure(request:Request,operation:string,error:unknown,conflict:string){const failure=governanceRpcFailure(operation,error,conflict);return json(request,failure.body,failure.status);}
function provisionalPassword():string{return "Aa9!"+btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g,"-").replace(/\//g,"_");}
function stringIds(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const normalized = value.map((item) => typeof item === "string" ? item.trim() : item);
  if (normalized.some((item) => typeof item !== "string" || item.length === 0 || item.length > 100)) return null;
  const unique = [...new Set(normalized as string[])];
  return unique.length === normalized.length ? unique : null;
}
function isAuditContext(value: unknown): value is AuditContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const context = value as Record<string, unknown>;
  return typeof context.actor_user_id === "string" && typeof context.municipality_id === "string";
}


Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return json(request, { error: "Origem não autorizada." }, 403);
  if (request.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (request.method !== "POST") return json(request, { error: "Método não permitido." }, 405);

  let invitedUserId: string | null = null;
  let managerRequest = false;
  let provisionId:string|null=null;
  let temporary=false;
  let serviceClient: SupabaseClient | null = null;

  try {
    const token = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json(request, { error: "Sessão autenticada obrigatória." }, 401);
    const parsedBody = await request.json().catch(() => null);
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) return json(request, { error: "Corpo JSON inválido." }, 400);
    const body = parsedBody as JsonBody;
    if (Object.prototype.hasOwnProperty.call(body, "password")) return json(request, { error: "Senhas não podem ser definidas pelo solicitante; o usuário receberá convite individual." }, 400);

    temporary=body.creation_mode==="TEMPORARIA";
    if(body.creation_mode!==undefined && !["CONVITE","TEMPORARIA"].includes(String(body.creation_mode)))return json(request,{error:"Forma de criação inválida."},400);
    managerRequest = body.request_type === "health_manager_invite" || body.request_type === "module_manager_invite" || body.request_type === "delegated_manager_invite";
    const accountOnly=body.assignment_mode==="ACCOUNT_ONLY";
    if(body.assignment_mode!==undefined && !["ACCOUNT_ONLY","WITH_ASSIGNMENT"].includes(String(body.assignment_mode)))return json(request,{error:"Forma de atribuição inválida."},400);
    if(accountOnly&&(managerRequest||body.action!==undefined))return json(request,{error:"Use o fluxo administrativo de criação de conta."},400);

    const name = typeof body.nome === "string" ? body.nome.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const roleId = typeof body.role_id === "string" ? body.role_id.trim() : "";
    const orgUnitId = typeof body.org_unit_id === "string" ? body.org_unit_id.trim() : "";
    const hasAssignmentTasks = Object.prototype.hasOwnProperty.call(body, "assignment_task_ids");
    const assignmentTaskIds = stringIds(body.assignment_task_ids);
    const action=body.action;
    const reason=typeof body.justification==="string"?body.justification.trim():"";
    if(accountOnly&&(
      roleId||orgUnitId||body.perfil_municipal!=="ADMINISTRATIVO"
      ||!["secretariat_ids","module_ids","assignment_module_ids","assignment_task_ids"].every(k=>Array.isArray(body[k])&&(body[k] as unknown[]).length===0)
      ||reason.length<3||reason.length>400
    ))return json(request,{error:"Criação somente da conta não aceita papel, unidade, módulos ou jornadas. Confira a justificativa."},400);

    if(action!==undefined&&!["credential_queue","recover_provision","reissue_credential","approve_delegate","g03_credential_status","g03_resend_invite","g03_recover_access"].includes(String(action)))return json(request,{error:"Operação inválida."},400);
    if (!action && (name.length < 2 || name.length > 160)) return json(request, { error: "Informe o nome completo do usuário." }, 400);
    if (!action && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return json(request, { error: "Informe um e-mail válido." }, 400);
    if (hasAssignmentTasks && !assignmentTaskIds) return json(request, { error: "A lista de tarefas da atribuição é inválida." }, 400);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || request.headers.get("apikey");
    if (!supabaseUrl || !serviceKey || !anonKey) throw new Error("Configuração Supabase incompleta na Edge Function.");

    const userClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json(request, { error: "Sessão inválida ou expirada." }, 401);
    const { data: isAdmin, error: adminCheckError } = await userClient.rpc("municipal_governance_is_admin");
    if (adminCheckError) throw adminCheckError;
    serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    if(action){
      if(isAdmin!==true)return json(request,{error:"Acesso administrativo obrigatório."},403);
      const {data:context,error:contextError}=await userClient.rpc("municipal_governance_get_audit_context");
      if(contextError||!isAuditContext(context)||context.actor_user_id!==authData.user.id)return json(request,{error:"Contexto municipal inválido."},403);
      const args={p_actor:context.actor_user_id,p_municipio:context.municipality_id};
      if(action==="credential_queue"){
        const result=await serviceClient.rpc("municipal_governance_credential_queue_service",args);
        if(result.error)return rpcFailure(request,"credential_queue",result.error,"Fila em processamento. Atualize a situação.");
        if(!Array.isArray(result.data))return rpcFailure(request,"credential_queue_shape",null,"Atualize a situação.");
        return json(request,{ok:true,items:result.data});
      }
      if(action==="g03_credential_status"||action==="g03_resend_invite"||action==="g03_recover_access"){
        const userId=Number(body.user_id);
        if(!Number.isSafeInteger(userId)||userId<=0)return json(request,{error:"Conta inválida."},400);
        const scoped={...args,p_user_id:userId};
        if(action==="g03_credential_status"){
          const state=await serviceClient.rpc("municipal_g03_credential_status_service",scoped);
          if(state.error||!state.data)return rpcFailure(request,"g03_credential_status",state.error,"Não foi possível conferir a credencial.");
          // Auth expiry is installation-specific; never invent a deadline.
          const ttl=Number(Deno.env.get("GOVERNANCE_INVITATION_TTL_SECONDS"));
          const sent=Date.parse(String(state.data.sent_at||""));
          const expiresAt=state.data.state==="INVITED"&&Number.isFinite(sent)&&Number.isFinite(ttl)&&ttl>0?new Date(sent+ttl*1000).toISOString():null;
          return json(request,{ok:true,...state.data,expires_at:expiresAt});
        }
        if(typeof body.expected!=="string"||typeof body.reason!=="string")return json(request,{error:"Revise a operação."},400);
        const operation=crypto.randomUUID(), mode=action==="g03_resend_invite"?"RESEND":"RECOVERY";
        const begin=await serviceClient.rpc("municipal_g03_begin_delivery_service",{...scoped,p_expected:body.expected,p_operation:operation,p_mode:mode,p_reason:body.reason});
        if(begin.error||!begin.data?.auth_user_id||typeof begin.data.email!=="string")return rpcFailure(request,"g03_begin_delivery",begin.error,"Envio recente ou situação alterada. Consulte antes de repetir.");
        if(mode==="RESEND"){
          // The service only permits an existing, unconfirmed invitation to the same identity.
          const result=await serviceClient.auth.admin.inviteUserByEmail(begin.data.email,{redirectTo:portalUrl});
          if(result.error||result.data.user?.id!==begin.data.auth_user_id)return json(request,{error:"Reenvio não confirmado. Aguarde e consulte novamente."},409);
        }else{
          const recoveryClient=createClient(supabaseUrl,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
          const result=await recoveryClient.auth.resetPasswordForEmail(begin.data.email,{redirectTo:portalUrl});
          if(result.error)return json(request,{error:"Recuperação não confirmada. Aguarde e consulte novamente."},409);
        }
        const finish=await serviceClient.rpc("municipal_g03_finish_delivery_service",{...scoped,p_operation:operation,p_mode:mode});
        if(finish.error||finish.data?.accepted!==true)return json(request,{error:"O serviço pode ter aceitado o envio. Consulte a situação antes de repetir."},409);
        // No password, token, or private URL is returned by this branch.
        return json(request,{ok:true,accepted:true,delivery_confirmed:false});
      }
      const id=typeof body.request_id==="string"?body.request_id:"";
      if(!/^[0-9a-f-]{36}$/i.test(id))return json(request,{error:"Solicitação inválida."},400);
      const requestArgs={...args,p_request:id};
      if(action==="approve_delegate"){
        const guarded=typeof body.expected==="string"&&typeof body.reason==="string";
        const begin=guarded?await serviceClient.rpc("municipal_g03_approve_delegate_begin_service",{...requestArgs,p_expected:body.expected,p_reason:body.reason}):await serviceClient.rpc("municipal_governance_approve_delegate_begin_service",requestArgs);
        if(begin.error)return rpcFailure(request,"approve_delegate_begin",begin.error,"Pedido indisponível ou em processamento. Atualize a fila.");
        if(begin.data?.status==="APPROVED")return json(request,{ok:true,status:"APPROVED",idempotent:true});
        if(begin.data?.status!=="SENDING"||typeof begin.data.email!=="string"||typeof begin.data.name!=="string")return json(request,{error:"Reserva inválida."},409);
        provisionId=id;
        const invite=await serviceClient.auth.admin.inviteUserByEmail(begin.data.email,{redirectTo:portalUrl,data:{nome:begin.data.name,full_name:begin.data.name,cadastro_por_convite:true,senha_configurada:false}});
        if(invite.error||!invite.data.user){
          if(invite.error?.status&&[400,422].includes(invite.error.status))await serviceClient.rpc("municipal_governance_release_provision_service",{p_request:id});
          return json(request,{error:"Envio não confirmado. Consulte a fila de recuperação antes de repetir."},409);
        }
        invitedUserId=invite.data.user.id;
        const finish=await serviceClient.rpc("municipal_governance_approve_delegate_finish_service",{...requestArgs,p_auth_user:invitedUserId});
        if(finish.error)throw finish.error;
        return json(request,{ok:true,status:"APPROVED",invitation_sent:true});
      }
      if(action==="recover_provision"){
        const guarded=typeof body.expected==="object"&&body.expected!==null&&typeof body.reason==="string";
        const result=guarded?await serviceClient.rpc("municipal_g03_recover_provision_service",{...requestArgs,p_expected:body.expected,p_reason:body.reason}):await serviceClient.rpc("municipal_governance_recover_provision_service",requestArgs);
        return result.error?rpcFailure(request,"recover_provision",result.error,"A recuperação não está disponível. Nenhum vínculo foi sobrescrito."):json(request,{ok:true,...result.data});
      }
      const operation=crypto.randomUUID();
      const guarded=typeof body.expected==="object"&&body.expected!==null&&typeof body.reason==="string";
      const begin=guarded?await serviceClient.rpc("municipal_g03_begin_reissue_service",{...requestArgs,p_operation:operation,p_expected:body.expected,p_reason:body.reason}):await serviceClient.rpc("municipal_governance_begin_reissue_service",{...requestArgs,p_operation:operation});
      if(begin.error)return rpcFailure(request,"begin_reissue",begin.error,"Reemissão indisponível; confira a situação da conta.");
      if(!begin.data?.auth_user_id)return rpcFailure(request,"begin_reissue_shape",null,"Reemissão indisponível.");
      const password=provisionalPassword();
      const changed=await serviceClient.auth.admin.updateUserById(begin.data.auth_user_id,{password});
      if(changed.error)return json(request,{error:"Não foi possível confirmar a mudança. A credencial está bloqueada; tente novamente após dez minutos."},409);
      const finished=await serviceClient.rpc("municipal_governance_finish_reissue_service",{...requestArgs,p_operation:operation});
      if(finished.error){
        governanceRpcFailure("finish_reissue",finished.error,"");
        return json(request,{code:"REEMISSAO_PENDENTE",error:"A credencial permanece bloqueada. Aguarde dez minutos e reemita novamente."},409);
      }
      return json(request,{ok:true,...finished.data,temporary_password:password});
    }

    if (managerRequest) {
      if(temporary)return json(request,{error:"Somente o administrador pode criar credencial provisória."},403);
      if (isAdmin === true) return json(request, { error: "O Admin do Sistema deve usar o fluxo global de convites." }, 403);
      if (!roleId || !orgUnitId) return json(request, { error: "Selecione o papel e a unidade dentro do seu escopo." }, 400);
      const hasAssignmentModules = Object.prototype.hasOwnProperty.call(body, "assignment_module_ids");
      const hasModuleIds = Object.prototype.hasOwnProperty.call(body, "module_ids");
      const requestedModuleIds = hasAssignmentModules ? stringIds(body.assignment_module_ids) : hasModuleIds ? stringIds(body.module_ids) : ["census"];
      if (!requestedModuleIds || requestedModuleIds.length === 0) return json(request, { error: "Selecione ao menos um módulo para o convite." }, 400);
      const { data: preparedRequestId, error: prepareError } = await userClient.rpc("municipal_module_invite_request_prepare", { p_name: name, p_email: email, p_role_id: roleId, p_org_unit_id: orgUnitId, p_module_ids: requestedModuleIds, p_task_ids: assignmentTaskIds || [] });
      if (prepareError) { const status = prepareError.code === "42501" ? 403 : prepareError.code === "23505" ? 409 : 400; const message = prepareError.code === "23505" ? prepareError.message : prepareError.code === "42501" ? "Você não tem autorização para convidar nesta unidade ou neste módulo." : prepareError.message; return json(request, { error: message }, status); }
      if (typeof preparedRequestId !== "string" || !preparedRequestId) throw new Error("O pedido de convite não foi registrado corretamente.");
      return json(request, { ok: true, invitation_sent: false, approval_required: true, request_id: preparedRequestId, assignment_module_ids: requestedModuleIds, assignment_task_ids: assignmentTaskIds || [] });
    }

    if (isAdmin !== true) return json(request, { error: "Acesso administrativo obrigatório." }, 403);

    if(accountOnly){
      const {data:context,error:contextError}=await userClient.rpc("municipal_governance_get_audit_context");
      if(contextError||!isAuditContext(context)||context.actor_user_id!==authData.user.id)return json(request,{error:"Contexto municipal inválido."},403);
      const requestId=crypto.randomUUID();
      const prepare=await serviceClient.rpc("municipal_governance_prepare_account_only_service",{p_request:requestId,p_actor:context.actor_user_id,p_municipio:context.municipality_id,p_email:email,p_mode:temporary?"TEMPORARIA":"CONVITE",p_name:name,p_reason:reason});
      // Ausência do contrato é rejeição segura ANTES de invocar Auth.
      if(prepare.error)return rpcFailure(request,"prepare_account_only",prepare.error,"Criação de conta sem atribuição indisponível ou e-mail já cadastrado. Consulte a situação antes de tentar novamente.");
      provisionId=requestId;
      const provisional=temporary?provisionalPassword():null;
      const authResult=temporary
       ? await serviceClient.auth.admin.createUser({email,password:provisional!,email_confirm:true,app_metadata:{governance_provision_id:provisionId},user_metadata:{nome:name,full_name:name}})
       : await serviceClient.auth.admin.inviteUserByEmail(email,{redirectTo:portalUrl,data:{nome:name,full_name:name,cadastro_por_convite:true,senha_configurada:false}});
      if(authResult.error||!authResult.data.user){
        if(authResult.error?.status&&[400,422].includes(authResult.error.status))await serviceClient.rpc("municipal_governance_release_provision_service",{p_request:provisionId});
        return json(request,{error:"Criação da identidade não confirmada. Consulte a recuperação antes de repetir."},409);
      }
      invitedUserId=authResult.data.user.id;
      const finalized=await serviceClient.rpc("municipal_governance_finalize_account_only_service",{p_request:provisionId,p_auth_user_id:invitedUserId});
      if(finalized.error||finalized.data?.account_only!==true||finalized.data?.assignment_id!==null)throw finalized.error||new Error("Cadastro sem atribuição não confirmado");
      return json(request,{ok:true,account_only:true,assignment_id:null,invitation_sent:!temporary,creation_mode:temporary?"TEMPORARIA":"CONVITE",user_id:finalized.data.user_id,perfil_municipal:"ADMINISTRATIVO",assignment_task_ids:[],...(temporary?{temporary_password:provisional,credential_expires_at:finalized.data.credential_expires_at}:{})});
    }

    const profile = typeof body.perfil_municipal === "string" ? body.perfil_municipal : "";
    const secretariatIds = stringIds(body.secretariat_ids);
    const moduleIds = stringIds(body.module_ids);
    const assignmentModuleIds = stringIds(body.assignment_module_ids) || moduleIds;
    if (!profiles.has(profile)) return json(request, { error: "Perfil municipal inválido." }, 400);
    if (!secretariatIds || !moduleIds) return json(request, { error: "Listas de secretarias e módulos inválidas." }, 400);
    if (!orgUnitId || !roleId || !assignmentModuleIds) return json(request, { error: "A unidade, o papel e os módulos da atribuição são obrigatórios." }, 400);

    const { data: rawAuditContext, error: auditContextError } = await userClient.rpc("municipal_governance_get_audit_context");
    if (auditContextError) throw auditContextError;
    if (!isAuditContext(rawAuditContext) || rawAuditContext.actor_user_id !== authData.user.id) {
      return json(request, { error: "Não foi possível resolver um contexto municipal único para registrar a concessão com segurança." }, 409);
    }

    const { error: assignmentValidationError } = await userClient.rpc("municipal_governance_validate_assignment", { p_role_id: roleId, p_module_ids: assignmentModuleIds });
    if (assignmentValidationError) return rpcFailure(request,"validate_assignment",assignmentValidationError,"A atribuição está indisponível. Atualize os dados.");
    // A reserva SQL verifica lower(email)=p_email nas duas fontes, sob as
    // regras de unicidade. Evitar ILIKE do PostgREST (%, _, * são curingas).
    const { data: knownSecretariats, error: secretariatError } = await serviceClient.from("municipal_secretariats").select("id").in("id", secretariatIds);
    if (secretariatError) throw secretariatError;
    if ((knownSecretariats || []).length !== secretariatIds.length) return json(request, { error: "Uma ou mais secretarias selecionadas não existem mais. Atualize a tela e tente novamente." }, 400);
    const { data: knownModules, error: moduleError } = await serviceClient.from("municipal_modules").select("id").in("id", moduleIds);
    if (moduleError) throw moduleError;
    if ((knownModules || []).length !== moduleIds.length) return json(request, { error: "Um ou mais módulos selecionados não existem mais. Atualize a tela e tente novamente." }, 400);
    const { data: knownOrgUnit, error: orgUnitError } = await serviceClient.from("municipal_org_units").select("id").eq("id", orgUnitId).eq("is_active", true).maybeSingle();
    if (orgUnitError) throw orgUnitError;
    if (!knownOrgUnit) return json(request, { error: "A unidade organizacional selecionada não existe mais ou está inativa." }, 400);
    const { data: knownRole, error: roleError } = await serviceClient.from("municipal_roles").select("id").eq("id", roleId).eq("is_active", true).maybeSingle();
    if (roleError) throw roleError;
    if (!knownRole) return json(request, { error: "O papel selecionado não existe mais ou está inativo." }, 400);
    const { data: knownAssignmentModules, error: assignmentModuleError } = await serviceClient.from("municipal_modules").select("id").in("id", assignmentModuleIds);
    if (assignmentModuleError) throw assignmentModuleError;
    if ((knownAssignmentModules || []).length !== assignmentModuleIds.length) return json(request, { error: "Um dos módulos da atribuição não existe." }, 400);

    if(assignmentModuleIds.length!==moduleIds.length || assignmentModuleIds.some(id=>!moduleIds.includes(id)))
      return json(request,{error:"Os módulos institucionais e da atribuição devem corresponder."},400);
    provisionId=crypto.randomUUID();
    const {error:prepareProvisionError}=await serviceClient.rpc("municipal_governance_prepare_provision_service",{p_request:provisionId,p_actor:rawAuditContext.actor_user_id,p_municipio:rawAuditContext.municipality_id,p_email:email,p_mode:temporary?"TEMPORARIA":"CONVITE",p_name:name,p_profile:profile,p_secretariat_ids:secretariatIds,p_module_ids:moduleIds,p_org_unit_id:orgUnitId,p_role_id:roleId,p_task_ids:assignmentTaskIds||[]});
    if(prepareProvisionError)return rpcFailure(request,"prepare_provision",prepareProvisionError,"Este e-mail já está registrado ou possui criação pendente. Consulte Usuários e a recuperação.");

    const redirectTo = portalUrl;
    // 192 bits de aleatoriedade; prefixo garante classes de caracteres.
    // A senha existe apenas na memória da chamada e na única resposta HTTPS.
    const provisional=temporary?provisionalPassword():null;
    const authResult=temporary
      ? await serviceClient.auth.admin.createUser({email,password:provisional!,email_confirm:true,app_metadata:{governance_provision_id:provisionId},user_metadata:{nome:name,full_name:name}})
      : await serviceClient.auth.admin.inviteUserByEmail(email,{redirectTo,data:{nome:name,full_name:name,cadastro_por_convite:true,senha_configurada:false}});
    if(authResult.error||!authResult.data.user){
      // Só remover reserva após erro explícito de validação do Auth; timeout
      // ou falha de transporte deixa recuperação administrativa pendente.
      if(authResult.error?.status && [400,422].includes(authResult.error.status))
        await serviceClient.rpc("municipal_governance_release_provision_service",{p_request:provisionId});
      return json(request,{error:"Não foi possível criar a identidade. Confira a lista de usuários antes de tentar novamente."},409);
    }
    invitedUserId=authResult.data.user.id;
    const {data:registration,error:registrationError}=await serviceClient.rpc("municipal_governance_finalize_provision_service",{p_request:provisionId,p_auth_user_id:invitedUserId,p_name:name,p_profile:profile,p_secretariat_ids:secretariatIds,p_module_ids:moduleIds,p_org_unit_id:orgUnitId,p_role_id:roleId,p_task_ids:assignmentTaskIds||[]});
    if(registrationError)throw registrationError;
    return json(request,{ok:true,invitation_sent:!temporary,creation_mode:temporary?"TEMPORARIA":"CONVITE",user_id:registration.user_id,perfil_municipal:profile,assignment_task_ids:assignmentTaskIds||[],...(temporary?{temporary_password:provisional,credential_expires_at:registration.credential_expires_at}:{})});
  } catch (error) {
    if (invitedUserId||provisionId) return json(request, { error: "O cadastro pode ter sido iniciado, mas não foi possível concluir os vínculos. Verifique a lista e recupere a solicitação pendente antes de tentar novamente.", invitation_sent: Boolean(invitedUserId&&!temporary), registration_pending: true, request_id:provisionId }, 202);
    return json(request, { error: "Falha ao processar operação institucional. Confira a situação da conta antes de repetir." }, 500);
  }
});
