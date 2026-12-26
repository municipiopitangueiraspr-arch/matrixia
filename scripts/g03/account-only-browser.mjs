import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {setup} from "../g01/db.mjs";
import {handleEdge} from "../g01/edge.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
process.env.VITE_SUPABASE_URL="http://127.0.0.1:9";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-account";
const base="g03-l08-fixture-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");
const port=Number(process.env.G03_ACCOUNT_PORT||4328);const out=path.resolve(process.env.G03_ACCOUNT_OUT||"../g03-account-browser");await mkdir(out,{recursive:true});
let fixture=await setup({accountOnly:true});let flags={};const [width,height]=(process.env.G03_VIEWPORT||"1440x900").split("x").map(Number);let server,browser;
try{
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+base+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState,useEffect} from "react";import {createRoot} from "react-dom/client";import {GovernanceFirstAccess} from "./src/components/GovernanceFirstAccess";import {GovernancePendingAssignment,isAwaitingAssignments} from "./src/components/GovernancePendingAssignment";import {MiaSpace} from "./src/mia/space/MiaSpace";import {NoticeReady} from "./src/mia/LoginTransition";import {supabase} from "./src/lib/supabase";import "./src/index.css";
let actor=1;const uid=(a:number)=>"00000000-0000-4000-8000-"+String(a).padStart(12,"0");
const api=(fn:string,args:any={},filter:any={},limit=500)=>fetch("/g01-api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,fn,args,filter,limit})}).then(r=>r.json());
function builder(fn:string,args:any={}){let filter:any={},limit=500;const b:any={eq:(k:string,v:any)=>{filter[k]=v;return b},limit:(v:number)=>{limit=v;return b},order:()=>b,select:()=>b,then:(ok:any,fail:any)=>api(fn,args,filter,limit).then(ok,fail)};return b;}
(supabase as any).rpc=(fn:string,args:any)=>builder(fn,args);
(supabase as any).from=(table:string)=>({select:()=>builder("table:"+table)});
(supabase.auth as any).getUser=async()=>({data:{user:{id:uid(actor)}},error:null});
Object.defineProperty(supabase,"functions",{value:{invoke:(name:string,options:any)=>api("edge:"+name,options.body)}});
function App(){const [a,setA]=useState(1);const [online,setOnline]=useState(true);const [state,setState]=useState<any>();const [context,setContext]=useState<any>();const [caps,setCaps]=useState<string[]>([]);const [rev,setRev]=useState(0);(window as any).setG01Actor=(n:number)=>{actor=n;setState(null);setA(n);setRev(v=>v+1)};(window as any).setG01Online=setOnline;
useEffect(()=>{let live=true;Promise.all([api("municipal_governance_first_access_status"),api("g01_fixture_effective_acs_tasks"),api("municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"}),api("municipal_governance_get_my_context")]).then(([st,visit,family,ctx])=>{if(live){setState(st.data);setContext(ctx.data);setCaps((a===1||a===10)?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:[...(Array.isArray(visit.data)&&visit.data.includes("acs.visita.agendar")?["acs.visita.agendar"]:[]),...(Array.isArray(visit.data)&&visit.data.includes("acs.cadastro.familia_pessoa")?["acs.cadastro.familia_pessoa"]:[])])}});return()=>{live=false}},[a,rev]);
const logOut=()=>{actor=7;setState(null);setA(7);setRev(v=>v+1)};
return <NoticeReady.Provider value={()=>{}}><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada, PostgreSQL PGlite</div>{!state?<p>Validando sessão…</p>:state.status==="PENDENTE"?<GovernanceFirstAccess state={state} onDone={async()=>{setRev(x=>x+1)}} onLogout={async()=>logOut()}/>:state.status==="NOVA_SESSAO"?<button onClick={async()=>{await api("fixture:new_session");setRev(x=>x+1)}}>Entrar novamente (sessão fictícia)</button>:state.status!=="LIBERADO"?<p role="alert">Primeiro acesso indisponível: {state.status}</p>:isAwaitingAssignments(context,uid(a))?<GovernancePendingAssignment onRefresh={()=>setRev(v=>v+1)} onLogout={logOut}/>:<MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:a===9?"Bia Teste":"Renan Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(caps),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1||a===10} onOpen={()=>true} onLogout={logOut}/>}</NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:Number(process.env.G03_ACCOUNT_PORT||4328),strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(flags.failList&&x.fn==="municipal_governance_list_users_v2")result={data:null,error:{code:"fixture_offline"}};else if(flags.failEffective&&x.fn==="municipal_governance_list_effective_access")result={data:null,error:{code:"fixture_offline"}};else if(flags.lostSave&&x.fn==="municipal_governance_mia_save_assignment"){await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);result={data:null,error:{code:"fixture_lost_response"}};}else if(x.fn.startsWith("edge:")){result=await handleEdge(fixture,x.actor,x.fn.slice(5),x.args);if(flags.lostEdge&&x.fn==="edge:invite-municipal-user")result={error:{code:"fixture_lost_response"},data:null};}else if(x.fn==="fixture:new_session"){await fixture.newSession(x.actor);result={data:true,error:null}}else if(x.fn==="table:municipal_modules")result={data:(await fixture.db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_")){if(flags.slowNotices)await new Promise(r=>setTimeout(r,400));result={data:[],error:null};}else result=await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const tests={};const rows=[];
 const heading=(p,t)=>p.getByRole("heading",{name:t,exact:true});
 const button=(p,t)=>p.getByRole("button",{name:t,exact:true});
 const click=(p,t)=>width<1024?button(p,t).tap():button(p,t).click();
 const text=(p,t)=>p.getByText(t,{exact:false}).first().waitFor();
 const goto=async(p,q)=>{await heading(p,"O que vamos fazer hoje?").waitFor();await p.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill(q);await click(p,"Encontrar atividade");};
 const beginCreate=async(p,q)=>{await heading(p,"Qual é o e-mail de quem vamos cadastrar?").waitFor();if(q!==undefined)await p.getByLabel("E-mail institucional",{exact:true}).fill(q);await click(p,"Continuar");};
 const search=async(p,q)=>{await heading(p,"Quem vamos consultar?").waitFor();if(q!==undefined)await p.getByLabel("Nome ou e-mail institucional").fill(q);await click(p,"Consultar");};
 const person=async(p,n="Ana Silva")=>{await p.getByRole("button",{name:new RegExp(n)}).click();await heading(p,"Encontrei a conta.").waitFor()};
 const count=async()=>Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n);
 const noWrite=async()=>assert.equal(await count(),0);
 const assignment=async(p,existing=false)=>{
  await goto(p,"liberar acesso para Ana");await search(p,"ana.silva@example.invalid");await person(p);if(existing)await p.getByRole("button",{name:/Revisar ACS/}).first().click();else await click(p,"Criar atribuição");
  await heading(p,"Qual será o papel e a unidade?").waitFor();await p.getByLabel("Papel",{exact:true}).selectOption("ACS");await p.getByLabel("Unidade",{exact:true}).selectOption("ubs-centro");await click(p,"Continuar");
  await heading(p,"Quais atividades a pessoa pode executar?").waitFor();
 };
 const moduleTasks=async(p)=>{await p.getByLabel("Saúde do ACS",{exact:true}).check();await p.getByLabel("Agendar visita",{exact:true}).check();await click(p,"Continuar");await heading(p,"Quando começa e por quê?").waitFor()};
 const review=async(p)=>{await assignment(p);await moduleTasks(p);await p.getByLabel("Justificativa",{exact:true}).fill("Homologação G01");await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor()};
 const setupInvite=async(p)=>{await goto(p,"criar usuário bia@example.invalid");await beginCreate(p);await p.getByLabel("Nome completo").fill("Bia Teste");await p.getByText("Conta com atribuição inicial",{exact:true}).click();await p.getByLabel("Papel",{exact:true}).selectOption("ACS");await p.getByLabel("Unidade",{exact:true}).selectOption("ubs-centro");await click(p,"Continuar");await moduleTasks(p);await p.getByLabel("Justificativa",{exact:true}).fill("Convite fictício G01");await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor()};
 const joint=async(p)=>{await p.getByRole("checkbox",{name:/Autorizo conjuntamente/}).check();};
 const confirmInvite=async(p)=>{await joint(p);await click(p,"Confirmar criação / convite")};
 const command=async(p,q)=>{await p.getByLabel("Orientação à MIA").fill(q);await click(p,"Enviar orientação")};
 const switchActor=async(p,a)=>{await p.evaluate(n=>window.setG01Actor(n),a)};
 const only=async(p,{reason="Criação isolada L08",temporary=false}={})=>{
  await goto(p,"criar usuário bia@example.invalid");await beginCreate(p);
  await p.getByLabel("Nome completo").fill("Bia Teste");
  if(temporary)await p.getByLabel("Forma de criação").selectOption("TEMPORARIA");
  await p.getByRole("radio",{name:"Somente a conta, sem atribuição de acesso"}).check();
  assert.equal(await p.getByLabel("Papel",{exact:true}).count(),0);await click(p,"Continuar");
  await p.getByLabel("Justificativa",{exact:true}).fill(reason);if(reason.length>=3){await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor();}
 };
 const confirmOnly=async p=>{assert.equal(await button(p,"Confirmar somente a conta").isDisabled(),true);await p.getByRole("checkbox",{name:"Autorizo somente a criação da conta, sem atribuição de acesso."}).check();await click(p,"Confirmar somente a conta");};
 const noGrants=async(id=9)=>{assert.equal(Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_user_assignments WHERE user_id=$1",[id])).rows[0].n),0);assert.equal(Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_user_modules WHERE user_id=$1",[id])).rows[0].n),0);assert.equal(Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_user_secretariats WHERE user_id=$1",[id])).rows[0].n),0);};
 const noEffects=async()=>{await noWrite();assert.equal(fixture.mail.length,0);assert.equal(Number((await fixture.db.query("SELECT count(*)::int n FROM usuarios WHERE id>8")).rows[0].n),0);await noGrants();};
 const finish=async(p,id=9)=>{await switchActor(p,id);await heading(p,"Complete seu primeiro acesso").waitFor();await p.getByLabel("Nova senha",{exact:true}).fill("FixtureA123456!");await p.getByLabel("Confirme a senha",{exact:true}).fill("FixtureA123456!");await click(p,"Concluir primeiro acesso");await click(p,"Entrar novamente (sessão fictícia)");await heading(p,"Aguardando liberação de módulos").waitFor();};
 tests["L08-01"]=async p=>{
  await only(p);await noEffects();await confirmOnly(p);await text(p,"Conta criada sem atribuições");await noGrants();assert.equal(fixture.mail.length,1);await finish(p);
  // Pending card uses the same component and eligibility predicate as Home.
  assert.equal(await p.getByRole("button",{name:"Minhas atividades"}).count(),0);
  await p.screenshot({path:path.join(out,"L08-01-pendente.jpg"),type:"jpeg",quality:64,fullPage:true});
  await switchActor(p,1);await goto(p,"liberar acesso para Bia");await search(p,"bia@example.invalid");await person(p,"Bia Teste");await click(p,"Criar atribuição");
  await p.getByLabel("Papel",{exact:true}).selectOption("ACS");await p.getByLabel("Unidade",{exact:true}).selectOption("ubs-centro");await click(p,"Continuar");await moduleTasks(p);await p.getByLabel("Justificativa",{exact:true}).fill("Concessão posterior L08");await click(p,"Revisar");await click(p,"Confirmar atribuição");
  await text(p,"Atribuição confirmada");assert.equal((await fixture.run(9,"municipal_user_has_task",{p_task_id:"acs.visita.agendar"})).data,true);assert.equal((await fixture.run(9,"municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})).data,false);assert.equal(fixture.mail.length,1);
 };
 tests["L08-02"]=async p=>{await only(p,{reason:""});assert.equal(await button(p,"Revisar").isDisabled(),true);await noEffects();};
 tests["L08-03"]=async p=>{await switchActor(p,6);await goto(p,"criar usuário bia@example.invalid");assert.equal(await p.getByRole("button",{name:"Preparar criação"}).count(),0);assert.equal(await p.getByRole("radio",{name:/Somente a conta/}).count(),0);await noEffects();};
 tests["L08-04"]=async p=>{
  await only(p);await p.getByRole("checkbox",{name:/Autorizo somente/}).check();await click(p,"Corrigir resumo");await p.getByLabel("Justificativa",{exact:true}).fill("Justificativa corrigida");await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor();assert.equal(await button(p,"Confirmar somente a conta").isDisabled(),true);await click(p,"Cancelar");await heading(p,"Atividade encerrada").waitFor();await command(p,"pode sim");assert.equal(await button(p,"Confirmar somente a conta").count(),0);await noEffects();
 };
 tests["L08-05"]=async p=>{flags.lostEdge=true;await only(p);await confirmOnly(p);await text(p,"A alteração não está confirmada");await noGrants();assert.equal(fixture.mail.length,1);await click(p,"Reconciliar antes de repetir");await heading(p,"Encontrei a conta.").waitFor();assert.equal(fixture.mail.length,1);assert.equal(await count(),1);};
 tests["L08-06"]=async p=>{await only(p);await confirmOnly(p);await text(p,"Conta criada sem atribuições");await noGrants();await click(p,"Nova consulta");await search(p,"bia@example.invalid");await p.getByRole("button",{name:/Bia Teste/}).waitFor();assert.equal(await button(p,"Preparar criação").count(),0);assert.equal(fixture.mail.length,1);assert.equal(await count(),1);};
 tests["L08-07"]=async p=>{await only(p,{temporary:true});await confirmOnly(p);await text(p,"Conta criada sem atribuições");await p.getByRole("dialog",{name:"Credencial provisória"}).waitFor();assert.equal(await p.getByLabel("Senha provisória").getAttribute("type"),"password");await click(p,"Fechar credencial");await noGrants();assert.equal(fixture.mail.length,0);};
 tests["G53-G03"]=async p=>{await setupInvite(p);await joint(p);await command(p,"autorizo só o convite");await text(p,"Vou preparar somente a conta e o convite");await noEffects();assert.equal(await button(p,"Confirmar criação / convite").count(),0);assert.equal(await p.getByRole("radio",{name:/Somente a conta/}).isChecked(),true);await click(p,"Continuar");await p.getByLabel("Justificativa",{exact:true}).fill("Somente convite L08");await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor();assert.equal(await button(p,"Confirmar somente a conta").isDisabled(),true);await noEffects();await confirmOnly(p);await text(p,"Conta criada sem atribuições");await noGrants();assert.equal(fixture.mail.length,1);assert.equal(await count(),1);};
 const requested=process.env.G03_ACCOUNT_CASES?.split(",")||Object.keys(tests);
 for(const id of requested){
  let context,page;const red=[];
  try{
   await fixture.db.close();fixture=await setup({accountOnly:true});flags={};
   context=await browser.newContext({serviceWorkers:"block",viewport:{width,height},hasTouch:width<1024});await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());
   page=await context.newPage();page.setDefaultTimeout(12000);page.on("pageerror",e=>red.push(e.message));
   await page.goto("http://127.0.0.1:"+port+"/"+base+".html");await heading(page,"O que vamos fazer hoje?").waitFor();
   await tests[id](page);assert.equal(red.length,0,red.join("; "));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"overflow horizontal");
   await page.screenshot({path:path.join(out,id+".jpg"),type:"jpeg",quality:64,fullPage:true});
   rows.push({id,viewport:{width,height},status:"PASSOU",mode:"UI real + PGlite + Auth/email sintéticos",observed:"Asserções UI, estado e efeitos aprovadas",calls:fixture.calls,evidence:id+".jpg"});console.log("PASS",id);
  }catch(e){let body="";try{
     // Never capture a provisional password or a first-access credential.
     await page.getByRole("button",{name:"Fechar credencial"}).click({timeout:250}).catch(()=>{});await page.locator('input[type=password]').evaluateAll(xs=>xs.forEach(x=>x.value="")).catch(()=>{});
     body=(await page.locator("body").innerText()).slice(0,2000);await page.screenshot({path:path.join(out,id+"-red.jpg"),type:"jpeg",quality:64,fullPage:true});
    }catch{}rows.push({id,viewport:{width,height},status:"FALHOU",mode:"UI real + PGlite + Auth/email sintéticos",observed:e.message,body,evidence:id+"-red.jpg",calls:fixture.calls});console.log("FAIL",id,e.message.split("\n")[0]);}
  finally{await context?.close();}
  await writeFile(path.join(out,"account-only-browser.json"),JSON.stringify(rows,null,2));
 }
 console.log("PASS_TOTAL",rows.filter(r=>r.status==="PASSOU").length,"FAIL",rows.filter(r=>r.status==="FALHOU").length);if(rows.some(r=>r.status==="FALHOU"))process.exitCode=1;
}finally{await browser?.close();await server?.close();await fixture.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
