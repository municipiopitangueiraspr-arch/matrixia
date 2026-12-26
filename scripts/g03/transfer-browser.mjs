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
process.env.VITE_SUPABASE_URL="http://127.0.0.1:9";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-non-secret";
const base="g01-fixture-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");
const port=Number(process.env.G03_TRANSFER_PORT||4265);const out=path.resolve(process.env.G03_TRANSFER_EVIDENCE_DIR||"../g03-evidence/transfer-browser");await mkdir(out,{recursive:true});
let fixture=await setup({g03Transfer:true});let flags={};const [width,height]=(process.env.G03_TRANSFER_VIEWPORT||"1440x900").split("x").map(Number);let server,browser;
try{
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+base+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState,useEffect} from "react";import {createRoot} from "react-dom/client";import {GovernanceFirstAccess} from "./src/components/GovernanceFirstAccess";import {MiaSpace} from "./src/mia/space/MiaSpace";import {NoticeReady} from "./src/mia/LoginTransition";import {supabase} from "./src/lib/supabase";import "./src/index.css";
let actor=1;const uid=(a:number)=>"00000000-0000-4000-8000-"+String(a).padStart(12,"0");
const api=(fn:string,args:any={},filter:any={},limit=500)=>fetch("/g01-api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,fn,args,filter,limit})}).then(r=>r.json());
function builder(fn:string,args:any={}){let filter:any={},limit=500;const b:any={eq:(k:string,v:any)=>{filter[k]=v;return b},limit:(v:number)=>{limit=v;return b},order:()=>b,select:()=>b,then:(ok:any,fail:any)=>api(fn,args,filter,limit).then(ok,fail)};return b;}
(supabase as any).rpc=(fn:string,args:any)=>builder(fn,args);
(supabase as any).from=(table:string)=>({select:()=>builder("table:"+table)});
(supabase.auth as any).getUser=async()=>({data:{user:{id:uid(actor)}},error:null});
Object.defineProperty(supabase,"functions",{value:{invoke:(name:string,options:any)=>api("edge:"+name,options.body)}});
function App(){const [a,setA]=useState(1);const [online,setOnline]=useState(true);const [state,setState]=useState<any>();const [caps,setCaps]=useState<string[]>([]);const [rev,setRev]=useState(0);(window as any).setG01Actor=(n:number)=>{actor=n;setState(null);setA(n);setRev(v=>v+1)};(window as any).setG01Online=setOnline;
useEffect(()=>{let live=true;Promise.all([api("municipal_governance_first_access_status"),api("g01_fixture_effective_acs_tasks"),api("municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})]).then(([st,visit,family])=>{if(live){setState(st.data);setCaps((a===1||a===10)?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:[...(Array.isArray(visit.data)&&visit.data.includes("acs.visita.agendar")?["acs.visita.agendar"]:[]),...(Array.isArray(visit.data)&&visit.data.includes("acs.cadastro.familia_pessoa")?["acs.cadastro.familia_pessoa"]:[])])}});return()=>{live=false}},[a,rev]);
const logOut=()=>{actor=7;setState(null);setA(7);setRev(v=>v+1)};
return <NoticeReady.Provider value={()=>{}}><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada, PostgreSQL PGlite</div>{!state?<p>Validando sessão…</p>:state.status==="PENDENTE"?<GovernanceFirstAccess state={state} onDone={async()=>{setRev(x=>x+1)}} onLogout={async()=>logOut()}/>:state.status==="NOVA_SESSAO"?<button onClick={async()=>{await api("fixture:new_session");setRev(x=>x+1)}}>Entrar novamente (sessão fictícia)</button>:state.status!=="LIBERADO"?<p role="alert">Primeiro acesso indisponível: {state.status}</p>:<MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:a===9?"Bia Teste":"Renan Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(caps),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1||a===10} onOpen={()=>true} onLogout={logOut}/>}</NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:Number(process.env.G03_TRANSFER_PORT||4265),strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(flags.failList&&x.fn==="municipal_governance_list_users_v2")result={data:null,error:{code:"fixture_offline"}};else if(flags.failEffective&&x.fn==="municipal_governance_list_effective_access")result={data:null,error:{code:"fixture_offline"}};else if(flags.lostSave&&x.fn==="municipal_governance_mia_transfer"){await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);result={data:null,error:{code:"fixture_lost_response"}};}else if(flags.failTransfer&&x.fn==="municipal_governance_mia_transfer")result={data:null,error:{code:"fixture_offline"}};else if(x.fn.startsWith("edge:"))result=await handleEdge(fixture,x.actor,x.fn.slice(5),x.args);else if(x.fn==="fixture:new_session"){await fixture.newSession(x.actor);result={data:true,error:null}}else if(x.fn==="table:municipal_modules")result={data:(await fixture.db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_")){if(flags.slowNotices)await new Promise(r=>setTimeout(r,400));result={data:[],error:null};}else result=await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const tests={};const rows=[];
 const heading=(p,t)=>p.getByRole("heading",{name:t,exact:true});
 const button=(p,t)=>p.getByRole("button",{name:t,exact:true});
 const click=(p,t)=>width<1024?button(p,t).tap():button(p,t).click();
 const text=(p,t)=>p.getByText(t,{exact:false}).first().waitFor();
 const goto=async(p,q)=>{await heading(p,"O que vamos fazer hoje?").waitFor();await p.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill(q);await click(p,"Encontrar atividade");};
 const srcId="20000000-0000-4000-8000-000000000001",independent="20000000-0000-4000-8000-000000000002";
 const count=async(sql="SELECT count(*) n FROM municipal_access_audit WHERE action='ASSIGNMENT_TRANSFER'")=>Number((await fixture.db.query(sql)).rows[0].n);
 const noWrite=async()=>assert.equal(await count(),0);
 const openTransfer=async p=>{
  await goto(p,"Transfira Ana da outra secretaria para a Saúde");
  await heading(p,"Quem vai mudar de unidade?").waitFor();
  await p.getByLabel("Nome ou e-mail institucional").fill("ana.silva@example.invalid");
  await click(p,"Consultar");await p.getByRole("button",{name:/Ana Silva/}).click();
  await heading(p,"Qual vínculo deve ser encerrado?").waitFor();
  await p.getByRole("button",{name:/Outra Secretaria · Operador/}).click();
  await heading(p,"Para onde a pessoa vai?").waitFor();
  await p.getByLabel("Unidade de destino").selectOption("ubs-centro");await click(p,"Escolher papel");
  await p.getByLabel("Papel no destino").selectOption("ACS");await click(p,"Escolher módulos");
  await p.getByLabel("Saúde do ACS",{exact:true}).check();await click(p,"Escolher jornadas");
  await p.getByLabel("Agendar visita",{exact:true}).check();await click(p,"Revisar áreas de atuação");
  await heading(p,"Quais áreas de atuação serão registradas?").waitFor();
  await p.getByLabel("UBS Centro",{exact:true}).check();
  await p.getByRole("checkbox",{name:/Revisei as áreas/}).check();await click(p,"Definir vigência");
  await p.getByLabel("Motivo da transferência").fill("Transferência fictícia G03");
  await click(p,"Revisar transferência");await heading(p,"Confira o que vai mudar").waitFor();
 };
 const sourceInactive=async()=>assert.equal(await count(`SELECT count(*) n FROM municipal_user_assignments WHERE id='${srcId}' AND active=false`),1);
 tests.TB01=async p=>{await openTransfer(p);await text(p,"outro(s) vínculo(s) preservado(s)");await click(p,"Confirmar transferência");await heading(p,"Resultado da transferência").waitFor();await heading(p,"Acesso efetivo retornado").waitFor();await text(p,"Transferência registrada pelo servidor.");await sourceInactive();assert.equal(await count(),1);assert.equal(await count(`SELECT count(*) n FROM municipal_user_assignments WHERE id='${independent}' AND active`),1)};
 tests.TB02=async p=>{await openTransfer(p);const command=p.getByLabel("Orientação para esta atividade");await command.fill("Cancela. Agora pode");await p.getByRole("button",{name:"Enviar orientação",exact:true}).click();await heading(p,"Atividade encerrada").waitFor();assert.equal(await p.getByRole("button",{name:"Confirmar transferência",exact:true}).count(),0);await noWrite()};
 tests.TB03=async p=>{await p.evaluate(()=>window.setG01Actor(7));await goto(p,"Transfira Ana da outra secretaria para a Saúde");await text(p,"A Governança não está disponível");assert.equal(fixture.calls.filter(c=>c.actor===7&&c.fn==="municipal_governance_mia_transfer_snapshot").length,0);await noWrite()};
 tests.TB04=async p=>{await openTransfer(p);flags.lostSave=true;await click(p,"Confirmar transferência");await text(p,"Ainda não tenho a confirmação");await sourceInactive();assert.equal(await count(),1);flags.lostSave=false;await click(p,"Conferir estado sem repetir");await text(p,"O estado consultado corresponde");assert.equal(await count(),1)};
 tests.TB05=async p=>{await openTransfer(p);await fixture.db.query("UPDATE municipal_assignment_tasks SET valid_until=current_date WHERE assignment_id=$1",[srcId]);await click(p,"Confirmar transferência");await text(p,"Ainda não tenho a confirmação");await noWrite();assert.equal(await count(`SELECT count(*) n FROM municipal_user_assignments WHERE id='${srcId}' AND active`),1)};
 tests.TB06=async p=>{await openTransfer(p);flags.failTransfer=true;await click(p,"Confirmar transferência");await text(p,"Ainda não tenho a confirmação");await noWrite();assert.equal(await p.getByRole("button",{name:"Confirmar transferência",exact:true}).count(),0);await click(p,"Conferir estado sem repetir");await text(p,"Não encontrei a transferência completa");await noWrite()};
 tests.TB07=async p=>{await goto(p,"Quem tem acesso à Saúde?");await heading(p,"Quem tem acesso?").waitFor();await p.getByLabel("Secretaria ou unidade (inclui subordinadas)").selectOption("ssvs");await p.getByLabel("Módulo",{exact:true}).selectOption("census");await click(p,"Consultar");await heading(p,"Secretário Teste").waitFor();assert.equal(await p.getByRole("heading",{name:"Outro Município",exact:true}).count(),0);await noWrite()};
 tests.TB08=async p=>{await fixture.db.exec(`INSERT INTO municipal_access_audit(actor_user_id,target_user_id,action,details,created_at) VALUES ('00000000-0000-4000-8000-000000000001',2,'ASSIGNMENT_SAVE','{"municipality_id":"00000000-0000-4000-8000-000000000050","justification":"Atribuição sintética"}',now()),('00000000-0000-4000-8000-000000000006',2,'SCOPED_TASK_GRANTS','{"municipality_id":"00000000-0000-4000-8000-000000000050"}',now())`);await goto(p,"O que alterei esta semana?");await heading(p,"O que foi alterado?").waitFor();await heading(p,"Atribuição de acesso registrada").waitFor();assert.equal(await p.getByRole("heading",{name:"Jornadas revisadas",exact:true}).count(),0);await p.getByLabel("Somente minhas alterações").uncheck();await click(p,"Consultar");await heading(p,"Jornadas revisadas").waitFor();await noWrite()};
 const cases=process.env.G03_TRANSFER_CASES?.split(",")||Object.keys(tests);
 for(const id of cases){
  let context,page;const red=[];
  try{await fixture.db.close();fixture=await setup({g03Transfer:true});flags={};
   context=await browser.newContext({serviceWorkers:"block",viewport:{width,height},hasTouch:width<1024});
   await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());
   page=await context.newPage();page.setDefaultTimeout(15000);page.on("pageerror",e=>red.push(e.message));await page.goto("http://127.0.0.1:"+port+"/"+base+".html");await heading(page,"O que vamos fazer hoje?").waitFor();
   await tests[id](page);assert.equal(red.length,0,red.join("; "));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"overflow horizontal");
   await page.screenshot({path:path.join(out,id+".jpg"),type:"jpeg",quality:64,fullPage:true});rows.push({id,viewport:{width,height},status:"PASSOU",mode:"Chromium + PGlite + Auth sintético",calls:fixture.calls,evidence:id+".jpg"});console.log("PASS",id);
  }catch(e){let body="";try{body=(await page.locator("body").innerText()).slice(0,3500);await page.screenshot({path:path.join(out,id+"-red.jpg"),type:"jpeg",quality:64,fullPage:true});}catch{}rows.push({id,viewport:{width,height},status:"FALHOU",mode:"Chromium + PGlite + Auth sintético",observed:e.message,body,calls:fixture.calls,evidence:id+"-red.jpg"});console.error("FAIL",id,e.message)}
  finally{await context?.close()}await writeFile(path.join(out,"matrix-ui.json"),JSON.stringify(rows,null,2));
 }
 console.log("PASS_TOTAL",rows.filter(r=>r.status==="PASSOU").length,"TOTAL",rows.length);
 if(rows.some(r=>r.status==="FALHOU"))process.exitCode=1;
}finally{await browser?.close();await server?.close();await fixture.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
