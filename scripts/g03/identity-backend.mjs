// Additional local SQL/Edge cases beyond the 18 browser combinations.
// No real SMTP/Auth/network, no direct remote requests.
import assert from "node:assert/strict";
import {setup,uid} from "../g01/db.mjs";
import {handleEdge} from "../g01/edge.mjs";
const cases=[];
async function run(id,work){const f=await setup({accountOnly:true,g03Identity:true});try{await work(f);cases.push({id,status:"PASSOU"});console.log("PASS",id)}catch(e){cases.push({id,status:"FALHOU",error:e.message});console.log("FAIL",id,e.message);}finally{await f.db.close()}}
const good=r=>{assert.equal(r.error,null);return r.data};
const count=async(f,sql,args=[])=>Number(Object.values((await f.db.query(sql,args)).rows[0])[0]);
const requestId="30000000-0000-4000-8000-000000000001";
const review=async(f,id=requestId)=>good(await f.run(1,"municipal_g03_request_review",{p_request_id:id}));
const send=async(f,q)=>handleEdge(f,1,"invite-municipal-user",{action:"approve_delegate",request_id:q.id,expected:q.token,reason:"Teste sintético"});
await run("IDB-01: último administrador e permissões de serviço",async f=>{
 const a=good(await f.run(1,"municipal_g03_identity_review",{p_user_id:1}));
 assert.equal((await f.run(1,"municipal_g03_set_user_active",{p_user_id:1,p_active:false,p_expected:a.token,p_reason:"Teste"})).error.code,"42501");
 const perms=(await f.db.query("SELECT has_function_privilege('anon','public.municipal_g03_identity_review(integer)','execute') anon_read,has_function_privilege('authenticated','public.municipal_g03_credential_status_service(uuid,uuid,integer)','execute') auth_service,has_function_privilege('service_role','public.municipal_g03_credential_status_service(uuid,uuid,integer)','execute') sr_service,has_schema_privilege('service_role','app_private','usage') sr_schema")).rows[0];
 assert.deepEqual(perms,{anon_read:false,auth_service:false,sr_service:true,sr_schema:false});
});
await run("IDB-02: estado antigo e sessão suspensa",async f=>{
 const a=good(await f.run(1,"municipal_g03_identity_review",{p_user_id:2}));
 await f.db.query("UPDATE usuarios SET nome='Ana Mudou',updated_at=clock_timestamp() WHERE id=2");
 assert.equal((await f.run(1,"municipal_g03_set_user_active",{p_user_id:2,p_active:false,p_expected:a.token,p_reason:"Teste"})).error.code,"40001");
 const b=good(await f.run(1,"municipal_g03_identity_review",{p_user_id:2}));
 good(await f.run(1,"municipal_g03_set_user_active",{p_user_id:2,p_active:false,p_expected:b.token,p_reason:"Teste"}));
 assert.equal(good(await f.run(2,"municipal_governance_first_access_status")).status,"BLOQUEADO");
 const c=good(await f.run(1,"municipal_g03_identity_review",{p_user_id:2}));
 good(await f.run(1,"municipal_g03_set_user_active",{p_user_id:2,p_active:true,p_expected:c.token,p_reason:"Teste"}));
 assert.equal(good(await f.run(2,"municipal_governance_first_access_status")).status,"NOVA_SESSAO");
 await f.newSession(2);assert.equal(good(await f.run(2,"municipal_governance_first_access_status")).status,"LIBERADO");
});
await run("IDB-03: recuperação da conta ativa sem criar convite",async f=>{
 const e=await handleEdge(f,1,"invite-municipal-user",{action:"g03_credential_status",user_id:2});assert.equal(e.data.state,"ACTIVE");assert.equal(e.data.can_recover,true);
 const r=await handleEdge(f,1,"invite-municipal-user",{action:"g03_recover_access",user_id:2,expected:e.data.token,reason:"Teste"});
 assert.equal(r.status,200);assert.equal(r.data.accepted,true);assert.equal(r.data.delivery_confirmed,false);assert.equal(f.mail.length,1);assert.equal(f.mail[0].kind,"local-recovery");
 const repeat=await handleEdge(f,1,"invite-municipal-user",{action:"g03_recover_access",user_id:2,expected:e.data.token,reason:"Teste"});assert.ok(repeat.status>=400);assert.equal(f.mail.length,1);
});
await run("IDB-04: aprovação parcialmente provisionada não concluída; reenvio bloqueado",async f=>{
 const q=await review(f);await f.db.exec("ALTER TABLE municipal_user_assignments ADD CONSTRAINT g03_fail_assignment CHECK(user_id<9) NOT VALID");
 const failed=await send(f,q);assert.equal(failed.status,202);assert.equal(failed.data.registration_pending,true);
 const later=await review(f);assert.equal(later.status,"SENDING");assert.equal(f.mail.length,1);
 assert.equal(await count(f,"SELECT count(*) FROM usuarios WHERE email='elisa@example.invalid'"),1);
 assert.equal(await count(f,"SELECT count(*) FROM municipal_user_assignments WHERE user_id=9"),0);
 const again=await send(f,q);assert.ok(again.status>=400);assert.equal(f.mail.length,1);
});
await run("IDB-05: catálogo alterado invalida revisão",async f=>{
 const q=await review(f);await f.db.query("UPDATE municipal_module_tasks SET is_active=false WHERE id='acs.visita.agendar'");
 const r=await send(f,q);assert.ok(r.status>=400);assert.equal(f.mail.length,0);
 const after=await review(f);assert.equal(after.status,"PENDING_ADMIN_APPROVAL");assert.notEqual(after.token,q.token);assert.equal(after.tasks.find(t=>t.id==="acs.visita.agendar").valid,false);
});
await run("IDB-06: reserva dupla de revisão de pedido",async f=>{
 const q=await review(f);
 const [a,b]=await Promise.all([send(f,q),send(f,q)]);
 assert.equal([a,b].filter(x=>x.status===200).length,1);
 assert.equal(f.mail.length,1);assert.equal((await review(f)).status,"APPROVED");
 assert.equal(await count(f,"SELECT count(*) FROM usuarios WHERE email='elisa@example.invalid'"),1);
});
const n=cases.filter(x=>x.status==="PASSOU").length;console.log(JSON.stringify(cases));console.log("PASS_TOTAL",n);if(n!==cases.length)process.exitCode=1;
