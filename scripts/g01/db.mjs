import {PGlite} from "../territorio-fase1/node_modules/@electric-sql/pglite/dist/index.js";
import {applyExistingServiceBridges} from "../territorio-fase1/governance-service-bridge-fixtures.mjs";
import {randomUUID} from "node:crypto";
import {setupTransferFixture} from "../g03/transfer-fixture.mjs";
import {setupIdentityFixture} from "../g03/identity-fixture.mjs";
import {readFile} from "node:fs/promises";
export const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const migrations=new URL("../../supabase/migrations/",import.meta.url);
const get=async(n)=>readFile(new URL(n,migrations),"utf8");
function extract(sql,name){const start=sql.search(new RegExp("CREATE (?:OR REPLACE )?FUNCTION "+name.replaceAll(".","\\.")+"\\("));if(start<0)throw Error("definition missing "+name);const rest=sql.slice(start);const tag=rest.match(/\bAS\s+(\$[\w]*\$)/i)?.[1];if(!tag)throw Error("tag missing");const a=rest.indexOf(tag);const b=rest.indexOf(tag,a+tag.length);return rest.slice(0,b+tag.length)+";";}
export async function setup(options={}){
 const db=new PGlite();
 await db.exec(await readFile(new URL("fixture.sql",import.meta.url),"utf8"));
 await db.exec(await get("20261225113735_governanca_primeiro_acesso.sql"));
 const register=await get("20261214110000_governance_invite_recovery_and_canonical_audit.sql");
 // Same literal replacement mandated by 20261219141103... for this actual function.
 await db.exec(extract(register,"public.municipal_governance_register_invited_assignment").replaceAll("'GOVERNANCE_ADMIN'","'SYSTEM_ADMIN'"));
 await db.exec(await get("20261225113739_governanca_provisionamento_atomico.sql"));
 if(options.accountOnly||options.g03Identity){await db.exec(await get("20261225113746_governanca_recuperacao_credenciais.sql"));}
 await applyExistingServiceBridges(db);
 const scope=await get("20261225113751_governanca_concessao_escopo.sql"),latest=await get("20261225122254_governanca_disponibilidade_modulos.sql"),cycle=await get("20261225114151_governanca_ciclo_atribuicao.sql"),diag=await get("20261225114156_governanca_diagnostico_lotacao.sql");
 for(const [source,name] of [[latest,"public.municipal_user_has_module"],[latest,"public.municipal_user_has_task"],[latest,"app_private.governance_lock_administrative_lifecycle"],[scope,"app_private.governance_manages_assignment"],[latest,"app_private.governance_scoped_task_context"],[latest,"app_private.governance_save_scoped_tasks"],[scope,"public.municipal_governance_scoped_task_context"],[latest,"public.municipal_governance_save_assignment"],[cycle,"public.municipal_governance_list_users_v2"],[diag,"app_private.governance_acs_assignment_diagnosis"],[diag,"public.municipal_governance_list_effective_access"],[diag,"app_private.governance_acs_diagnose"],[diag,"public.municipal_governance_acs_diagnose"],[diag,"app_private.governance_acs_task_ids"]]) await db.exec(extract(source,name));
 await db.exec(await get("20261226200142_mia_governance_guarded_review.sql"));
 await db.exec(await get("20261226222004_mia_governance_delegation_scopes.sql"));
 if(options.g03Transfer)await setupTransferFixture(db);
 // Fixture read endpoints are scoped wrappers for source contracts not present in migrations.
 await db.exec(`CREATE FUNCTION public.municipal_governance_list_roles() RETURNS SETOF municipal_roles LANGUAGE sql SECURITY DEFINER AS $$SELECT * FROM municipal_roles WHERE public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_governance_list_org_units() RETURNS SETOF municipal_org_units LANGUAGE sql SECURITY DEFINER AS $$SELECT * FROM municipal_org_units WHERE public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_governance_list_task_catalog_v2(p_module_id text) RETURNS SETOF municipal_module_tasks LANGUAGE sql SECURITY DEFINER AS $$SELECT * FROM municipal_module_tasks WHERE module_id=p_module_id AND public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_governance_list_pending_invite_requests_v2() RETURNS SETOF municipal_user_invite_requests LANGUAGE sql SECURITY DEFINER AS $$SELECT * FROM municipal_user_invite_requests WHERE public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_governance_list_audit(p_search text) RETURNS TABLE(id int,actor_name text,target_email text,action text,details jsonb,created_at timestamptz) LANGUAGE sql SECURITY DEFINER AS $$SELECT a.id,u.nome,t.email,a.action,a.details,a.created_at FROM municipal_access_audit a LEFT JOIN usuarios u ON u.uuid=a.actor_user_id LEFT JOIN usuarios t ON t.id=a.target_user_id WHERE public.municipal_governance_is_admin() AND (p_search IS NULL OR t.email=p_search)$$;
 CREATE FUNCTION public.municipal_governance_list_assignment_scopes() RETURNS SETOF municipal_assignment_scopes LANGUAGE sql SECURITY DEFINER AS $$SELECT s.* FROM municipal_assignment_scopes s WHERE public.municipal_governance_is_admin()$$;
 CREATE FUNCTION public.municipal_governance_list_internal_notices() RETURNS SETOF jsonb LANGUAGE sql SECURITY DEFINER AS $$SELECT NULL::jsonb WHERE false$$;
 CREATE FUNCTION public.g01_fixture_effective_acs_tasks() RETURNS text[] LANGUAGE sql SECURITY DEFINER AS $$SELECT app_private.governance_acs_task_ids()$$;
 CREATE FUNCTION public.municipal_governance_get_audit_context() RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$SELECT jsonb_build_object('actor_user_id',auth.uid(),'municipality_id',app_private.current_municipio_id()) WHERE public.municipal_governance_is_admin()$$;
 GRANT SELECT ON public.municipal_modules TO authenticated;`);
 if(options.accountOnly){
  // Tables representing the existing legacy grant lists, deliberately empty
  // for newly created synthetic Auth users.
  await db.exec("CREATE TABLE IF NOT EXISTS municipal_user_modules(user_id int,module_id text); CREATE TABLE IF NOT EXISTS municipal_user_secretariats(user_id int,secretariat_id text)");
  await db.exec(await get("20261226222008_mia_account_only.sql"));
  // Model the actual readiness projection for the account-only fixture.
  // The full installed get_my_context depends on catalog/professional tables
  // beyond G01; this is a synthetic projection, not a reconstructed baseline.
  await db.exec(`CREATE OR REPLACE FUNCTION public.municipal_governance_get_my_context() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT jsonb_build_object('status',CASE WHEN NOT ativo OR primeiro_acesso OR NOT EXISTS(SELECT 1 FROM municipal_user_assignments a WHERE a.user_id=u.id AND a.active AND current_date BETWEEN a.valid_from AND coalesce(a.valid_until,current_date)) THEN 'pending-assignment' ELSE 'ready' END,'user',jsonb_build_object('auth_user_id',uuid,'first_access_pending',primeiro_acesso),'is_administrator',public.municipal_governance_is_admin(),'assignments',coalesce((SELECT jsonb_agg(jsonb_build_object('role_id',a.role_id,'org_unit_id',a.org_unit_id,'module_ids',(SELECT jsonb_agg(module_id) FROM municipal_assignment_modules WHERE assignment_id=a.id))) FROM municipal_user_assignments a WHERE a.user_id=u.id AND a.active),'[]'::jsonb),'module_ids',coalesce((SELECT jsonb_agg(am.module_id) FROM municipal_assignment_modules am JOIN municipal_user_assignments a ON a.id=am.assignment_id WHERE a.user_id=u.id AND a.active),'[]'::jsonb)) FROM usuarios u WHERE uuid=auth.uid()$$;`);
 }
 if(options.g03Identity)await setupIdentityFixture(db);
 const calls=[];let chain=Promise.resolve();const sessions=new Map();
 async function newSession(actor){const session=randomUUID();await db.exec("RESET ROLE");await db.query("INSERT INTO auth.sessions VALUES($1,$2,clock_timestamp(),NULL)",[session,uid(actor)]);sessions.set(actor,session);return session;}
 for(const actor of [1,2,3,4,5,6,7,8])await newSession(actor);
 function serial(f){const p=chain.then(f,f);chain=p.catch(()=>{});return p;}
 async function asService(fn,args){
  return serial(async()=>{await db.exec("RESET ROLE");await db.query("SELECT set_config('request.jwt.claim.role','service_role',false)");
   try{await db.exec("SET ROLE service_role");const spec=RPC[fn];if(!spec||spec[0]!=="scalar")throw Error("unsupported service RPC "+fn);const ps=spec[1],v=ps.map(([k,t])=>t==="jsonb"?JSON.stringify(args[k]):args[k]??null);const r=await db.query("SELECT public."+fn+"("+ps.map(([,t],i)=>"$"+(i+1)+"::"+t).join(",")+") AS value",v);calls.push({actor:"fixture-service",fn,success:true});return {data:r.rows[0]?.value,error:null};}
   catch(e){calls.push({actor:"fixture-service",fn,success:false,code:e.code});return {data:null,error:{code:e.code||"fixture",message:e.message}};}finally{await db.exec("RESET ROLE")}
  });
 }
 const mail=[];const passwords=new Map(); // not logged or exported; synthetic only
 async function createAuth(email,temporary,metadata){return serial(async()=>{await db.exec("RESET ROLE");const {rows}=await db.query("SELECT max(id)+1 AS n FROM usuarios");const actor=Number(rows[0].n),id=uid(actor);
  await db.query("INSERT INTO auth.users(id,email,created_at,raw_app_meta_data,invited_at) VALUES($1,$2,clock_timestamp(),$3::jsonb,CASE WHEN $4 THEN NULL ELSE clock_timestamp() END)",[id,email,JSON.stringify(metadata||{}),temporary]);
  await db.query("INSERT INTO usuarios(id,uuid,email,nome,ativo,primeiro_acesso,perfil_municipal,tenant) VALUES($1,$2,$3,NULL,true,true,NULL,$4)",[actor,id,email,uid(50)]);
  if(!temporary)mail.push({email,actor,kind:"local-invite"});await newSession(actor);return {data:{user:{id}},error:null};});}

 async function deliverExisting(email,mode){return serial(async()=>{
  const {rows}=await db.query("SELECT id FROM auth.users WHERE email=$1",[email]);if(rows.length!==1)return {data:null,error:{status:400}};
  const id=rows[0].id;
  if(mode==="RESEND")await db.query("UPDATE auth.users SET invited_at=clock_timestamp() WHERE id=$1",[id]);
  mail.push({email,kind:mode==="RESEND"?"local-resend":"local-recovery"});return {data:{user:{id}},error:null};
 });}
 async function run(actor,fn,args={},filter={},limit=500){
  const sequence=async()=>{
   await db.exec("RESET ROLE;");await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.session_id',$2,false)",[uid(actor),sessions.get(actor)||""]);await db.exec("SET ROLE authenticated");
   try{
    const spec=RPC[fn];if(!spec)throw Error("fixture unsupported "+fn);
    const [kind,parameters]=spec;const values=parameters.map(([key,type])=>type==="jsonb"?JSON.stringify(args[key]):args[key]??null);
    const sqlargs=parameters.map(([,type],i)=>"$"+(i+1)+"::"+type).join(",");
    let statement=kind==="scalar"?"SELECT public."+fn+"("+sqlargs+") AS value":"SELECT * FROM public."+fn+"("+sqlargs+")";
    if(kind==="rows"){const cols=Object.keys(filter).filter(k=>["user_id","uuid","module_id"].includes(k));if(cols.length)statement+=" WHERE "+cols.map((k,i)=>k+" = $"+(values.length+i+1)+(k==="user_id"?"::int":k==="uuid"?"::uuid":"::text")).join(" AND ");values.push(...cols.map(k=>filter[k]));statement+=" LIMIT "+Math.min(500,Number(limit)||500);}
    const r=await db.query(statement,values);calls.push({actor,fn,success:true});
    return {data:kind==="scalar"?r.rows[0]?.value:null===r.rows?[]:r.rows,error:null};
   }catch(e){calls.push({actor,fn,success:false,code:e.code||"fixture"});return {data:null,error:{code:e.code||"fixture",message:e.message}};}finally{await db.exec("RESET ROLE")}
  };const p=chain.then(sequence,sequence);chain=p.catch(()=>{});return p;
 }
 return {db,run,calls,serial,asService,createAuth,newSession,sessions,mail,passwords,deliverExisting,g03Identity:options.g03Identity};
}
const R=(...args)=>["rows",args],S=(...args)=>["scalar",args];
const RPC={
 municipal_governance_mia_transfer_snapshot:S(["p_user_id","int"]),
 municipal_governance_mia_transfer:S(["p_user_id","int"],["p_source_id","uuid"],["p_unit_id","text"],["p_role_id","text"],["p_modules","text[]"],["p_tasks","text[]"],["p_valid_from","date"],["p_valid_until","date"],["p_scopes","jsonb"],["p_justification","text"],["p_expected","jsonb"]),
 municipal_governance_mia_access_page:S(["p_module_id","text"],["p_org_unit_id","text"],["p_page","int"],["p_limit","int"]),
 municipal_governance_mia_audit_page:S(["p_from","date"],["p_until","date"],["p_only_mine","bool"],["p_search","text"],["p_page","int"],["p_limit","int"]),
 municipal_g03_identity_review:S(["p_user_id","int"]),
 municipal_g03_set_user_active:S(["p_user_id","int"],["p_active","bool"],["p_expected","text"],["p_reason","text"]),
 municipal_g03_request_review:S(["p_request_id","uuid"]),
 municipal_g03_update_request_tasks:S(["p_request_id","uuid"],["p_expected","text"],["p_task_ids","text[]"],["p_reason","text"]),
 municipal_g03_decide_request:S(["p_request_id","uuid"],["p_expected","text"],["p_decision","text"],["p_reason","text"]),
 municipal_g03_credential_status_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_user_id","int"]),
 municipal_g03_begin_delivery_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_user_id","int"],["p_expected","text"],["p_operation","uuid"],["p_mode","text"],["p_reason","text"]),
 municipal_g03_finish_delivery_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_user_id","int"],["p_operation","uuid"],["p_mode","text"]),
 municipal_g03_approve_delegate_begin_service:S(["p_request","uuid"],["p_actor","uuid"],["p_municipio","uuid"],["p_expected","text"],["p_reason","text"]),
 municipal_g03_recover_provision_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_request","uuid"],["p_expected","jsonb"],["p_reason","text"]),
 municipal_g03_begin_reissue_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_request","uuid"],["p_operation","uuid"],["p_expected","jsonb"],["p_reason","text"]),
 municipal_governance_credential_queue_service:S(["p_actor","uuid"],["p_municipio","uuid"]),
 municipal_governance_begin_reissue_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_request","uuid"],["p_operation","uuid"]),
 municipal_governance_finish_reissue_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_request","uuid"],["p_operation","uuid"]),
 municipal_governance_approve_delegate_begin_service:S(["p_request","uuid"],["p_actor","uuid"],["p_municipio","uuid"]),
 municipal_governance_approve_delegate_finish_service:S(["p_request","uuid"],["p_actor","uuid"],["p_municipio","uuid"],["p_auth_user","uuid"]),

 municipal_governance_get_my_context:S(),municipal_governance_first_access_status:S(),g01_fixture_effective_acs_tasks:S(),municipal_user_has_task:S(["p_task_id","text"]),municipal_governance_get_audit_context:S(),municipal_governance_is_admin:S(),municipal_governance_list_users_v2:R(),municipal_governance_list_roles:R(),municipal_governance_list_org_units:R(),municipal_governance_list_pending_invite_requests_v2:R(),municipal_governance_list_assignment_scopes:R(),municipal_governance_list_internal_notices:R(),municipal_governance_list_task_catalog_v2:R(["p_module_id","text"]),municipal_governance_list_effective_access:R(),municipal_governance_list_audit:R(["p_search","text"]),municipal_governance_validate_assignment:S(["p_role_id","text"],["p_module_ids","text[]"]),municipal_governance_acs_diagnose:S(["p_assignment_id","uuid"]),municipal_governance_scoped_task_context:S(["p_module_id","text"]),
 municipal_governance_prepare_provision_service:S(["p_request","uuid"],["p_actor","uuid"],["p_municipio","uuid"],["p_email","text"],["p_mode","text"],["p_name","text"],["p_profile","text"],["p_secretariat_ids","text[]"],["p_module_ids","text[]"],["p_org_unit_id","text"],["p_role_id","text"],["p_task_ids","text[]"]),
 municipal_governance_finalize_provision_service:S(["p_request","uuid"],["p_auth_user_id","uuid"],["p_name","text"],["p_profile","text"],["p_secretariat_ids","text[]"],["p_module_ids","text[]"],["p_org_unit_id","text"],["p_role_id","text"],["p_task_ids","text[]"]),
 municipal_governance_account_only_supported:S(),
 municipal_governance_prepare_account_only_service:S(["p_request","uuid"],["p_actor","uuid"],["p_municipio","uuid"],["p_email","text"],["p_mode","text"],["p_name","text"],["p_reason","text"]),
 municipal_governance_finalize_account_only_service:S(["p_request","uuid"],["p_auth_user_id","uuid"]),
 municipal_governance_recover_provision_service:S(["p_actor","uuid"],["p_municipio","uuid"],["p_request","uuid"]),
 municipal_governance_release_provision_service:S(["p_request","uuid"]),municipal_governance_begin_first_access_service:S(["p_auth_user_id","uuid"],["p_session_id","text"],["p_operation_id","uuid"]),municipal_governance_finish_first_access_service:S(["p_auth_user_id","uuid"],["p_operation_id","uuid"],["p_nome","text"],["p_telefone","text"]),
 municipal_governance_mia_save_assignment:S(["p_assignment_id","uuid"],["p_user_id","int"],["p_org_unit_id","text"],["p_role_id","text"],["p_module_ids","text[]"],["p_active","bool"],["p_valid_from","date"],["p_valid_until","date"],["p_justification","text"],["p_task_ids","text[]"],["p_expected_assignments","jsonb"]),
 municipal_governance_mia_delegable_modules:R(),municipal_governance_mia_scope_context:S(["p_assignment_id","uuid"]),
 municipal_governance_mia_scope_destination_options:R(["p_org_unit_id","text"],["p_module_ids","text[]"]),
 municipal_governance_mia_save_scopes:S(["p_assignment_id","uuid"],["p_scopes","jsonb"],["p_expected_scopes","jsonb"],["p_expected_assignment","jsonb"],["p_justification","text"]),
 municipal_governance_save_assignment_scope:S(["p_assignment_id","uuid"],["p_scope_type","text"],["p_scope_key","text"],["p_justification","text"]),
 municipal_governance_delete_assignment_scope:S(["p_assignment_id","uuid"],["p_scope_type","text"],["p_scope_key","text"],["p_justification","text"]),
 municipal_governance_mia_save_scoped_tasks:S(["p_assignment_id","uuid"],["p_module_id","text"],["p_task_ids","text[]"],["p_justification","text"],["p_expected_task_ids","text[]"])
}
