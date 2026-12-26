import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {setup} from "./db.mjs";
import {handleEdge} from "./edge.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-non-secret";
const base="g01-fixture-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");
const port=Number(process.env.G01_PORT||4211);const out=path.resolve(process.env.G01_EVIDENCE_DIR||"../g01-evidence");await mkdir(out,{recursive:true});
let fixture=await setup(process.env.G03_ACCESSIBILITY==="1"?{g03Identity:true,accountOnly:true}:{});let flags={};const [width,height]=(process.env.G01_VIEWPORT||"1440x900").split("x").map(Number);let server,browser;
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
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:Number(process.env.G01_PORT||4211),strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(flags.failList&&x.fn==="municipal_governance_list_users_v2")result={data:null,error:{code:"fixture_offline"}};else if(flags.failEffective&&x.fn==="municipal_governance_list_effective_access")result={data:null,error:{code:"fixture_offline"}};else if(flags.lostSave&&x.fn==="municipal_governance_mia_save_assignment"){await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);result={data:null,error:{code:"fixture_lost_response"}};}else if(x.fn.startsWith("edge:"))result=await handleEdge(fixture,x.actor,x.fn.slice(5),x.args);else if(x.fn==="fixture:new_session"){await fixture.newSession(x.actor);result={data:true,error:null}}else if(x.fn==="table:municipal_modules")result={data:(await fixture.db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_")){if(flags.slowNotices)await new Promise(r=>setTimeout(r,400));result={data:[],error:null};}else result=await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const viewport={width:1440,height:900};
 const context=await browser.newContext({viewport,reducedMotion:"reduce",serviceWorkers:"block"});await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());
 const p=await context.newPage();p.setDefaultTimeout(10000);await p.goto("http://127.0.0.1:"+port+"/"+base+".html");await p.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();
 const q=p.getByRole("textbox",{name:"Diga o que você precisa fazer"});await q.fill("A Ana vai começar como ACS na UBS Centro. Verifique o acesso");await q.press("Enter");
 await p.getByRole("heading",{name:"Quem vamos consultar?"}).waitFor();
 assert.equal(await p.evaluate(()=>document.activeElement?.textContent),"Quem vamos consultar?");
 await p.keyboard.press("Tab");
 // Focus navigation is available by keyboard; choose accessible controls by name.
 await p.getByLabel("Nome ou e-mail institucional").focus();await p.getByLabel("Nome ou e-mail institucional").press("End");await p.keyboard.press("Tab");
 assert.equal(await p.evaluate(()=>document.activeElement?.textContent),"Consultar");await p.keyboard.press("Enter");
 await p.getByRole("button",{name:/Ana Silva/}).waitFor();await p.getByRole("button",{name:/Ana Silva/}).focus();await p.keyboard.press("Enter");
 await p.getByRole("heading",{name:"Encontrei a conta."}).waitFor();
 const tree=await p.getByRole("region",{name:"Jornada guiada da Governança"}).ariaSnapshot();assert.ok(tree.includes("Encontrei a conta.")&&tree.includes("Conferir acesso efetivo"));
 await writeFile(path.join(out,"aria-snapshot.txt"),tree);
 await p.screenshot({path:path.join(out,"keyboard-desktop.png"),fullPage:true});
 await p.evaluate(()=>document.documentElement.style.zoom="2");await p.screenshot({path:path.join(out,"zoom-css-200.png"),fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false);
 await p.evaluate(()=>document.documentElement.style.zoom="1");await p.setViewportSize({width:390,height:844});
 await p.locator(".mia-gov-summary summary").click();assert.equal(await p.locator(".mia-gov-summary details").evaluate(e=>e.open),false);
 await p.screenshot({path:path.join(out,"mobile-resumo-recolhido.png"),fullPage:true});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false);
 if(process.env.G03_ACCESSIBILITY==="1"){
  await p.setViewportSize({width:1180,height:820});
  await p.getByRole("button",{name:"Voltar ao hall",exact:true}).focus();await p.keyboard.press("Enter");
  const entry=p.getByRole("textbox",{name:"Diga o que você precisa fazer"});await entry.fill("Desative a conta da Ana");await entry.press("Enter");
  await p.getByRole("button",{name:"Descartar rascunho e iniciar nova"}).focus();await p.keyboard.press("Enter");
  const identity=p.locator(".mia-gov[data-gov-action=activation]");await identity.waitFor();
  await identity.getByLabel("Nome ou e-mail institucional").fill("ana.silva@example.invalid");
  await identity.getByLabel("Nome ou e-mail institucional").focus();await p.keyboard.press("Tab");
  assert.equal(await p.evaluate(()=>document.activeElement?.textContent),"Consultar");await p.keyboard.press("Enter");
  const choice=identity.getByRole("button",{name:/Ana Silva/});await choice.waitFor();await choice.focus();await p.keyboard.press("Enter");
  await identity.getByRole("button",{name:"Revisar suspensão"}).focus();await p.keyboard.press("Enter");
  const reason=identity.getByLabel("Justificativa");await reason.fill("Teste de teclado G03");await reason.focus();
  await p.keyboard.press("Tab");assert.equal(await p.evaluate(()=>document.activeElement?.textContent),"Revisar operação");await p.keyboard.press("Enter");
  await identity.getByRole("button",{name:"Confirmar suspensão"}).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false);
  await p.screenshot({path:path.join(out,"G03-tablet-paisagem-revisao.jpg"),type:"jpeg",quality:68,fullPage:true});
  await p.evaluate(()=>document.documentElement.style.zoom="2");
  await p.screenshot({path:path.join(out,"G03-revisao-zoom-200.jpg"),type:"jpeg",quality:68,fullPage:true});
  const overflow=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,offenders:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+3).slice(0,15).map(e=>({tag:e.tagName,class:e.className?.baseVal||String(e.className),right:Math.round(e.getBoundingClientRect().right)}))}));
  if(overflow.scroll>overflow.viewport+3)console.log("ZOOM_OVERFLOW",JSON.stringify(overflow));
  assert.equal(overflow.scroll>overflow.viewport+3,false);
  await p.evaluate(()=>document.documentElement.style.zoom="1");
  await p.getByRole("button",{name:"Cancelar atividade",exact:true}).focus();await p.keyboard.press("Enter");
  await p.getByRole("heading",{name:"Atividade encerrada"}).waitFor();
  assert.equal(await p.getByRole("button",{name:"Confirmar suspensão"}).count(),0);
  assert.equal(Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n),0);
  console.log("PASS G03 identity keyboard review, landscape tablet, CSS 200%, cancel no write.");
 }
 await context.close();console.log("PASS keyboard entry, heading focus, keyboard navigation, accessibility tree, CSS 200% zoom, collapsible mobile summary. Screen reader hardware not available.");
}finally{await browser?.close();await server?.close();await fixture.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
