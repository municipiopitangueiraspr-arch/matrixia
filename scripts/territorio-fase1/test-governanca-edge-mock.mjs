import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
// Run the actual Edge handler with a synthetic Auth/RPC transport. This does
// not send mail, access the real project, or validate the hosted Auth service.
const actor="10000000-0000-4000-8000-000000000001",city="10000000-0000-4000-8000-000000000002",target="10000000-0000-4000-8000-000000000003";
const requestId="10000000-0000-4000-8000-000000000004",token="test."+Buffer.from(JSON.stringify({session_id:requestId})).toString("base64url")+".test";
const origin="https://municipiopitangueiraspr-arch.github.io";
const dbError=(code,message)=>({data:null,error:{code,message}});
const ok=data=>({data,error:null});
const calls=[];let count=0;const pass=label=>{console.log("PASS",label);count++};
async function testHandler(file,opts={}){
 calls.length=0;const logs=[];let handler;
 const defaults={
  municipal_governance_is_admin:ok(opts.admin??true),municipal_governance_get_audit_context:ok({actor_user_id:actor,municipality_id:city}),
  municipal_governance_validate_assignment:ok(null),municipal_module_invite_request_prepare:ok(requestId),
  municipal_governance_first_access_status:ok({status:"PENDENTE"}),
  municipal_governance_credential_queue_service:ok([]),municipal_governance_recover_provision_service:ok({action:"VINCULO_RECUPERADO"}),
  municipal_governance_begin_reissue_service:ok({auth_user_id:target}),municipal_governance_finish_reissue_service:ok({credential_expires_at:"2027-01-01"}),
  municipal_governance_approve_delegate_begin_service:ok({status:"SENDING",email:"new@example.invalid",name:"Pessoa sintética"}),
  municipal_governance_approve_delegate_finish_service:ok({status:"APPROVED"}),municipal_governance_finalize_provision_service:ok({user_id:123,credential_expires_at:"2027-01-01"})
 };
 const rpc=role=>async(name,args)=>{calls.push({role,name,args});return opts.rpc?.[name]??defaults[name]??ok(null)};
 const adminMethod=name=>async(...args)=>{calls.push({role:"service",name,args});return opts.auth?.[name]??(name==="createUser"||name==="inviteUserByEmail"?ok({user:{id:target}}):ok({}));};
 const user={auth:{getUser:async()=>ok({user:{id:actor}})},rpc:rpc("user")};
 const service={rpc:rpc("service"),auth:{admin:Object.fromEntries(["createUser","inviteUserByEmail","updateUserById","signOut"].map(n=>[n,adminMethod(n)]))},from(table){calls.push({role:"service",name:"from",args:table});const x={select:()=>x,eq:()=>x,in:(_,ids)=>Promise.resolve(ok(ids.map(id=>({id})))),maybeSingle:()=>Promise.resolve(ok({id:"existing"}))};return x;}};
 const ctx=vm.createContext({Request,Response,Headers,URL,TextEncoder,atob,btoa,crypto,console:{warn:(...args)=>logs.push(args)},Deno:{env:{get:k=>({SUPABASE_URL:"https://fixture.invalid",SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-service"}[k])},serve:h=>{handler=h}}});
 const transpile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const shared={exports:{}};vm.runInContext("(function(require,module,exports){"+transpile(await readFile(new URL("../../supabase/functions/_shared/governance-errors.ts",import.meta.url),"utf8"))+"})",ctx)(()=>{throw Error("unexpected shared import")},shared,shared.exports);
 const mod={exports:{}};vm.runInContext("(function(require,module,exports){"+transpile(await readFile(new URL("../../supabase/functions/"+file+"/index.ts",import.meta.url),"utf8"))+"})",ctx)(name=>name.startsWith("jsr:")?{}:name==="npm:@supabase/supabase-js@2"?{createClient:(_,key)=>key==="fixture-service"?service:user}:name.endsWith("governance-errors.ts")?shared.exports:(()=>{throw Error(name)})(),mod,mod.exports);
 assert.ok(handler);
 return {logs,async run(body){const res=await handler(new Request(origin+"/edge",{method:"POST",headers:{Authorization:"Bearer "+token,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)}));assert.equal(res.headers.get("Cache-Control"),"no-store");return {status:res.status,body:await res.json()}}};
}
const invite="invite-municipal-user",first="governance-first-access";
const base={nome:"Pessoa sintética",email:"alpha_beta@example.invalid",perfil_municipal:"ADMINISTRATIVO",role_id:"ACS",org_unit_id:"ssvs",secretariat_ids:[],module_ids:["census"],assignment_module_ids:["census"],assignment_task_ids:[]};
const action=name=>({action:name,request_id:requestId});
const find=n=>calls.find(x=>x.name===n);
const authMutated=()=>calls.some(x=>["inviteUserByEmail","createUser","updateUserById"].includes(x.name));

let h=await testHandler(invite,{rpc:{municipal_governance_credential_queue_service:dbError("42501","permission denied for schema app_private")}});
let r=await h.run(action("credential_queue"));assert.equal(r.status,503);assert.equal(r.body.code,"SERVICO_INDISPONIVEL");assert.ok(!JSON.stringify(r.body).includes("app_private"));assert.ok(!authMutated());assert.ok(!JSON.stringify(h.logs).includes("app_private"));pass("erro conhecido não é falso conflito nem vaza SQL");
h=await testHandler(invite);r=await h.run(action("credential_queue"));assert.equal(r.status,200);assert.deepEqual(r.body.items,[]);assert.deepEqual(JSON.parse(JSON.stringify(find("municipal_governance_credential_queue_service").args)),{p_actor:actor,p_municipio:city});pass("fila usa ator/município validados e retorna vazio legítimo");
h=await testHandler(invite,{admin:false});r=await h.run(action("credential_queue"));assert.equal(r.status,403);assert.ok(!calls.some(x=>x.role==="service"));pass("gestor não usa fila administrativa");
h=await testHandler(invite,{rpc:{municipal_governance_credential_queue_service:ok(null)}});r=await h.run(action("credential_queue"));assert.equal(r.status,503);pass("forma inválida da fila não aparece como vazia");
h=await testHandler(invite);r=await h.run(action("recover_provision"));assert.equal(r.status,200);assert.equal(r.body.action,"VINCULO_RECUPERADO");assert.ok(!authMutated());pass("recuperação reaproveita vínculo");
h=await testHandler(invite);r=await h.run(action("reissue_credential"));assert.equal(r.status,200);assert.ok(r.body.temporary_password.length>=32);assert.equal(find("updateUserById").args[0],target);assert.equal(find("municipal_governance_begin_reissue_service").args.p_operation,find("municipal_governance_finish_reissue_service").args.p_operation);assert.ok(!JSON.stringify(h.logs).includes(r.body.temporary_password));pass("reemissão usa operação única e segredo somente na resposta");
h=await testHandler(invite,{rpc:{municipal_governance_finish_reissue_service:dbError("42501","Reserva inválida")}});r=await h.run(action("reissue_credential"));assert.equal(r.status,409);assert.equal(r.body.temporary_password,undefined);pass("falha de conclusão não entrega senha provisória");
h=await testHandler(invite);r=await h.run(action("approve_delegate"));assert.equal(r.status,200);assert.ok(find("inviteUserByEmail")&&find("municipal_governance_approve_delegate_finish_service"));pass("aprovação realiza reserva, convite e finalização");
h=await testHandler(invite,{admin:false});r=await h.run({...base,request_type:"delegated_manager_invite"});assert.equal(r.status,200);assert.equal(r.body.approval_required,true);assert.ok(!authMutated());pass("pedido delegado não cria identidade Auth");
h=await testHandler(invite);r=await h.run({...base,creation_mode:"TEMPORARIA"});assert.equal(r.status,200);assert.ok(r.body.temporary_password.length>=32);assert.equal(find("createUser").args[0].email,base.email);assert.ok(!calls.some(x=>x.name==="from"&&x.args==="usuarios"));pass("cadastro provisório reserva e usa comparação exata no SQL");
h=await testHandler(invite);r=await h.run({...base,creation_mode:"CONVITE"});assert.equal(r.status,200);assert.equal(r.body.invitation_sent,true);assert.equal(r.body.temporary_password,undefined);assert.equal(find("inviteUserByEmail").args[1].redirectTo,origin+"/matrixia/");pass("convite usa callback e não devolve senha");
h=await testHandler(invite,{rpc:{municipal_governance_prepare_provision_service:dbError("23505","duplicado")}});r=await h.run(base);assert.equal(r.status,409);assert.ok(!authMutated());pass("e-mail duplicado não tenta criar identidade");
h=await testHandler(invite,{rpc:{municipal_governance_finalize_provision_service:dbError("42501","Incompleto")}});r=await h.run({...base,creation_mode:"TEMPORARIA"});assert.equal(r.status,202);assert.equal(r.body.registration_pending,true);assert.equal(r.body.temporary_password,undefined);pass("falha parcial preserva recuperação e não entrega senha");
const credentials={nome:"Pessoa sintética",telefone:"",nova_senha:"Fixture123456!"};
h=await testHandler(first);r=await h.run(credentials);assert.equal(r.status,200);assert.ok(find("updateUserById")&&find("municipal_governance_finish_first_access_service"));assert.equal(find("updateUserById").args[0],actor);pass("primeiro acesso usa a identidade do token, não alvo do cliente");
h=await testHandler(first,{rpc:{municipal_governance_begin_first_access_service:dbError("42501","permission denied for schema app_private")}});r=await h.run(credentials);assert.equal(r.status,503);assert.ok(!authMutated());pass("falha da reserva não altera senha");
h=await testHandler(first,{auth:{signOut:dbError("other","fixture")}});r=await h.run(credentials);assert.equal(r.status,200);assert.ok(find("municipal_governance_finish_first_access_service"));pass("corte de sessões SQL ainda é aplicado quando signOut Auth falha");
h=await testHandler(first,{rpc:{municipal_governance_finish_first_access_service:dbError("42501","Incompleto")}});r=await h.run(credentials);assert.equal(r.status,409);assert.notEqual(r.body.ok,true);pass("rotação sem conclusão não libera onboarding");
console.log("PASS_TOTAL",count);
