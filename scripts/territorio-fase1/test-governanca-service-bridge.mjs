import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
// Minimal structural contracts measured from published signatures. This suite
// tests name-binding, role execution and the complete migration; the business
// fixtures separately execute the actual private implementations.
const contracts=[
  {
    "wrapper": "municipal_governance_approve_delegate_begin_service(uuid,uuid,uuid)",
    "helper": "app_private.governance_approve_delegate_begin(uuid,uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_approve_delegate_begin(p_request uuid, p_actor uuid, p_municipio uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_approve_delegate_begin_service(p_request uuid, p_actor uuid, p_municipio uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_approve_delegate_begin(p_request,p_actor,p_municipio) $function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_approve_delegate_finish_service(uuid,uuid,uuid,uuid)",
    "helper": "app_private.governance_approve_delegate_finish(uuid,uuid,uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_approve_delegate_finish(p_request uuid, p_actor uuid, p_municipio uuid, p_auth_user uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_approve_delegate_finish_service(p_request uuid, p_actor uuid, p_municipio uuid, p_auth_user uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_approve_delegate_finish(p_request,p_actor,p_municipio,p_auth_user) $function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_begin_first_access_service(uuid,text,uuid)",
    "helper": "app_private.governance_begin_first_access(uuid,text,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_begin_first_access(p_user uuid, p_session text, p_operation uuid)\n RETURNS void\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT NULL::void$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_begin_first_access_service(p_auth_user_id uuid, p_session_id text, p_operation_id uuid)\n RETURNS void\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$\n SELECT app_private.governance_begin_first_access(p_auth_user_id,p_session_id,p_operation_id)\n$function$;",
    "args": "NULL::uuid,NULL::text,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_begin_reissue_service(uuid,uuid,uuid,uuid)",
    "helper": "app_private.governance_begin_reissue(uuid,uuid,uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_begin_reissue(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_begin_reissue_service(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_begin_reissue(p_actor,p_municipio,p_request,p_operation) $function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_credential_queue_service(uuid,uuid)",
    "helper": "app_private.governance_credential_queue(uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_credential_queue(p_actor uuid, p_municipio uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_credential_queue_service(p_actor uuid, p_municipio uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_credential_queue(p_actor,p_municipio) $function$;",
    "args": "NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_finalize_provision_service(uuid,uuid,text,text,text[],text[],text,text,text[])",
    "helper": "app_private.governance_finalize_provision(uuid,uuid,text,text,text[],text[],text,text,text[],uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_finalize_provision(p_request uuid, p_auth_user_id uuid, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[], p_recovery_actor uuid DEFAULT NULL::uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_finalize_provision_service(p_request uuid, p_auth_user_id uuid, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[])\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$\n SELECT app_private.governance_finalize_provision(p_request,p_auth_user_id,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids)\n$function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::text[],NULL::text[],NULL::text,NULL::text,NULL::text[]"
  },
  {
    "wrapper": "municipal_governance_finish_first_access_service(uuid,uuid,text,text)",
    "helper": "app_private.governance_finish_first_access(uuid,uuid,text,text)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_finish_first_access(p_user uuid, p_operation uuid, p_nome text, p_telefone text)\n RETURNS void\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT NULL::void$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_finish_first_access_service(p_auth_user_id uuid, p_operation_id uuid, p_nome text, p_telefone text)\n RETURNS void\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$\n SELECT app_private.governance_finish_first_access(p_auth_user_id,p_operation_id,p_nome,p_telefone)\n$function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::text,NULL::text"
  },
  {
    "wrapper": "municipal_governance_finish_reissue_service(uuid,uuid,uuid,uuid)",
    "helper": "app_private.governance_finish_reissue(uuid,uuid,uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_finish_reissue(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_finish_reissue_service(p_actor uuid, p_municipio uuid, p_request uuid, p_operation uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_finish_reissue(p_actor,p_municipio,p_request,p_operation) $function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_prepare_provision_service(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[])",
    "helper": "app_private.governance_prepare_provision(uuid,uuid,uuid,text,text,text,text,text[],text[],text,text,text[])",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_prepare_provision(p_request uuid, p_actor uuid, p_municipio uuid, p_email text, p_mode text, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[])\n RETURNS void\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT NULL::void$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_prepare_provision_service(p_request uuid, p_actor uuid, p_municipio uuid, p_email text, p_mode text, p_name text, p_profile text, p_secretariat_ids text[], p_module_ids text[], p_org_unit_id text, p_role_id text, p_task_ids text[])\n RETURNS void\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$\n SELECT app_private.governance_prepare_provision(p_request,p_actor,p_municipio,p_email,p_mode,p_name,p_profile,p_secretariat_ids,p_module_ids,p_org_unit_id,p_role_id,p_task_ids)\n$function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::text,NULL::text,NULL::text[],NULL::text[],NULL::text,NULL::text,NULL::text[]"
  },
  {
    "wrapper": "municipal_governance_recover_provision_service(uuid,uuid,uuid)",
    "helper": "app_private.governance_recover_provision(uuid,uuid,uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_recover_provision(p_actor uuid, p_municipio uuid, p_request uuid)\n RETURNS jsonb\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT '{\"fixture\":true}'::jsonb$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_recover_provision_service(p_actor uuid, p_municipio uuid, p_request uuid)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$ SELECT app_private.governance_recover_provision(p_actor,p_municipio,p_request) $function$;",
    "args": "NULL::uuid,NULL::uuid,NULL::uuid"
  },
  {
    "wrapper": "municipal_governance_release_provision_service(uuid)",
    "helper": "app_private.governance_release_provision(uuid)",
    "innerSQL": "CREATE OR REPLACE FUNCTION app_private.governance_release_provision(p_request uuid)\n RETURNS boolean\nLANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT true$$;",
    "oldSQL": "CREATE OR REPLACE FUNCTION public.municipal_governance_release_provision_service(p_request uuid)\n RETURNS boolean\n LANGUAGE sql\n SET search_path TO 'pg_catalog'\nAS $function$\n SELECT app_private.governance_release_provision(p_request)\n$function$;",
    "args": "NULL::uuid"
  }
];
const db=new PGlite();let count=0;
const pass=label=>{console.log("PASS",label);count++};
const deny=async(sql,contains)=>assert.rejects(db.query(sql),e=>e.code==="42501"&&(!contains||e.message.includes(contains)));
try{
 await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA app_private; GRANT USAGE ON SCHEMA app_private TO authenticated; REVOKE ALL ON SCHEMA app_private FROM PUBLIC,anon,service_role;");
 for(const c of contracts){
  await db.exec(c.innerSQL+"\n"+c.oldSQL);
  await db.exec(`REVOKE ALL ON FUNCTION ${c.helper},public.${c.wrapper} FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION ${c.helper},public.${c.wrapper} TO service_role;`);
 }
 const call=c=>"SELECT public."+c.wrapper.split("(")[0]+"("+c.args+")";
 await db.exec("SET ROLE service_role");
 for(const c of contracts){await deny(call(c),"schema app_private");pass("antes: "+c.wrapper+" reproduz falta de USAGE")}
 await db.exec("RESET ROLE");
 await db.exec(await readFile(new URL("../../supabase/migrations/20261225122259_governanca_service_rpc_bindings.sql",import.meta.url),"utf8"));
 await db.exec("SET ROLE service_role");
 assert.equal((await db.query("SELECT has_schema_privilege(current_user,'app_private','USAGE') ok")).rows[0].ok,false);pass("funciona sem ampliar USAGE");
 for(const c of contracts){await db.query(call(c));pass("depois: "+c.wrapper+" alcança helper")}
 await deny("SELECT app_private.governance_credential_queue(NULL::uuid,NULL::uuid)","schema app_private");pass("acesso direto ao schema continua negado");
 for(const role of ["anon","authenticated"]){
  await db.exec("RESET ROLE;SET ROLE "+role);
  for(const c of contracts){await deny(call(c));pass(role+" não executa "+c.wrapper)}
 }
 await db.exec("RESET ROLE; REVOKE EXECUTE ON FUNCTION app_private.governance_credential_queue(uuid,uuid) FROM service_role; SET ROLE service_role");
 await deny("SELECT public.municipal_governance_credential_queue_service(NULL::uuid,NULL::uuid)");pass("wrapper respeita EXECUTE no helper, não eleva papel");
 console.log("PASS_TOTAL",count);
}finally{await db.close()}
