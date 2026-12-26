/* Real Supabase only. No mocks, no hosted API, no municipal data. */
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {randomUUID,randomBytes} from "node:crypto";
import {writeFile} from "node:fs/promises";
import {createClient} from "@supabase/supabase-js";
import {isolatedConfig,preflight,loopback,psqlSpec,apiRequestUrl} from "./isolated-preflight.mjs";
const c=isolatedConfig(),platform=preflight(c),cfg=process.env;
if(cfg.G03_ACCOUNT_ONLY_REAL!==undefined&&!["legacy","g03"].includes(cfg.G03_ACCOUNT_ONLY_REAL))throw Error("G03_ACCOUNT_ONLY_REAL inválido");
const rows=[],runid=randomUUID().slice(0,8),out=cfg.G02_REAL_OUT||"g02-real-results.json";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const q=s=>"'"+String(s).replaceAll("'","''")+"'";
const validEmail=e=>/^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)+invalid$/i.test(e);
const errorCode=e=>e?.code||e?.context?.status||e?.status||"unknown";
const record=async(id,fn)=>{try{const details=await fn();rows.push({id,status:"PASSOU",details});}catch(e){rows.push({id,status:"FALHOU",error:e.code||e.name,reason:e.message.replace(/https?:\/\/\S+|[A-Za-z0-9_-]{35,}/g,"[redacted]").slice(0,250)});}finally{await writeFile(out,JSON.stringify({mode:"real-local-PG17-Auth-MAILPIT",platform,rows},null,2));console.log(rows.at(-1).id,rows.at(-1).status);}};
const pg=(sql,allowFailure=false)=>new Promise((resolve,reject)=>{
 const connection=psqlSpec(c.db);const p=spawn("psql",connection.args,{env:connection.env,stdio:["pipe","pipe","pipe"],timeout:30000,killSignal:"SIGTERM"});let stdout="",stderr="";
 p.stdout.on("data",x=>stdout+=x);p.stderr.on("data",x=>stderr+=x);p.on("error",()=>reject(Error("psql local indisponível")));p.on("close",status=>{if(status!==0&&!allowFailure)reject(Error("Consulta SQL isolada falhou"));else resolve({status,stdout:stdout.trim(),duplicate:/23505|duplicate key|duplicad/i.test(stderr)});});p.stdin.end(sql+"\n");
});
const scalar=async sql=>(await pg(sql)).stdout;
const client=()=>createClient(c.api,c.anon,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url,opts)=>{const checked=apiRequestUrl(String(url),c.api);return fetch(checked,{...opts,redirect:"error"});}}});
const rpc=async(cl,name,args={})=>{const r=await cl.rpc(name,args);assert.equal(r.error,null,name+" "+errorCode(r.error));return r.data;};
const login=async(email,password)=>{assert.ok(validEmail(email),"Conta de fixture deve terminar em .invalid");assert.ok(password,"Senha sintética ausente");const cl=client();const r=await cl.auth.signInWithPassword({email,password});assert.equal(r.error,null,"Login sintético falhou "+errorCode(r.error));assert.ok(r.data.session);return {cl,session:r.data.session,user:r.data.user};};
const email=(key)=>{const value=cfg[key];assert.ok(validEmail(value),"Email sintético inválido: "+key);return value;};
const call=async(actor,fn,body)=>{const response=await fetch(c.api+"/functions/v1/"+fn,{method:"POST",redirect:"error",headers:{apikey:c.anon,Authorization:"Bearer "+actor.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body)});const data=await response.json().catch(()=>({}));return {status:response.status,data};};
const mailList=async address=>{assert.ok(validEmail(address));const u=new URL("/api/v1/messages",c.mail);u.searchParams.set("limit","100");const r=await fetch(u,{redirect:"error"});assert.equal(r.status,200,"Mailpit indisponível");const data=await r.json();assert.ok(Array.isArray(data.messages));return data.messages.filter(m=>m.To?.some(t=>t.Address?.toLowerCase()===address));};
const waitMail=async address=>{for(let i=0;i<30;i++){const items=await mailList(address);if(items.length){assert.equal(items.length,1,"Convite duplicado no coletor");return items[0];}await sleep(1000);}throw Error("Convite não apareceu no Mailpit");};
const inviteToken=async item=>{
 const r=await fetch(c.mail+"/api/v1/message/"+encodeURIComponent(item.ID),{redirect:"error"});assert.equal(r.status,200);const m=await r.json();
 const text=String(m.HTML||"")+" "+String(m.Text||"");
 const urls=text.match(/https?:\/\/[^\s"'<>]+/g)||[];
 for(const raw of urls){try{const u=new URL(raw.replaceAll("&amp;","&"));if(!u.pathname.endsWith("/verify")||u.searchParams.get("type")!=="invite")continue;apiRequestUrl(u.toString(),c.api);const red=u.searchParams.get("redirect_to");if(red)loopback("destino do convite",red,["http:"]);assert.ok(u.searchParams.get("token"));return u.searchParams.get("token");}catch{}}
 throw Error("Link de convite local não encontrado; confirme template e portal local");
};
const visit="acs.visita.agendar",other="acs.cadastro.familia_pessoa",unit=cfg.G02_UNIT;
assert.ok(/^[a-zA-Z0-9_-]{1,100}$/.test(unit||""),"Unidade sintética ausente");
assert.match(cfg.G02_OUTSIDE_ASSIGNMENT||"",/^[0-9a-f-]{36}$/i,"Vínculo sintético fora de escopo obrigatório");
assert.equal(await scalar("SELECT count(*) FROM public.usuarios WHERE email IS NULL OR lower(email) !~ '@([a-z0-9-]+\\.)+invalid$';"),"0","Fixture contém e-mails não sintéticos; abortado");
assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE email IS NULL OR lower(email) !~ '@([a-z0-9-]+\\.)+invalid$';"),"0","Auth contém e-mails não sintéticos; abortado");
const [a,b,secretary]=await Promise.all([login(email("G02_ADMIN_A"),cfg.G02_ADMIN_A_PASSWORD),login(email("G02_ADMIN_B"),cfg.G02_ADMIN_B_PASSWORD),login(email("G02_SECRETARY"),cfg.G02_SECRETARY_PASSWORD)]);
const an=await login(email("G02_ANA"),cfg.G02_ANA_PASSWORD);
const [ctxA,ctxB]=await Promise.all([rpc(a.cl,"municipal_governance_get_audit_context"),rpc(b.cl,"municipal_governance_get_audit_context")]);
assert.ok(ctxA.municipality_id===ctxB.municipality_id&&ctxA.actor_user_id!==ctxB.actor_user_id,"Dois administradores distintos do mesmo município sintético necessários");
for(const actor of [a,b,secretary,an]){
 assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE id="+q(actor.user.id)+"::uuid AND lower(email)="+q(actor.user.email.toLowerCase())+";"),"1","API e banco local não correspondem");
}
assert.equal(await rpc(a.cl,"municipal_governance_is_admin"),true);assert.equal(await rpc(b.cl,"municipal_governance_is_admin"),true);assert.equal(await rpc(secretary.cl,"municipal_governance_is_admin"),false);
const payload=(email,name="Bia Teste")=>({nome:name,email,perfil_municipal:"ADMINISTRATIVO",role_id:"ACS",org_unit_id:unit,assignment_module_ids:["census"],assignment_task_ids:[visit],secretariat_ids:[],module_ids:["census"],creation_mode:"CONVITE"});
let anaId=null,anaAssignment=null,biaId=null,biaSession=null,biaEmail="g02-bia-"+runid+"@example.invalid";
function canonical(as){return as.map(x=>({id:x.id,role_id:x.role_id,org_unit_id:x.org_unit_id,module_ids:x.module_ids.slice().sort(),task_ids:x.task_ids.slice().sort(),active:x.active,valid_from:x.valid_from,valid_until:x.valid_until})).sort((x,y)=>x.id.localeCompare(y.id));}
await record("ANA-consulta-atribuicao-auditoria",async()=>{
 const directory=await rpc(a.cl,"municipal_governance_list_users_v2");const matches=directory.filter(u=>u.email.toLowerCase()===cfg.G02_ANA.toLowerCase());assert.equal(matches.length,1);const target=matches[0];anaId=target.user_id;
 assert.equal(target.ativo,true);assert.equal(target.primeiro_acesso,false);assert.equal(target.assignments.length,0,"Ana deve iniciar sem vínculo de Governança");
 const val=await rpc(a.cl,"municipal_governance_validate_assignment",{p_role_id:"ACS",p_module_ids:["census"]});assert.notEqual(val,false);
 anaAssignment=await rpc(a.cl,"municipal_governance_mia_save_assignment",{p_assignment_id:null,p_user_id:anaId,p_org_unit_id:unit,p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),p_valid_until:null,p_justification:"G02 fixture Ana",p_task_ids:[visit],p_expected_assignments:canonical(target.assignments)});
 assert.ok(anaAssignment);assert.equal(await rpc(an.cl,"municipal_user_has_task",{p_task_id:visit}),true,"Ana deve ter lotação sintética ativa prévia");assert.equal(await rpc(an.cl,"municipal_user_has_task",{p_task_id:other}),false);
 assert.equal(await scalar("SELECT count(*) FROM public.municipal_access_audit WHERE assignment_id="+q(anaAssignment)+"::uuid AND action='ASSIGNMENT_SAVE';"),"1");
 return {consulted:true,oneAssignment:true,visit:true,other:false,audit:true};
});
await record("G20-dois-backends-PG17",async()=>{
 const addr="g02-reserva-"+runid+"@example.invalid";
 const args=(ctx,id)=>[q(id)+"::uuid",q(ctx.actor_user_id)+"::uuid",q(ctx.municipality_id)+"::uuid",q(addr),q("CONVITE"),q("G02 Reserva"),q("ADMINISTRATIVO"),"ARRAY[]::text[]","ARRAY['census']::text[]",q(unit),q("ACS"),"ARRAY["+q(visit)+"]::text[]"].join(",");
 const ids=[randomUUID(),randomUUID()];
 const tx=(ctx,id)=>pg("SELECT pg_backend_pid(); BEGIN; SET LOCAL ROLE service_role; SELECT public.municipal_governance_prepare_provision_service("+args(ctx,id)+"); SELECT pg_sleep(2); COMMIT;",true);
 const res=await Promise.all([tx(ctxA,ids[0]),tx(ctxB,ids[1])]);
 assert.equal(new Set(res.map(x=>x.stdout.split("\n")[0])).size,2,"Conexões diferentes");assert.equal(res.filter(x=>x.status===0).length,1);assert.equal(res.filter(x=>x.status!==0&&x.duplicate).length,1);
 assert.equal(await scalar("SELECT count(*) FROM app_private.governance_provision_requests WHERE email="+q(addr)+";"),"1");
 const winner=ids[res.findIndex(x=>x.status===0)];await pg("BEGIN; SET LOCAL ROLE service_role; SELECT public.municipal_governance_release_provision_service("+q(winner)+"::uuid); COMMIT;");
 return {independentConnections:2,oneReservation:true,duplicateRejected:true};
});
await record("G20-BIA-Edge-concorrencia-mail",async()=>{
 const body=payload(biaEmail);const r=await Promise.all([call(a,"invite-municipal-user",body),call(b,"invite-municipal-user",body)]);
 assert.equal(r.filter(x=>x.status===200&&x.data.ok).length,1);assert.equal(r.filter(x=>x.status===409).length,1);
 biaId=Number(r.find(x=>x.status===200).data.user_id);assert.ok(biaId);
 assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE lower(email)="+q(biaEmail)+";"),"1");
 assert.equal(await scalar("SELECT count(*) FROM public.usuarios WHERE lower(email)="+q(biaEmail)+";"),"1");
 assert.equal(await scalar("SELECT count(*) FROM public.municipal_user_assignments WHERE user_id="+biaId+";"),"1");
 assert.equal(await scalar("SELECT count(*) FROM public.municipal_access_audit WHERE target_user_id="+biaId+" AND action='USER_PROVISIONED';"),"1");
 const item=await waitMail(biaEmail);const token_hash=await inviteToken(item);
 const cl=client();const verified=await cl.auth.verifyOtp({token_hash,type:"invite"});assert.equal(verified.error,null,"Link real válido");assert.ok(verified.data.session);biaSession={cl,session:verified.data.session,user:verified.data.user};assert.equal((await rpc(cl,"municipal_governance_first_access_status")).status,"PENDENTE");
 assert.equal(await rpc(cl,"municipal_user_has_task",{p_task_id:visit}),false);
 return {oneAuth:true,oneAccount:true,oneAssignment:true,oneMail:true,firstAccessPending:true,audit:true};
});
await record("G22-link-real-expirado",async()=>{
 const addr="g02-expira-"+runid+"@example.invalid";const r=await call(a,"invite-municipal-user",payload(addr,"G02 Link Expira"));assert.equal(r.status,200);
 const item=await waitMail(addr),token_hash=await inviteToken(item);
 const seconds=Number(cfg.G02_OTP_WAIT_SECONDS||65);assert.ok(seconds>=5&&seconds<=3700,"Tempo de espera inválido");
 await sleep(seconds*1000);const cl=client();const response=await cl.auth.verifyOtp({token_hash,type:"invite"});
 assert.equal(response.data.session,null);assert.ok(response.error);assert.ok(["otp_expired","access_denied"].includes(response.error.code)||/(expired|expirado)/i.test(response.error.message),"Erro não comprova expiração");
 return {actualWaitSeconds:seconds,realTokenDenied:true,session:false,code:response.error.code};
});
await record("BIA-primeiro-acesso-sessao-lotacao",async()=>{
 assert.ok(biaSession&&biaId,"Bia não foi criada");
 const newPassword="LabAa1!"+randomBytes(18).toString("hex");
 const completed=await call(biaSession,"governance-first-access",{nome:"Bia Teste",telefone:"",nova_senha:newPassword});assert.equal(completed.status,200);
 const old=await biaSession.cl.rpc("municipal_governance_first_access_status");assert.ok(old.error||old.data.status!=="LIBERADO","Sessão velha liberada indevidamente");
 const fresh=await login(biaEmail,newPassword);assert.equal((await rpc(fresh.cl,"municipal_governance_first_access_status")).status,"LIBERADO");
 assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:other}),false);
 assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:visit}),false,"Sem lotação não libera visita");
 const assignment=(await rpc(a.cl,"municipal_governance_list_users_v2")).find(x=>x.user_id===biaId).assignments[0];
 assert.ok(["PROFISSIONAL_NAO_VINCULADO","LOTACAO_SEM_VIGENCIA","MICROAREA_NAO_VINCULADA"].includes((await rpc(a.cl,"municipal_governance_acs_diagnose",{p_assignment_id:assignment.id})).reason));
 // Independent fixture step, explicitly synthetic. Reuse a preapproved real-schema
 // synthetic team/microarea (not the Ana user's allocation).
 for(const k of ["G02_HEALTH_MUNICIPALITY","G02_HEALTH_ESTABLISHMENT","G02_HEALTH_TEAM","G02_HEALTH_MICROAREA"])assert.match(cfg[k]||"",/^[0-9a-f-]{36}$/i,k);
 await pg("BEGIN; INSERT INTO public.health_professionals(user_id,municipality_id,full_name,professional_category,active) VALUES("+biaId+","+q(cfg.G02_HEALTH_MUNICIPALITY)+"::uuid,'Bia Teste G02',"+q(cfg.G02_PROFESSIONAL_CATEGORY||"ACS")+",true); INSERT INTO public.health_professional_assignments(professional_id,municipality_id,establishment_id,team_id,microarea_id,role_id,active,valid_from) SELECT id,municipality_id,"+q(cfg.G02_HEALTH_ESTABLISHMENT)+"::uuid,"+q(cfg.G02_HEALTH_TEAM)+"::uuid,"+q(cfg.G02_HEALTH_MICROAREA)+"::uuid,'ACS',true,current_date FROM public.health_professionals WHERE user_id="+biaId+"; COMMIT;");
 assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:visit}),true);assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:other}),false);
 const effective=(await rpc(a.cl,"municipal_governance_list_effective_access")).filter(x=>x.user_id===biaId&&x.module_id==="census");assert.equal(effective.length,1);assert.deepEqual(effective[0].task_ids,[visit]);
 return {newAuthSession:true,oldSessionBlocked:true,noAccessBeforeLotacao:true,visit:true,other:false,auditConfirmed:true};
});
await record("SECRETARIO-escopo-delegacao",async()=>{
 assert.ok(anaAssignment,"Ana deve ter sido concedida");
 const scoped=await rpc(secretary.cl,"municipal_governance_scoped_task_context",{p_module_id:"census"});
 const target=scoped.assignments.find(x=>x.id===anaAssignment);assert.ok(target,"Ana fora do escopo delegado da fixture");
 if(cfg.G02_OUTSIDE_ASSIGNMENT)assert.ok(!scoped.assignments.some(x=>x.id===cfg.G02_OUTSIDE_ASSIGNMENT),"Vínculo fora de escopo exposto");
 assert.equal((await call(secretary,"invite-municipal-user",payload("g02-secretario-"+runid+"@example.invalid"))).status,403);
 const directory=await secretary.cl.rpc("municipal_governance_list_users_v2");assert.ok(directory.error||!directory.data?.length,"Secretário enumerou diretório municipal");
 await rpc(secretary.cl,"municipal_governance_mia_save_scoped_tasks",{p_assignment_id:anaAssignment,p_module_id:"census",p_task_ids:[],p_justification:"G02 delegação fixture",p_expected_task_ids:target.task_ids});
 assert.equal(await rpc(an.cl,"municipal_user_has_task",{p_task_id:visit}),false);
 assert.equal(await scalar("SELECT count(*) FROM public.municipal_access_audit WHERE assignment_id="+q(anaAssignment)+"::uuid AND action='SCOPED_TASK_GRANTS';"),"1");
 if(cfg.G02_OUTSIDE_ASSIGNMENT){const z=await secretary.cl.rpc("municipal_governance_mia_save_scoped_tasks",{p_assignment_id:cfg.G02_OUTSIDE_ASSIGNMENT,p_module_id:"census",p_task_ids:[visit],p_justification:"G02 deve negar",p_expected_task_ids:[]});assert.ok(z.error);}
 return {noCreate:true,noDirectory:true,delegation:true,revocationEffective:true,audit:true,outsideChecked:!!cfg.G02_OUTSIDE_ASSIGNMENT};
});
// Optional G03 contract verification against one separately prepared local stack.
// This is the backend effect proof, not the UI consent proof (see account-only-browser).
if(cfg.G03_ACCOUNT_ONLY_REAL!==undefined){
 await record("G03-L08-contrato-"+cfg.G03_ACCOUNT_ONLY_REAL,async()=>{
  const mode=cfg.G03_ACCOUNT_ONLY_REAL,addr="g03-only-"+runid+"@example.invalid";
  const supported=await a.cl.rpc("municipal_governance_account_only_supported");
  if(mode==="g03")assert.equal(supported.data,true);
  else assert.ok(supported.error||supported.data===false,"Contrato legado não pode anunciar conta autônoma");
  const body={nome:"Conta Isolada Teste",email:addr,perfil_municipal:"ADMINISTRATIVO",role_id:"",org_unit_id:"",assignment_module_ids:[],assignment_task_ids:[],secretariat_ids:[],module_ids:[],creation_mode:"CONVITE",assignment_mode:"ACCOUNT_ONLY",justification:"Teste local G03 conta sem atribuição"};
  const noEffects=async()=>{
   assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE lower(email)="+q(addr)+";"),"0");
   assert.equal(await scalar("SELECT count(*) FROM public.usuarios WHERE lower(email)="+q(addr)+";"),"0");
   assert.equal(await scalar("SELECT count(*) FROM app_private.governance_provision_requests WHERE email="+q(addr)+";"),"0");
   assert.equal((await mailList(addr)).length,0);
  };
  await noEffects();
  if(mode==="legacy"){
   const denied=await call(a,"invite-municipal-user",body);
   assert.ok(denied.status>=400&&!denied.data.ok,"Contrato legado deve rejeitar criação sem atribuição");
   await noEffects();return {capabilityUnavailable:true,noAuth:true,noAccount:true,noReserve:true,noMail:true};
  }
  // A payload promising account-only with role/module fields is contrary to
  // consent and must fail server-side before anything is reserved or sent.
  const contradictory=await call(a,"invite-municipal-user",{...body,role_id:"ACS",org_unit_id:unit,assignment_module_ids:["census"],module_ids:["census"]});
  assert.equal(contradictory.status,400);await noEffects();
  const created=await call(a,"invite-municipal-user",body);
  assert.equal(created.status,200);assert.equal(created.data.account_only,true);assert.equal(created.data.assignment_id,null);
  const id=Number(created.data.user_id);assert.ok(Number.isSafeInteger(id)&&id>0);
  const noGrants=async()=>{
   for(const t of ["municipal_user_assignments","municipal_user_modules","municipal_user_secretariats"])assert.equal(await scalar("SELECT count(*) FROM public."+t+" WHERE user_id="+id+";"),"0");
  };
  assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE lower(email)="+q(addr)+";"),"1");
  assert.equal(await scalar("SELECT count(*) FROM public.usuarios WHERE lower(email)="+q(addr)+";"),"1");
  await noGrants();
  assert.equal(await scalar("SELECT count(*) FROM public.municipal_access_audit WHERE target_user_id="+id+" AND action='USER_PROVISIONED' AND assignment_id IS NULL AND details->>'account_only'='true';"),"1");
  const item=await waitMail(addr),token_hash=await inviteToken(item),cl=client();
  const verified=await cl.auth.verifyOtp({token_hash,type:"invite"});assert.equal(verified.error,null);assert.ok(verified.data.session);
  assert.equal((await rpc(cl,"municipal_governance_first_access_status")).status,"PENDENTE");
  assert.equal(await rpc(cl,"municipal_user_has_module",{p_module_id:"census"}),false);
  const newPassword="LabAa1!"+randomBytes(18).toString("hex");
  const completed=await call({session:verified.data.session},"governance-first-access",{nome:"Conta Isolada Teste",telefone:"",nova_senha:newPassword});
  assert.equal(completed.status,200);
  const fresh=await login(addr,newPassword);
  assert.equal((await rpc(fresh.cl,"municipal_governance_first_access_status")).status,"LIBERADO");
  const context=await rpc(fresh.cl,"municipal_governance_get_my_context");
  assert.equal(context.status,"pending-assignment");assert.deepEqual(context.module_ids,[]);assert.equal(context.is_administrator,false);
  assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:visit}),false);await noGrants();
  // Separate explicit administrative grant. Health professional allocation is
  // intentionally NOT synthesized here: structural lotação remains separate.
  const directory=await rpc(a.cl,"municipal_governance_list_users_v2"),target=directory.find(x=>x.user_id===id);
  assert.ok(target);assert.equal(target.assignments.length,0);
  const assignment=await rpc(a.cl,"municipal_governance_mia_save_assignment",{p_assignment_id:null,p_user_id:id,p_org_unit_id:unit,p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),p_valid_until:null,p_justification:"G03 concessão posterior separada",p_task_ids:[visit],p_expected_assignments:canonical(target.assignments)});
  assert.ok(assignment);
  assert.equal(await scalar("SELECT count(*) FROM public.usuarios WHERE lower(email)="+q(addr)+";"),"1");
  assert.equal(await scalar("SELECT count(*) FROM auth.users WHERE lower(email)="+q(addr)+";"),"1");
  assert.equal(await scalar("SELECT count(*) FROM public.municipal_user_assignments WHERE user_id="+id+" AND id="+q(assignment)+"::uuid;"),"1");
  assert.equal(await scalar("SELECT count(*) FROM public.municipal_access_audit WHERE assignment_id="+q(assignment)+"::uuid AND action='ASSIGNMENT_SAVE';"),"1");
  assert.equal(await rpc(fresh.cl,"municipal_user_has_task",{p_task_id:visit}),false,"ACS sem lotação segue sem visita efetiva");
  assert.equal((await mailList(addr)).length,1);
  return {contradictoryPayloadDenied:true,oneAccount:true,oneMail:true,noInitialAssignment:true,firstAccessCompleted:true,waitingAllocation:true,separateGrant:true,stillNoVisitWithoutLotacao:true,auditConfirmed:true};
 });
}
console.log("PASS_TOTAL",rows.filter(x=>x.status==="PASSOU").length,"TOTAL",rows.length);
if(rows.some(x=>x.status!=="PASSOU"))process.exitCode=1;
