import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {governanceRpcFailure} from "../_shared/governance-errors.ts";
const originConfigured = new URL(Deno.env.get("MUNICIPAL_PORTAL_URL") || "https://municipiopitangueiraspr-arch.github.io/matrixia/").origin;

Deno.serve(async (request:Request) => {
 const origin=request.headers.get("Origin");
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
 if(origin===originConfigured) headers["Access-Control-Allow-Origin"]=origin;
 const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
 if(origin && origin!==originConfigured) return json(403,{error:"Origem não autorizada."});
 if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
 if(request.method!=="POST") return json(405,{error:"Método inválido."});
 try {
  const token=request.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token) return json(401,{error:"Sessão obrigatória."});
  const url=Deno.env.get("SUPABASE_URL");const anon=Deno.env.get("SUPABASE_ANON_KEY");const secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!secret) return json(503,{error:"Serviço indisponível."});
  const userClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
  const {data:{user},error:authError}=await userClient.auth.getUser(token);
  if(authError||!user) return json(401,{error:"Sessão inválida."});
  const {data:state,error:stateError}=await userClient.rpc("municipal_governance_first_access_status");
  if(stateError){const f=governanceRpcFailure("first_access_status",stateError,"Atualize a situação do primeiro acesso.");return json(f.status,f.body);}
  if(state?.status!=="PENDENTE") return json(409,{error:"Primeiro acesso indisponível. Entre novamente ou procure o administrador."});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=="object") return json(400,{error:"Dados inválidos."});
  const name=typeof body.nome==="string"?body.nome.trim():"";
  const phone=typeof body.telefone==="string"?body.telefone.trim():"";
  const password=typeof body.nova_senha==="string"?body.nova_senha:"";
  if(name.length<2||name.length>160||phone.length>30||password.length<12||new TextEncoder().encode(password).length>72||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)) return json(400,{error:"Informe nome, telefone válido e senha com pelo menos 12 caracteres, maiúsculas, minúsculas e números."});
  const service=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  // getUser validou o token; o identificador é conferido novamente na tabela
  // auth.sessions pela reserva SQL. Não confiar em metadata editável.
  const payload=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
  if(typeof payload.session_id!=="string")return json(401,{error:"Entre novamente."});
  const operation=crypto.randomUUID();
  const {error:reserveError}=await service.rpc("municipal_governance_begin_first_access_service",{p_auth_user_id:user.id,p_session_id:payload.session_id,p_operation_id:operation});
  if(reserveError){const f=governanceRpcFailure("begin_first_access",reserveError,"Primeiro acesso em andamento. Entre novamente e tente após alguns minutos.");return json(f.status,f.body);}
  // O alvo nunca é fornecido pelo cliente: vem da sessão validada no Auth.
  const {error:passwordError}=await service.auth.admin.updateUserById(user.id,{password});
  if(passwordError) return json(400,{error:"Não foi possível salvar a senha. Confira as regras de segurança."});
  // Auth pode ter encerrado esta sessão durante a mudança da senha.
  // Mesmo se signOut falhar, o cutoff persistido nega todas as sessões anteriores.
  const {error:signOutError}=await service.auth.admin.signOut(token,"global");
  if(signOutError && signOutError.code!=="session_not_found")
    console.warn("[governanca] encerramento Auth não confirmado; validando corte de sessões no banco");
  const {error:finishError}=await service.rpc("municipal_governance_finish_first_access_service",{p_auth_user_id:user.id,p_operation_id:operation,p_nome:name,p_telefone:phone});
  if(finishError){governanceRpcFailure("finish_first_access",finishError,"");return json(409,{error:"Senha alterada, mas o cadastro permanece pendente. Entre com a nova senha e tente novamente."});}
  return json(200,{ok:true});
 } catch {
  return json(500,{error:"Não foi possível concluir o primeiro acesso."});
 }
});
