import assert from "node:assert/strict";
import {setup} from "./db.mjs";
import {handleEdge} from "./edge.mjs";
const f=await setup();
try{
 const body={nome:"Bia Teste",email:"bia@example.invalid",perfil_municipal:"ADMINISTRATIVO",role_id:"ACS",org_unit_id:"ubs-centro",assignment_module_ids:["census"],assignment_task_ids:["acs.visita.agendar"],secretariat_ids:[],module_ids:["census"],creation_mode:"CONVITE"};
 const p=await handleEdge(f,1,"invite-municipal-user",body);console.log("invite",p.status,p.data);assert.equal(p.status,200);assert.equal(p.data.ok,true);assert.equal(f.mail.length,1);
 const actor=p.data.user_id;const prior=await f.run(actor,"municipal_governance_first_access_status");assert.equal(prior.data.status,"PENDENTE");
 assert.equal((await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})).data,false);
 const r=await handleEdge(f,actor,"governance-first-access",{nome:"Bia Teste",telefone:"",nova_senha:"FixtureA123456!"});console.log("first access",r.status,r.data);assert.equal(r.status,200);
 assert.equal((await f.run(actor,"municipal_governance_first_access_status")).data.status,"NOVA_SESSAO");
 await f.newSession(actor);
 assert.equal((await f.run(actor,"municipal_governance_first_access_status")).data.status,"LIBERADO");
 assert.equal((await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})).data,true);
 assert.equal((await f.run(actor,"municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})).data,false);
 const duplicate=await handleEdge(f,1,"invite-municipal-user",body);assert.equal(duplicate.status,409);assert.equal(f.mail.length,1);
 const blocked=await handleEdge(f,6,"invite-municipal-user",{...body,email:"secretary@example.invalid"});assert.equal(blocked.status,403);
 assert.equal((await f.db.query("SELECT count(*)::int n FROM usuarios WHERE email='bia@example.invalid'")).rows[0].n,1);
 console.log("PASS Bia: actual Edge code, fixture Auth/email, real provisioning + first-access migrations, fresh session, task-only grant; duplicate and secretary blocked.");
}finally{await f.db.close()}
