import assert from "node:assert/strict";
import {setup,uid} from "../g01/db.mjs";
const source="20000000-0000-4000-8000-000000000001",independent="20000000-0000-4000-8000-000000000002";
const snapshot=async(f,person=2)=>{const r=await f.run(1,"municipal_governance_mia_transfer_snapshot",{p_user_id:person});assert.equal(r.error,null);return r.data;};
const count=async(f,q)=>{await f.db.exec("RESET ROLE");return Number((await f.db.query(q)).rows[0].n)};
const next=(day,delta)=>{const t=new Date(day+"T12:00:00Z");t.setUTCDate(t.getUTCDate()+delta);return t.toISOString().slice(0,10)};
function body(s,patch={}){return {p_user_id:2,p_source_id:source,p_unit_id:"ubs-centro",p_role_id:"ACS",p_modules:["census"],p_tasks:["acs.visita.agendar"],p_valid_from:s.today,p_valid_until:null,p_scopes:[{scope_type:"ORG_UNIT",scope_key:"ubs-centro"}],p_justification:"Transferência de teste",p_expected:s,...patch};}
const transfer=(f,b,actor=1)=>f.run(actor,"municipal_governance_mia_transfer",b);
const cases=[
 ["T01","Transferência atômica, lotação ACS válida e vínculo independente intacto",async f=>{
  const s=await snapshot(f),r=await transfer(f,body(s));assert.equal(r.error,null);assert.ok(r.data.destination_id);
  const post=await snapshot(f),newAssignment=post.assignments.find(x=>x.id===r.data.destination_id);
  assert.equal(post.assignments.find(x=>x.id===source).active,false);
  assert.deepEqual(post.assignments.find(x=>x.id===independent),s.assignments.find(x=>x.id===independent));
  assert.deepEqual(newAssignment.scopes,[{scope_type:"ORG_UNIT",scope_key:"ubs-centro"}]);assert.deepEqual(newAssignment.task_ids,["acs.visita.agendar"]);
  assert.deepEqual(r.data.state,post);assert.equal(await count(f,"SELECT count(*) n FROM usuarios WHERE id=2"),1);
  assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit WHERE action='ASSIGNMENT_TRANSFER'"),1);
  const effective=await f.run(1,"municipal_governance_list_effective_access",{},{user_id:2});
  assert.equal(effective.error,null);assert.ok(effective.data.some(x=>x.assignment_id===newAssignment.id&&x.task_ids.includes("acs.visita.agendar")));
  assert.ok(effective.data.some(x=>x.assignment_id===independent));
  assert.ok(!effective.data.some(x=>x.assignment_id===source));
 }],
 ["T02","Destino inválido ou jornada incompatível não produz efeitos",async f=>{
  const s=await snapshot(f);for(const patch of [{p_unit_id:"outra"},{p_modules:["biblioteca"]},{p_tasks:["compras.consultar"]},{p_valid_from:next(s.today,-1)}]){const r=await transfer(f,body(s,patch));assert.ok(r.error,"invalid patch "+JSON.stringify(patch));}
  assert.deepEqual(await snapshot(f),s);assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit"),0);
 }],
 ["T03","Secretário, operador e pessoa de outro município não administram transferência",async f=>{
  const s=await snapshot(f);
  for(const actor of [6,7,8])assert.equal((await transfer(f,body(s),actor)).error?.code,"42501");
  assert.equal((await f.run(1,"municipal_governance_mia_transfer_snapshot",{p_user_id:8})).error?.code,"42501");
  assert.equal((await transfer(f,body(s,{p_user_id:8,p_source_id:"20000000-0000-4000-8000-000000000003"}))).error?.code,"42501");
  assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit"),0);
 }],
 ["T04","Não há transferência sem confirmação (consulta não grava)",async f=>{
  const s=await snapshot(f),options=await f.run(1,"municipal_governance_mia_scope_destination_options",{p_org_unit_id:"ubs-centro",p_module_ids:["census"]});assert.equal(options.error,null);assert.ok(options.data.some(o=>o.scope_key==="ubs-centro"));
  // Only reads were dispatched; cancellation is a client event, tested separately.
  assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit"),0);assert.deepEqual(await snapshot(f),s);
 }],
 ["T05","Falha após criação no escopo de destino reverte todos os efeitos",async f=>{
  const s=await snapshot(f),r=await transfer(f,body(s,{p_scopes:[{scope_type:"ORG_UNIT",scope_key:"ubs-norte"}]}));assert.equal(r.error?.code,"42501");assert.deepEqual(await snapshot(f),s);assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit"),0);
 }],
 ["T06","Repetição e revisão concorrente não duplicam mudança",async f=>{
  const s=await snapshot(f),first=await transfer(f,body(s));assert.equal(first.error,null);const second=await transfer(f,body(s));assert.equal(second.error?.code,"40001");
  assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit WHERE action='ASSIGNMENT_TRANSFER'"),1);
  assert.equal((await snapshot(f)).assignments.length,3);
 }],
 ["T07","Transferência programada limita origem sem renovar concessões",async f=>{
  const s=await snapshot(f),start=next(s.today,4),r=await transfer(f,body(s,{p_valid_from:start,p_valid_until:next(start,10),p_scopes:[]}));assert.equal(r.error,null);const after=await snapshot(f);
  const old=after.assignments.find(x=>x.id===source);assert.equal(old.active,true);assert.equal(old.valid_until,next(start,-1));
  assert.deepEqual(old.task_grants,s.assignments.find(x=>x.id===source).task_grants);
  const dest=after.assignments.find(x=>x.id===r.data.destination_id);assert.equal(dest.valid_from,start);
  const effective=await f.run(1,"municipal_governance_list_effective_access",{},{user_id:2});assert.ok(!effective.data.some(x=>x.assignment_id===dest.id));assert.ok(effective.data.some(x=>x.assignment_id===source));
 }],
 ["T08","Catálogo de transferências não oferece nem permite administração global",async f=>{
  const s=await snapshot(f);assert.equal((await transfer(f,body(s,{p_role_id:"SYSTEM_ADMIN"}))).error?.code,"42501");
  const admin=await snapshot(f,1),r=await transfer(f,body(admin,{p_user_id:1,p_source_id:admin.assignments[0].id,p_role_id:"OPERATOR",p_modules:["compras"],p_tasks:[]}));assert.equal(r.error?.code,"42501");
  assert.equal(await count(f,"SELECT count(*) n FROM municipal_access_audit"),0);
 }],
 ["T09","Acessos por secretaria/unidade, módulo e paginação determinística",async f=>{
  const s=await snapshot(f);assert.equal((await transfer(f,body(s))).error,null);
  const q=(page,unit="ssvs",module="census")=>f.run(1,"municipal_governance_mia_access_page",{p_module_id:module,p_org_unit_id:unit,p_page:page,p_limit:1});
  let ids=[];for(let i=0;i<10;i++){const r=await q(i);assert.equal(r.error,null);assert.ok(r.data.rows.length<=1);for(const row of r.data.rows){assert.equal(row.module_id,"census");assert.ok(["Saúde","UBS Centro"].includes(row.org_unit_name));ids.push(row.assignment_id+row.module_id);assert.notEqual(row.user_id,8);}if(!r.data.has_more)break;}
  assert.ok(ids.length>=2);assert.equal(new Set(ids).size,ids.length);
  assert.equal((await f.run(6,"municipal_governance_mia_access_page",{p_module_id:"census",p_org_unit_id:"ssvs",p_page:0,p_limit:10})).error?.code,"42501");
 }],
 ["T10","Auditoria da semana local, somente autor, filtros e páginas",async f=>{
  await f.db.exec("RESET ROLE");
  await f.db.exec(`INSERT INTO municipal_access_audit(actor_user_id,target_user_id,action,details,created_at) VALUES
    ('${uid(1)}',2,'ASSIGNMENT_SAVE','{"municipality_id":"00000000-0000-4000-8000-000000000050","justification":"Teste"}','2026-12-20T02:59:00Z'),
    ('${uid(1)}',2,'ASSIGNMENT_SAVE','{"municipality_id":"00000000-0000-4000-8000-000000000050","justification":"Teste"}','2026-12-20T03:00:00Z'),
    ('${uid(1)}',2,'ASSIGNMENT_TRANSFER','{"municipality_id":"00000000-0000-4000-8000-000000000050","justification":"Teste"}','2026-12-21T02:59:00Z'),
    ('${uid(1)}',2,'ASSIGNMENT_END','{"municipality_id":"00000000-0000-4000-8000-000000000050"}','2026-12-21T03:00:00Z'),
    ('${uid(6)}',2,'SCOPED_TASK_GRANTS','{"municipality_id":"00000000-0000-4000-8000-000000000050"}','2026-12-20T10:00:00Z'),
    ('${uid(1)}',2,'WRONG_CITY','{"municipality_id":"00000000-0000-4000-8000-000000000051"}','2026-12-20T10:00:00Z');
    INSERT INTO auditoria_eventos(operacao,ocorrido_em,municipio_id,ator_uuid,entidade,origem,metadados) VALUES
    ('CANONICAL_TEST','2026-12-20T11:00:00Z','00000000-0000-4000-8000-000000000050','${uid(1)}','municipal_access_audit','municipal_governance','{"target_user_id":"2"}');`);
  const q=(page,onlyMine=true,search="Ana")=>f.run(1,"municipal_governance_mia_audit_page",{p_from:"2026-12-20",p_until:"2026-12-20",p_only_mine:onlyMine,p_search:search,p_page:page,p_limit:1});
  const actions=[];for(let i=0;i<8;i++){const r=await q(i);assert.equal(r.error,null);for(const row of r.data.rows){actions.push(row.action);assert.equal(row.target_name,"Ana Silva");assert.ok(!("details" in row));}if(!r.data.has_more)break;}
  assert.deepEqual(actions,["ASSIGNMENT_TRANSFER","CANONICAL_TEST","ASSIGNMENT_SAVE"]);
  const all=await q(2,false);assert.equal(all.error,null);assert.equal(all.data.rows[0].action,"SCOPED_TASK_GRANTS");assert.equal((await q(0,true,"outro")).data.rows.length,0);
  const denied=await f.run(7,"municipal_governance_mia_audit_page",{p_from:"2026-12-20",p_until:"2026-12-20",p_only_mine:false,p_search:"",p_page:0,p_limit:10});assert.equal(denied.error?.code,"42501");
 }],
 ["T11","Acessos impedidos para anon e service_role",async f=>{
  await f.db.exec("RESET ROLE");
  for(const name of ["municipal_governance_mia_transfer_snapshot(integer)","municipal_governance_mia_transfer(integer,uuid,text,text,text[],text[],date,date,jsonb,text,jsonb)","municipal_governance_mia_access_page(text,text,integer,integer)","municipal_governance_mia_audit_page(date,date,boolean,text,integer,integer)"]){
   for(const role of ["anon","service_role"]){const r=await f.db.query("SELECT has_function_privilege($1,$2,'EXECUTE') AS execute",[role,"public."+name]);assert.equal(r.rows[0].execute,false);}
  }
 }],
];
const results=[];
for(const [id,description,test] of cases){let f;try{f=await setup({g03Transfer:true});await test(f);results.push({id,description,status:"PASSOU",mode:"PGlite / contratos reais + fixture sintética"});console.log("PASS",id,description);}catch(e){results.push({id,description,status:"FALHOU",error:e.message,code:e.code,stack:e.stack});console.error("FAIL",id,e);}finally{if(f)await f.db.close();}}
console.log(JSON.stringify(results,null,2));console.log("PASS_TOTAL",results.filter(x=>x.status==="PASSOU").length,"TOTAL",results.length);
if(results.some(x=>x.status==="FALHOU"))process.exitCode=1;
