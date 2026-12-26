import {setup,uid} from "./db.mjs";
import {handleEdge} from "./edge.mjs";
import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const manifest=JSON.parse(await readFile(new URL("g01-cases.json",import.meta.url),"utf8"));
const out=process.env.G01_MATRIX_OUT||"../g01-evidence/matrix-backend.json";
const tests={};
const date=(offset=0)=>{let d=new Date();d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
const draft=(a={})=>({p_assignment_id:null,p_user_id:2,p_org_unit_id:"ubs-centro",p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:date(),p_valid_until:null,p_justification:"Teste G01",p_task_ids:["acs.visita.agendar"],p_expected_assignments:[],...a});
const invite=(a={})=>({nome:"Bia Teste",email:"bia@example.invalid",perfil_municipal:"ADMINISTRATIVO",role_id:"ACS",org_unit_id:"ubs-centro",assignment_module_ids:["census"],assignment_task_ids:["acs.visita.agendar"],secretariat_ids:[],module_ids:["census"],creation_mode:"CONVITE",...a});
const good=r=>{assert.equal(r.error,null,JSON.stringify(r.error));return r.data};
const denied=(r,code="42501")=>assert.equal(r.error?.code,code);
const sql=async(f,q,p=[])=>{await f.db.exec("RESET ROLE");return (await f.db.query(q,p)).rows};
const count=async(f,where="true")=>(await sql(f,"SELECT count(*)::int AS n FROM municipal_access_audit WHERE "+where))[0].n;
const users=async(f,actor=1)=>good(await f.run(actor,"municipal_governance_list_users_v2"));
const save=(f,changes={},actor=1)=>f.run(actor,"municipal_governance_mia_save_assignment",draft(changes));
const effective=async(f,id=2)=>good(await f.run(1,"municipal_governance_list_effective_access",{},{user_id:id}));
const canonical=a=>({...Object.fromEntries(["id","role_id","org_unit_id","active","valid_from","valid_until"].map(k=>[k,a[k]])),module_ids:[...a.module_ids].sort(),task_ids:[...a.task_ids].sort()});
const expected=async(f,id=2)=>(await users(f)).find(u=>u.user_id===id).assignments.map(canonical).sort((a,b)=>a.id.localeCompare(b.id));
const edge=(f,actor=1,b=invite())=>handleEdge(f,actor,"invite-municipal-user",b);
async function createBia(f,b=invite()){const r=await edge(f,1,b);assert.equal(r.status,200,JSON.stringify(r.data));return r.data.user_id}
async function first(f,actor){const r=await handleEdge(f,actor,"governance-first-access",{nome:"Bia Teste",telefone:"",nova_senha:"FixtureA123456!"});assert.equal(r.status,200,JSON.stringify(r.data));return r;}
const verifyState=async(f,id)=>good(await f.run(id,"municipal_governance_first_access_status"));
const noAudit=async(f)=>assert.equal(await count(f),0);

tests.G02=async f=>{assert.equal((await verifyState(f,4)).status,"PENDENTE");assert.equal(good(await f.run(4,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),false);await noAudit(f)};
tests.G06=async f=>{good(await save(f));const before=await count(f);const rows=good(await f.run(1,"municipal_governance_list_effective_access",{},{module_id:"census"}));assert.ok(rows.some(x=>x.user_id===2));assert.equal(await count(f),before);};
tests.G07=async f=>{const x=(await users(f)).filter(u=>u.name?.includes("Ana"));assert.equal(x.length,2);assert.notEqual(x[0].user_id,x[1].user_id);await noAudit(f)};
tests.G09=async f=>{const r=await edge(f,1,invite({email:" ANA.SILVA@EXAMPLE.INVALID "}));assert.equal(r.status,409);assert.equal(f.mail.length,0);await noAudit(f)};
tests.G10=async f=>{assert.ok(!(await users(f)).some(x=>x.email==="bia@example.invalid"));await noAudit(f)};
tests.G11=async f=>{const p=good(await f.run(1,"municipal_governance_list_pending_invite_requests_v2"));assert.ok(p.some(x=>x.invitee_email==="caio@example.invalid"));const r=await edge(f,1,invite({email:"caio@example.invalid"}));assert.equal(r.status,409);assert.equal(f.mail.length,0);await noAudit(f)};
tests.G12=async f=>{denied(await save(f,{p_user_id:5}),"23514");assert.equal((await sql(f,"SELECT ativo FROM usuarios WHERE id=5"))[0].ativo,false);await noAudit(f)};
tests.G13=async f=>{await sql(f,"INSERT INTO usuarios(uuid,nome,email,ativo,primeiro_acesso,tenant) SELECT gen_random_uuid(),'ZZZZ Pessoa '||i,'zz'||i||'@example.invalid',true,false,$1::uuid FROM generate_series(1,505) i",[uid(50)]);const us=await users(f);assert.equal(us.length,500);assert.equal((await sql(f,"SELECT count(*)::int n FROM usuarios"))[0].n,513);await noAudit(f);return "RPC limita 500; cliente deve declarar incompleto."};
tests.G18=async f=>{const id=await createBia(f);assert.equal(f.mail.length,1);assert.equal((await verifyState(f,id)).status,"PENDENTE");assert.equal((await sql(f,"SELECT count(*)::int n FROM usuarios WHERE email='bia@example.invalid'"))[0].n,1);assert.ok(await count(f,"target_user_id="+id)>0)};
tests.G20=async f=>{const r=await Promise.all([edge(f),edge(f)]);assert.equal(r.filter(x=>x.status===200).length,1);assert.equal(f.mail.length,1);assert.equal((await sql(f,"SELECT count(*)::int n FROM usuarios WHERE email='bia@example.invalid'"))[0].n,1)};
tests.G21=async f=>{const r=await edge(f,1,invite({creation_mode:"TEMPORARIA"}));assert.equal(r.status,200);assert.ok(r.data.temporary_password.length>=32);assert.equal(f.mail.length,0);assert.ok(!JSON.stringify(f.calls).includes(r.data.temporary_password));assert.equal((await sql(f,"SELECT count(*)::int n FROM municipal_access_audit WHERE details::text LIKE '%password%'"))[0].n,0)};
tests.G22=async f=>{const id=await createBia(f,invite({creation_mode:"TEMPORARIA"}));await sql(f,"UPDATE app_private.governance_first_access_control SET credential_expires_at=now()-interval '1 day' WHERE user_uuid=$1",[uid(id)]);assert.equal((await verifyState(f,id)).status,"CREDENCIAL_EXPIRADA");assert.equal(good(await f.run(id,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),false)};
tests.G23=async f=>{const id=await createBia(f);await sql(f,"DELETE FROM municipal_assignment_tasks WHERE assignment_id IN (SELECT id FROM municipal_user_assignments WHERE user_id=$1)",[id]);await sql(f,"DELETE FROM municipal_assignment_modules WHERE assignment_id IN (SELECT id FROM municipal_user_assignments WHERE user_id=$1)",[id]);await first(f,id);await f.newSession(id);assert.equal((await verifyState(f,id)).status,"LIBERADO");assert.equal(good(await f.run(id,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),false)};
tests.G24=async f=>{await sql(f,"ALTER TABLE municipal_user_assignments ADD CONSTRAINT fixture_fail CHECK(user_id<9) NOT VALID");const r=await edge(f);assert.equal(r.status,202);assert.equal(r.data.registration_pending,true);assert.equal((await sql(f,"SELECT count(*)::int n FROM municipal_user_assignments WHERE user_id>=9"))[0].n,0);assert.equal(f.mail.length,1);assert.equal((await sql(f,"SELECT primeiro_acesso FROM usuarios WHERE email='bia@example.invalid'"))[0].primeiro_acesso,true)};
tests.G25=async f=>{good(await f.run(1,"municipal_governance_validate_assignment",{p_role_id:"ACS",p_module_ids:["census"]}));const x=good(await f.run(1,"municipal_governance_list_task_catalog_v2",{p_module_id:"census"}));assert.ok(x.some(t=>t.id==="acs.visita.agendar"));assert.ok(!x.some(t=>t.module_id!=="census"));await noAudit(f)};
tests.G26=async f=>{assert.ok((await save(f,{p_module_ids:["compras"],p_task_ids:[]})).error);await noAudit(f)};
tests.G27=async f=>{await sql(f,"UPDATE municipal_modules SET is_ready=false WHERE id='census'");denied(await save(f),"23514");await noAudit(f)};
tests.G28=async f=>{denied(await save(f,{p_module_ids:[],p_task_ids:[]}),"22023");await noAudit(f)};
tests.G29=async f=>{denied(await save(f,{p_justification:""}),"22023");await noAudit(f)};
tests.G30=async f=>{denied(await save(f,{p_valid_from:date(2),p_valid_until:date(1)}),"22023");await noAudit(f)};
tests.G31=async f=>{good(await save(f,{p_valid_from:date(3)}));assert.equal((await effective(f)).length,0);assert.equal(await count(f),1)};
tests.G32=async f=>{good(await save(f,{p_valid_from:date(-5),p_valid_until:date(-1)}));assert.equal((await effective(f)).length,0);assert.equal(await count(f),1)};
tests.G33=async f=>{const id=good(await save(f,{p_task_ids:["acs.visita.agendar","acs.cadastro.familia_pessoa"]}));const ex=await expected(f);good(await save(f,{p_assignment_id:id,p_expected_assignments:ex,p_task_ids:["acs.cadastro.familia_pessoa"]}));assert.deepEqual((await effective(f))[0].task_ids,["acs.cadastro.familia_pessoa"]);assert.equal(await count(f),2)};
tests.G34=async f=>{const id=good(await save(f,{p_role_id:"OPERATOR",p_module_ids:["census","compras"],p_task_ids:["acs.visita.agendar","compras.consultar"]}));good(await save(f,{p_assignment_id:id,p_role_id:"OPERATOR",p_module_ids:["compras"],p_task_ids:["compras.consultar"],p_expected_assignments:await expected(f)}));assert.equal((await sql(f,"SELECT active FROM municipal_assignment_tasks WHERE assignment_id=$1 AND task_id='acs.visita.agendar'",[id]))[0].active,false);assert.equal((await sql(f,"SELECT active FROM municipal_assignment_tasks WHERE assignment_id=$1 AND task_id='compras.consultar'",[id]))[0].active,true)};
tests.G35=async f=>{good(await save(f));await sql(f,"UPDATE municipal_modules SET is_ready=false WHERE id='census'");assert.equal((await effective(f)).length,0);assert.equal((await expected(f)).length,1)};
tests.G36=async f=>{const id=good(await save(f));const current=await expected(f);assert.equal(good(await save(f,{p_expected_assignments:current})),id);assert.equal(await count(f),1)};
tests.G37=async f=>{const id=good(await save(f));good(await save(f,{p_valid_from:date(-1),p_task_ids:["acs.cadastro.familia_pessoa"],p_expected_assignments:await expected(f)}));good(await save(f,{p_assignment_id:id,p_active:false,p_expected_assignments:await expected(f)}));const x=await effective(f);assert.equal(x.length,1);assert.deepEqual(x[0].task_ids,["acs.cadastro.familia_pessoa"])};
tests.G38=async f=>{const id=good(await save(f,{p_user_id:3}));const r=good(await f.run(1,"municipal_governance_acs_diagnose",{p_assignment_id:id}));assert.equal(r.reason,"PROFISSIONAL_NAO_VINCULADO");assert.deepEqual((await effective(f,3))[0].task_ids,[])};
tests.G39=async f=>{const id=good(await save(f));const ctx=good(await f.run(6,"municipal_governance_scoped_task_context",{p_module_id:"census"}));assert.ok(ctx.assignments.some(x=>x.id===id));good(await f.run(6,"municipal_governance_mia_save_scoped_tasks",{p_assignment_id:id,p_module_id:"census",p_task_ids:["acs.cadastro.familia_pessoa"],p_justification:"Delegação fictícia",p_expected_task_ids:["acs.visita.agendar"]}));assert.deepEqual((await effective(f))[0].task_ids,["acs.cadastro.familia_pessoa"])};
tests.G40=async f=>{const r=await edge(f,6);assert.equal(r.status,403);assert.equal(f.mail.length,0);await noAudit(f)};
tests.G41=async f=>{const id=good(await save(f,{p_user_id:3,p_org_unit_id:"ubs-norte"}));const ctx=good(await f.run(6,"municipal_governance_scoped_task_context",{p_module_id:"census"}));assert.ok(!ctx.assignments.some(x=>x.id===id));denied(await f.run(6,"municipal_governance_mia_save_scoped_tasks",{p_assignment_id:id,p_module_id:"census",p_task_ids:[],p_expected_task_ids:["acs.visita.agendar"],p_justification:"Teste G01"}));assert.equal(await count(f),1)};
tests.G42=async f=>{denied(await f.run(7,"municipal_governance_list_users_v2"));await noAudit(f)};
tests.G43=async f=>{denied(await save(f,{p_user_id:7,p_role_id:"SYSTEM_ADMIN"},7));await noAudit(f)};
tests.G44=async f=>{await sql(f,"UPDATE municipal_user_assignments SET active=false WHERE user_id=1");denied(await save(f));await noAudit(f)};
tests.G45=async f=>{await sql(f,"INSERT INTO app_private.governance_first_access_control(user_uuid,session_cutoff) VALUES($1,clock_timestamp())",[uid(1)]);denied(await save(f));await noAudit(f)};
tests.G55=async f=>{const r=await Promise.all([save(f),save(f)]);assert.equal(r.filter(x=>!x.error).length,1);assert.equal(await count(f),1)};
tests.G56=async f=>{good(await save(f));const state=await expected(f);assert.equal(state.length,1);denied(await save(f),"40001");assert.equal(await count(f),1)};
tests.G58=async f=>{const id=good(await save(f));const orig=await expected(f);good(await save(f,{p_assignment_id:id,p_expected_assignments:orig,p_task_ids:["acs.cadastro.familia_pessoa"]}));denied(await save(f,{p_assignment_id:id,p_expected_assignments:orig}),"40001");assert.deepEqual((await effective(f))[0].task_ids,["acs.cadastro.familia_pessoa"])};
tests.G59=async f=>{await sql(f,"ALTER TABLE municipal_user_assignments ADD CONSTRAINT fixture_fail CHECK(user_id<9) NOT VALID");const r=await edge(f);assert.equal(r.status,202);const retry=await edge(f);assert.equal(retry.status,409);assert.equal(f.mail.length,1);assert.equal((await sql(f,"SELECT count(*)::int n FROM usuarios WHERE email='bia@example.invalid'"))[0].n,1)};
tests.G61=async f=>{const id=good(await save(f));const a=(await sql(f,"SELECT actor_user_id,target_user_id,action,details,created_at FROM municipal_access_audit WHERE assignment_id=$1",[id]))[0];assert.equal(a.actor_user_id,uid(1));assert.equal(a.target_user_id,2);assert.equal(a.action,"ASSIGNMENT_SAVE");assert.ok(a.created_at&&a.details.after&&a.details.justification);};
tests.G62=async f=>{const id=await createBia(f);await first(f,id);assert.equal((await verifyState(f,id)).status,"NOVA_SESSAO");await f.newSession(id);assert.equal((await verifyState(f,id)).status,"LIBERADO");assert.equal(good(await f.run(id,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})),true);assert.equal(good(await f.run(id,"municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})),false);assert.deepEqual(good(await f.run(id,"g01_fixture_effective_acs_tasks")),[]);};
const records=[];
for(const x of manifest){
 if(!tests[x.id]){records.push({id:x.id,mode:"backend",status:"NAO_EXECUTADO_NESTE_MODO",reason:"Depende de comportamento de interface/sessão/camada de linguagem; consultar matriz UI e unitária."});continue;}
 let f;
 try{f=await setup();const detail=await tests[x.id](f);records.push({id:x.id,mode:"PGlite + funções SQL/Edge locais, Auth fixture",status:"PASSOU",expected:x.expected,observed:detail||"Asserções de contrato, persistência e retorno aprovadas",calls:f.calls});console.log("PASS",x.id);}
 catch(e){records.push({id:x.id,mode:"backend",status:"FALHOU",expected:x.expected,observed:e.message,calls:f?.calls||[]});console.log("FAIL",x.id,e.message);}
 finally{await f?.db.close();}
}
await mkdir(new URL("file://"+process.cwd()+"/../g01-evidence/").pathname,{recursive:true});await writeFile(out,JSON.stringify(records,null,2));console.log("PASS_TOTAL",records.filter(r=>r.status==="PASSOU").length,"FAIL",records.filter(r=>r.status==="FALHOU").length);
