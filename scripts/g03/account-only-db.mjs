import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {setup,uid} from "../g01/db.mjs";
import {handleEdge} from "../g01/edge.mjs";

const body={nome:"Pessoa L08",email:"pessoa-l08@example.invalid",perfil_municipal:"ADMINISTRATIVO",assignment_mode:"ACCOUNT_ONLY",role_id:"",org_unit_id:"",assignment_module_ids:[],assignment_task_ids:[],secretariat_ids:[],module_ids:[],creation_mode:"CONVITE",justification:"Homologação sintética L08"};
const invite=(f,actor=1,patch={})=>handleEdge(f,actor,"invite-municipal-user",{...body,...patch});
const first=(f,actor)=>handleEdge(f,actor,"governance-first-access",{nome:"Pessoa L08",telefone:"",nova_senha:"FixtureA123456!"});
const sql=async(f,q,params=[])=>{await f.db.exec("RESET ROLE");return (await f.db.query(q,params)).rows;};
const count=async(f,table,predicate="true",params=[])=>Number((await sql(f,"SELECT count(*)::int AS n FROM "+table+" WHERE "+predicate,params))[0].n);
const noEffect=async(f)=>{assert.equal(f.mail.length,0);assert.equal(await count(f,"public.usuarios","id>8"),0);assert.equal(await count(f,"municipal_access_audit"),0);assert.equal(await count(f,"app_private.governance_provision_requests"),0)};
const noGrants=async(f,id)=>{assert.equal(await count(f,"municipal_user_assignments","user_id=$1",[id]),0);assert.equal(await count(f,"municipal_user_secretariats","user_id=$1",[id]),0);assert.equal(await count(f,"municipal_user_modules","user_id=$1",[id]),0);assert.equal(await count(f,"vinculos_acesso_municipais","user_id=$1 AND role='governance_member'",[id]),1);};
const ok=r=>{assert.equal(r.error,null,JSON.stringify(r.error));return r.data};
const reserve=(f,patch={})=>f.asService("municipal_governance_prepare_account_only_service",{p_request:randomUUID(),p_actor:uid(1),p_municipio:uid(50),p_email:body.email,p_name:body.nome,p_mode:"CONVITE",p_reason:body.justification,...patch});
const tests={
 "L08-01": async f=>{
  assert.equal(ok(await f.run(1,"municipal_governance_account_only_supported")),true);
  const r=await invite(f);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.account_only,true);assert.equal(r.data.assignment_id,null);assert.equal(f.mail.length,1);const actor=r.data.user_id;await noGrants(f,actor);
  assert.equal(ok(await f.run(actor,"municipal_governance_first_access_status")).status,"PENDENTE");
  assert.equal(ok(await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),false);
  assert.equal((await first(f,actor)).status,200);
  assert.equal(ok(await f.run(actor,"municipal_governance_first_access_status")).status,"NOVA_SESSAO");await f.newSession(actor);
  assert.equal(ok(await f.run(actor,"municipal_governance_first_access_status")).status,"LIBERADO");
  assert.equal(ok(await f.run(actor,"municipal_governance_get_my_context")).status,"pending-assignment");
  assert.equal(ok(await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),false);
  assert.equal(ok(await f.run(actor,"municipal_governance_is_admin")),false);
  assert.equal((await f.run(actor,"municipal_governance_list_users_v2")).error?.code,"42501");
  await noGrants(f,actor);assert.equal(await count(f,"municipal_access_audit","target_user_id=$1 AND action='USER_PROVISIONED' AND assignment_id IS NULL AND details->>'account_only'='true'",[actor]),1);
  const r2=await f.run(1,"municipal_governance_mia_save_assignment",{p_assignment_id:null,p_user_id:actor,p_org_unit_id:"ubs-centro",p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Date().toISOString().slice(0,10),p_valid_until:null,p_justification:"Liberação posterior explícita",p_task_ids:["acs.visita.agendar"],p_expected_assignments:[]});
  ok(r2);assert.equal(await count(f,"public.usuarios","id>8"),1);assert.equal(await count(f,"municipal_user_assignments","user_id=$1",[actor]),1);assert.equal(ok(await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),true);assert.equal(ok(await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})),false);assert.equal(f.mail.length,1);
 },
 "L08-02": async f=>{
  for(const patch of [{role_id:"ACS"},{org_unit_id:"ubs-centro"},{assignment_module_ids:["census"]},{module_ids:["compras"]},{assignment_task_ids:["acs.visita.agendar"]},{perfil_municipal:"ADMIN"},{justification:""},{email:"bad@"},{nome:"A"}])assert.equal((await invite(f,1,patch)).status,400);
  await noEffect(f);
  const r=await reserve(f,{p_reason:""});assert.equal(r.error?.code,"22023");await noEffect(f);
 },
 "L08-03": async f=>{
  for(const actor of [6,7,8]){assert.equal((await invite(f,actor)).status,403);assert.equal(ok(await f.run(actor,"municipal_governance_account_only_supported")),false)}
  assert.equal((await reserve(f,{p_actor:uid(6)})).error?.code,"42501");
  for(const role of ["authenticated","anon"]){assert.equal((await sql(f,"SELECT has_function_privilege($1,'public.municipal_governance_prepare_account_only_service(uuid,uuid,uuid,text,text,text,text)','EXECUTE') AS can",[role]))[0].can,false);}
  await noEffect(f);
 },
 "L08-04": async f=>{
  // Cancelled or paused draft never calls Edge. Verify capability and all
  // state unchanged. Actual UI cancel covered by account-only-browser.
  assert.equal(ok(await f.run(1,"municipal_governance_account_only_supported")),true);await noEffect(f);
 },
 "L08-05": async f=>{
  // Real SQL failure injected after local Auth creation; restore invariant,
  // recover after reservation delay, never re-invite.
  await sql(f,"ALTER TABLE vinculos_acesso_municipais ADD CONSTRAINT l08_fail CHECK(user_id<9) NOT VALID");
  const r=await invite(f);assert.equal(r.status,202,JSON.stringify(r.data));assert.equal(r.data.registration_pending,true);assert.equal(f.mail.length,1);
  assert.equal(await count(f,"municipal_user_assignments","user_id>8"),0);assert.equal(await count(f,"municipal_access_audit"),0);
  assert.equal((await first(f,9)).status,409);
  await sql(f,"ALTER TABLE vinculos_acesso_municipais DROP CONSTRAINT l08_fail");
  // Advance reservation age only (does not alter Auth provenance).
  await sql(f,"UPDATE app_private.governance_provision_requests SET created_at=created_at-interval '11 minutes' WHERE id=$1",[r.data.request_id]);
  const recovered=ok(await f.asService("municipal_governance_recover_provision_service",{p_actor:uid(1),p_municipio:uid(50),p_request:r.data.request_id}));
  assert.equal(recovered.action,"CONTA_RECUPERADA");await noGrants(f,recovered.user_id);assert.equal(f.mail.length,1);
  assert.equal((await invite(f)).status,409);assert.equal(f.mail.length,1);
 },
 "L08-06": async f=>{
  // Concurrent calls use distinct Edge handlers; SQL reservation uniqueness
  // verified in a single PGlite db (not separate real PG17 connections).
  const results=await Promise.all([invite(f),invite(f)]);assert.equal(results.filter(r=>r.status===200).length,1);const actor=results.find(r=>r.status===200).data.user_id;
  await noGrants(f,actor);assert.equal(f.mail.length,1);assert.equal(await count(f,"municipal_access_audit"),1);assert.equal(await count(f,"usuarios","id>8"),1);
 },
 "L08-07": async f=>{
  const r=await invite(f,1,{creation_mode:"TEMPORARIA"});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.account_only,true);assert.ok(r.data.temporary_password.length>=32);
  await noGrants(f,r.data.user_id);assert.equal(f.mail.length,0);assert.ok(!JSON.stringify(f.calls).includes(r.data.temporary_password));assert.equal(await count(f,"municipal_access_audit","details::text LIKE '%password%'"),0);assert.ok(r.data.credential_expires_at);
  assert.equal((await first(f,r.data.user_id)).status,200);await f.newSession(r.data.user_id);assert.equal(ok(await f.run(r.data.user_id,"municipal_governance_get_my_context")).status,"pending-assignment");
 },
 "L08-08": async f=>{
  // Legacy/new paths contend on the same reservation and strict effect.
  const r=await reserve(f);assert.equal(r.error,null);
  const joint={...body,assignment_mode:"WITH_ASSIGNMENT",role_id:"ACS",org_unit_id:"ubs-centro",assignment_module_ids:["census"],module_ids:["census"],assignment_task_ids:["acs.visita.agendar"]};
  assert.equal((await handleEdge(f,1,"invite-municipal-user",joint)).status,409);assert.equal(f.mail.length,0);
  assert.equal(await count(f,"municipal_user_assignments","user_id>8"),0);
 },
};
const rows=[];
for(const [id,run] of Object.entries(tests)){let f;try{f=await setup({accountOnly:true});await run(f);rows.push({id,status:"PASSOU",mode:"SQL PGlite + Edge VM, Auth e-mail sintéticos",calls:f.calls});console.log("PASS",id);}catch(e){rows.push({id,status:"FALHOU",mode:"SQL PGlite + Edge VM, Auth e-mail sintéticos",error:e.message});console.error("FAIL",id,e.message);}finally{await f?.db.close();}}
const out=process.env.G03_ACCOUNT_DB_OUT||"../g03-account-evidence";await mkdir(out,{recursive:true});await writeFile(out+"/account-only-db.json",JSON.stringify(rows,null,2));console.log("PASS_TOTAL",rows.filter(r=>r.status==="PASSOU").length);if(rows.some(r=>r.status==="FALHOU"))process.exitCode=1;
