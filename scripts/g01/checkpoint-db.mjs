import {setup} from "./db.mjs";
import assert from "node:assert/strict";
const {db,run,calls}=await setup();
try{
 const initial=await run(1,"municipal_governance_list_users_v2");assert.equal(initial.error,null);assert.equal(initial.data.filter(x=>x.name?.includes("Ana")).length,2);assert.ok(!initial.data.some(x=>x.user_id===8));
 const args={p_assignment_id:null,p_user_id:2,p_org_unit_id:"ubs-centro",p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Date().toISOString().slice(0,10),p_valid_until:null,p_justification:"Teste de laboratório",p_task_ids:["acs.visita.agendar"],p_expected_assignments:[]};
 const r=await run(1,"municipal_governance_mia_save_assignment",args);console.log(r);assert.equal(r.error,null);assert.ok(r.data);
 const access=await run(1,"municipal_governance_list_effective_access",{}, {user_id:2});console.log(access);assert.equal(access.error,null);assert.ok(access.data[0].task_ids.includes("acs.visita.agendar"));assert.ok(!access.data[0].task_ids.includes("acs.cadastro.familia_pessoa"));
 const repeat=await run(1,"municipal_governance_mia_save_assignment",args);assert.equal(repeat.error.code,"40001");
 assert.equal((await run(7,"municipal_governance_list_users_v2")).error.code,"42501");
 assert.equal((await db.query("SELECT count(*)::int n FROM municipal_access_audit WHERE target_user_id=2")).rows[0].n,1);
 console.log("PASS checkpoint: identity, reviewed assignment, real persisted audit/effective access, stale replay denied, operator denied.");
}finally{await db.close()}
