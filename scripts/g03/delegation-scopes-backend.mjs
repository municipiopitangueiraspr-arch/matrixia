import assert from "node:assert/strict";
import {writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {setup,uid} from "../g01/db.mjs";
const base={p_assignment_id:null,p_user_id:2,p_org_unit_id:"ubs-centro",p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Date().toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"}),p_valid_until:null,p_justification:"Fixture G03",p_task_ids:["acs.visita.agendar","acs.cadastro.familia_pessoa"],p_expected_assignments:[]};
const ok=r=>{assert.equal(r.error,null,JSON.stringify(r.error));return r.data;}, denied=(r,code="42501")=>assert.equal(r.error?.code,code,JSON.stringify(r));
const run=(f,n,args={},actor=1)=>f.run(actor,n,args);
const seed=(f,overrides={})=>run(f,"municipal_governance_mia_save_assignment",{...base,...overrides}).then(ok);
const scope=(f,id,actor=1)=>run(f,"municipal_governance_mia_scope_context",{p_assignment_id:id},actor).then(ok);
const plain=rows=>rows.map(x=>({scope_type:x.scope_type,scope_key:x.scope_key}));
const saveArgs=(ctx,wanted,extra={})=>({p_assignment_id:ctx.assignment_id,p_scopes:wanted,p_expected_scopes:plain(ctx.scopes),p_expected_assignment:ctx.assignment_signature,p_justification:"Revisão G03",...extra});
const save=(f,ctx,wanted,extra={},actor=1)=>run(f,"municipal_governance_mia_save_scopes",saveArgs(ctx,wanted,extra),actor);
const count=(f,id)=>f.db.query("SELECT count(*)::int n FROM municipal_access_audit WHERE assignment_id=$1",[id]).then(x=>x.rows[0].n);
const tasks=async(f,id)=> (await f.db.query("SELECT task_id FROM municipal_assignment_tasks WHERE assignment_id=$1 AND active ORDER BY task_id",[id])).rows.map(x=>x.task_id);
const manager="10000000-0000-4000-8000-000000000006",operator="10000000-0000-4000-8000-000000000007";
const acs=(f,id,ids,original,actor=6,module="census")=>run(f,"municipal_governance_mia_save_scoped_tasks",{p_assignment_id:id,p_module_id:module,p_task_ids:ids,p_expected_task_ids:original,p_justification:"Delegação G03"},actor);
const unit={scope_type:"ORG_UNIT",scope_key:"ubs-centro"},module={scope_type:"MODULE",scope_key:"census"};
const cases={
 "L04-01":async f=>{
  const id=await seed(f);
  await f.db.query("INSERT INTO municipal_assignment_modules VALUES($1,'compras'),($1,'biblioteca'),($2,'biblioteca')",[manager,operator]);
  await f.db.exec("UPDATE municipal_modules SET is_ready=true WHERE id='biblioteca'; INSERT INTO municipal_module_tasks VALUES('lib.consultar','biblioteca','Consultar acervo','','JORNADA',NULL,true,5)");
  await f.db.query("INSERT INTO municipal_assignment_tasks(assignment_id,task_id,active,valid_from) VALUES($1,'lib.consultar',true,current_date)",[operator]);
  const ms=ok(await run(f,"municipal_governance_mia_delegable_modules",{},6));assert.deepEqual(ms.map(x=>x.id).sort(),["biblioteca","census","compras"]);
  ok(await acs(f,id,["acs.visita.agendar"],["acs.cadastro.familia_pessoa","acs.visita.agendar"]));
  ok(await acs(f,operator,["compras.consultar"],[],6,"compras"));
  assert.deepEqual(await tasks(f,operator),["compras.consultar","lib.consultar"]);
  assert.deepEqual(await tasks(f,id),["acs.visita.agendar"]);
 },
 "L04-02":async f=>{await f.db.query("INSERT INTO municipal_assignment_modules VALUES($1,'biblioteca')",[manager]);await f.db.exec("UPDATE municipal_modules SET is_ready=true WHERE id='biblioteca'");const c=ok(await run(f,"municipal_governance_scoped_task_context",{p_module_id:"biblioteca"},6));assert.deepEqual(c.catalog,[]);const id=await seed(f);denied(await acs(f,id,["compras.consultar"],["acs.cadastro.familia_pessoa","acs.visita.agendar"]),"23514");assert.equal(await count(f,id),1);},
 "L04-03":async f=>{const id=await seed(f,{p_user_id:3,p_org_unit_id:"ubs-norte"});const c=ok(await run(f,"municipal_governance_scoped_task_context",{p_module_id:"census"},6));assert.ok(!c.assignments.some(a=>a.id===id));denied(await acs(f,id,[],["acs.cadastro.familia_pessoa","acs.visita.agendar"]));assert.deepEqual(ok(await run(f,"municipal_governance_mia_delegable_modules",{},7)),[]);assert.equal(await count(f,id),1);},
 "L04-04":async f=>{const id=await seed(f);await run(f,"municipal_governance_scoped_task_context",{p_module_id:"census"},6).then(ok);assert.equal(await count(f,id),1);assert.deepEqual(await tasks(f,id),["acs.cadastro.familia_pessoa","acs.visita.agendar"]);},
 "L04-05":async f=>{const id=await seed(f);await f.db.query("UPDATE municipal_user_assignments SET active=false WHERE id=$1",[manager]);denied(await acs(f,id,[],["acs.cadastro.familia_pessoa","acs.visita.agendar"]));assert.deepEqual(ok(await run(f,"municipal_governance_mia_delegable_modules",{},6)),[]);assert.equal(await count(f,id),1);},
 "L04-06":async f=>{const id=await seed(f);const old=["acs.cadastro.familia_pessoa","acs.visita.agendar"];const results=await Promise.all([acs(f,id,["acs.visita.agendar"],old),acs(f,id,["acs.visita.agendar"],old)]);assert.equal(results.filter(r=>!r.error).length,1);assert.equal(results.filter(r=>r.error?.code==="40001").length,1);assert.equal(await count(f,id),2);},
 "L05-01":async f=>{const id=await seed(f);let c=await scope(f,id);assert.equal(c.acs_diagnosis.microarea,"Microárea teste");c=ok(await save(f,c,[unit]));assert.deepEqual(plain(c.scopes),[unit]);c=ok(await save(f,c,[module]));assert.deepEqual(plain(c.scopes),[module]);c=ok(await save(f,c,[]));assert.deepEqual(c.scopes,[]);assert.deepEqual(await tasks(f,id),["acs.cadastro.familia_pessoa","acs.visita.agendar"]);assert.deepEqual(c.acs_diagnosis.task_ids,["acs.cadastro.familia_pessoa","acs.visita.agendar"]);},
 "L05-02":async f=>{const id=await seed(f);const c=await scope(f,id);denied(await save(f,c,[unit,unit]),"23514");denied(await save(f,c,[unit],{p_justification:""}),"22023");assert.equal(await count(f,id),1);},
 "L05-03":async f=>{const id=await seed(f);const c=await scope(f,id);assert.ok(!c.options.some(s=>s.scope_key==="ubs-norte"));denied(await save(f,c,[{scope_type:"ORG_UNIT",scope_key:"ubs-norte"}]));denied(await save(f,c,[unit],{},6));denied(await run(f,"municipal_governance_mia_scope_context",{p_assignment_id:id},8));assert.equal(await count(f,id),1);},
 "L05-04":async f=>{const id=await seed(f);const before=await scope(f,id);assert.deepEqual(before.scopes,[]);assert.equal(await count(f,id),1);},
 "L05-05":async f=>{const id=await seed(f);let c=ok(await save(f,await scope(f,id),[unit]));await f.db.exec("ALTER TABLE municipal_assignment_scopes ADD CONSTRAINT fixture_scope_failure CHECK(scope_type<>'MODULE')");denied(await save(f,c,[module]),"23514");assert.deepEqual(plain((await scope(f,id)).scopes),[unit]);assert.equal(await count(f,id),2);},
 "L05-06":async f=>{const id=await seed(f);const other=await seed(f,{p_user_id:3,p_org_unit_id:"ubs-norte"});const c=await scope(f,id);ok(await save(f,c,[unit]));denied(await save(f,c,[module]),"40001");const fresh=await scope(f,id);ok(await save(f,fresh,[unit]));assert.equal(await count(f,id),2);assert.deepEqual((await scope(f,other)).scopes,[]);},
 "L05-07":async f=>{const id=await seed(f);ok(await run(f,"municipal_governance_save_assignment_scope",{p_assignment_id:id,p_scope_type:"CUSTOM",p_scope_key:"legacy-test",p_justification:"Histórico sintético"}));const c=await scope(f,id);assert.equal(c.scopes[0].supported,false);denied(await save(f,c,[]));assert.deepEqual(plain((await scope(f,id)).scopes),[{scope_type:"CUSTOM",scope_key:"legacy-test"}]);},
 "L05-08":async f=>{const id=await seed(f);const c=await scope(f,id);ok(await run(f,"municipal_governance_save_assignment_scope",{p_assignment_id:id,p_scope_type:"ORG_UNIT",p_scope_key:"ubs-centro",p_justification:"Retaguarda sintética"}));denied(await save(f,c,[module]),"40001");assert.equal(await count(f,id),2);},
};
const records=[];
for(const [id,test] of Object.entries(cases)){let f;try{f=await setup();await test(f);records.push({id,mode:"PGlite synthetic SQL",status:"PASSOU"});console.log("PASS",id);}catch(e){records.push({id,mode:"PGlite synthetic SQL",status:"FALHOU",error:String(e.message)});console.log("FAIL",id,e.message);}finally{await f?.db.close();}}
const out=path.resolve(process.env.G03_SCOPE_DB_OUT||"../g03-scope-db-results.json");await mkdir(path.dirname(out),{recursive:true});await writeFile(out,JSON.stringify(records,null,2));console.log("PASS_TOTAL",records.filter(x=>x.status==="PASSOU").length,"FAIL",records.filter(x=>x.status==="FALHOU").length);
process.exitCode=records.some(x=>x.status==="FALHOU")?1:0;
