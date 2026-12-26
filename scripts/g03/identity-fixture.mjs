// Local synthetic schema additions only; real historical procedures extracted unchanged.
// The missing legacy once body is intentionally NOT emulated as success.
import {readFile} from "node:fs/promises";
import {applyExistingServiceBridges} from "../territorio-fase1/governance-service-bridge-fixtures.mjs";
const dir=new URL("../../supabase/migrations/",import.meta.url);
const get=(name)=>readFile(new URL(name,dir),"utf8");
function extract(sql,name){
 const start=sql.search(new RegExp("CREATE (?:OR REPLACE )?FUNCTION "+name.replaceAll(".","\\.")+"\\("));
 if(start<0)throw Error("missing "+name);const rest=sql.slice(start),tag=rest.match(/\bAS\s+(\$[\w]*\$)/i)?.[1];if(!tag)throw Error("no tag "+name);const a=rest.indexOf(tag),b=rest.indexOf(tag,a+tag.length);
 return rest.slice(0,b+tag.length)+";";
}
export async function setupIdentityFixture(db){
 await db.exec(`
 ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS desativado_em timestamptz, ADD COLUMN IF NOT EXISTS reativado_em timestamptz;
 ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
 UPDATE auth.users SET email_confirmed_at=now() WHERE invited_at IS NULL;
 INSERT INTO vinculos_acesso_municipais(municipio_id,user_id,role,ativo) SELECT tenant,id,'governance_member',true FROM usuarios WHERE tenant IS NOT NULL ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS municipal_user_modules(user_id int,module_id text);
 CREATE TABLE IF NOT EXISTS municipal_user_secretariats(user_id int,secretariat_id text);
 ALTER TABLE municipal_secretariats ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
 CREATE TABLE IF NOT EXISTS municipal_secretariat_modules(secretariat_id text,module_id text);
 ALTER TABLE municipal_user_invite_requests ADD COLUMN governance_municipio_id uuid,ADD COLUMN requested_by uuid,ADD COLUMN invited_user_id integer,ADD COLUMN invited_auth_user_id uuid,ADD COLUMN reviewed_by uuid,ADD COLUMN reviewed_at timestamptz,ADD COLUMN review_note text,ADD COLUMN assignment_ids uuid[],ADD COLUMN failure_reason text;
 CREATE TABLE municipal_user_invite_request_access(request_id uuid,module_id text,org_unit_id text,role_id text,valid_until date);
 CREATE TABLE municipal_user_invite_request_tasks(request_id uuid,task_id text,active bool,PRIMARY KEY(request_id,task_id));
 UPDATE municipal_user_invite_requests SET requested_by='00000000-0000-4000-8000-000000000006',governance_municipio_id='00000000-0000-4000-8000-000000000050';
 -- Explicit synthetic grantability projection because base migration body is not present.
 CREATE FUNCTION public.municipal_module_access_role_grantable(p_module text,p_role text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT public.municipal_role_module_compatible(p_role,p_module) AND EXISTS(SELECT 1 FROM public.municipal_modules WHERE id=p_module AND is_ready) AND EXISTS(SELECT 1 FROM public.municipal_roles WHERE id=p_role AND is_active)$$;
 -- Missing historical private implementation must fail, never simulated as PASS.
 CREATE FUNCTION public.municipal_governance_review_invite_request_once(uuid,text) RETURNS jsonb LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'Contrato legado ausente da base sintética' USING ERRCODE='0A000'; END$$;
 INSERT INTO municipal_user_invite_requests(id,invitee_name,invitee_email,status,requested_by,governance_municipio_id) VALUES
 ('30000000-0000-4000-8000-000000000001','Elisa Teste','elisa@example.invalid','PENDING_ADMIN_APPROVAL','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000050'),
 ('30000000-0000-4000-8000-000000000002','Fora Teste','fora@example.invalid','PENDING_ADMIN_APPROVAL','00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000051');
 INSERT INTO municipal_user_invite_request_access(request_id,module_id,org_unit_id,role_id) VALUES
 ('30000000-0000-4000-8000-000000000001','census','ubs-centro','ACS'),
 ('30000000-0000-4000-8000-000000000002','census','ubs-norte','ACS');
 INSERT INTO municipal_user_invite_request_tasks VALUES
 ('30000000-0000-4000-8000-000000000001','acs.visita.agendar',true),('30000000-0000-4000-8000-000000000001','acs.visita.registrar',true);
 `);
 const latest=await get("20261225122254_governanca_disponibilidade_modulos.sql");
 await db.exec(extract(latest,"public.municipal_governance_set_user_active"));
 const request=await get("20261225113802_governanca_solicitacao_previa.sql");
 for(const name of ["app_private.governance_invite_municipio","app_private.governance_invite_manage_units","app_private.governance_invite_can_request","app_private.governance_assert_invite_admin","app_private.governance_approve_delegate_begin","app_private.governance_approve_delegate_finish","app_private.governance_delegate_provision_sync","public.municipal_governance_approve_delegate_begin_service","public.municipal_governance_approve_delegate_finish_service","public.municipal_governance_review_invite_request","public.municipal_governance_update_invite_request_tasks"])await db.exec(extract(request,name));
 await db.exec("CREATE TRIGGER governance_delegate_provision_sync AFTER UPDATE OF finalized_at OR DELETE ON app_private.governance_provision_requests FOR EACH ROW EXECUTE FUNCTION app_private.governance_delegate_provision_sync();");
 await db.exec("DROP FUNCTION public.municipal_governance_list_pending_invite_requests_v2();");
 await db.exec(extract(request,"public.municipal_governance_list_pending_invite_requests_v2"));
 await db.exec("GRANT EXECUTE ON FUNCTION app_private.governance_approve_delegate_begin(uuid,uuid,uuid),app_private.governance_approve_delegate_finish(uuid,uuid,uuid,uuid) TO service_role;");
 await applyExistingServiceBridges(db);
 await db.exec(await get("20261226222001_g03_identity_queue.sql"));
}
