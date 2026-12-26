import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {setup} from "./db.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-non-secret";
const base="g01-fixture-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");
const out=path.resolve(process.env.G01_EVIDENCE_DIR||"../g01-evidence");await mkdir(out,{recursive:true});
const {db,run,calls}=await setup();let server,browser;
try{
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+base+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState} from "react";import {createRoot} from "react-dom/client";import {MiaSpace} from "./src/mia/space/MiaSpace";import {NoticeReady} from "./src/mia/LoginTransition";import {supabase} from "./src/lib/supabase";import "./src/index.css";
let actor=1;const uid=(a:number)=>"00000000-0000-4000-8000-"+String(a).padStart(12,"0");
const api=(fn:string,args:any={},filter:any={},limit=500)=>fetch("/g01-api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,fn,args,filter,limit})}).then(r=>r.json());
function builder(fn:string,args:any={}){let filter:any={},limit=500;const b:any={eq:(k:string,v:any)=>{filter[k]=v;return b},limit:(v:number)=>{limit=v;return b},order:()=>b,select:()=>b,then:(ok:any,fail:any)=>api(fn,args,filter,limit).then(ok,fail)};return b;}
(supabase as any).rpc=(fn:string,args:any)=>builder(fn,args);
(supabase as any).from=(table:string)=>({select:()=>builder("table:"+table)});
(supabase.auth as any).getUser=async()=>({data:{user:{id:uid(actor)}},error:null});
function App(){const [a,setA]=useState(1);const [online,setOnline]=useState(true);(window as any).setG01Actor=(n:number)=>{actor=n;setA(n)};(window as any).setG01Online=setOnline;return <NoticeReady.Provider value={()=>{}}><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada, PostgreSQL PGlite</div><MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:"Renan Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(a===1?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:[]),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1} onOpen={()=>true} onLogout={()=>setA(7)}/></NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:4211,strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(x.fn==="table:municipal_modules")result={data:(await db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_"))result={data:[],error:null};else result=await run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const context=await browser.newContext({viewport:{width:1440,height:900}});await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4211/")?r.continue():r.abort());
 const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("requestfailed",r=>console.log("REQUEST FAILED",r.url(),r.failure()));page.on("response",r=>{if(r.url().includes("/g01-api"))console.log("API",r.status())});
 await page.goto("http://127.0.0.1:4211/"+base+".html");
 await page.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();
 await page.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill("A Ana vai começar como ACS na UBS Centro. Vê se ela já tem cadastro e me ajuda a liberar as visitas");
 await page.getByRole("button",{name:"Encontrar atividade"}).click();
 await page.getByRole("heading",{name:"Quem vamos consultar?"}).waitFor();
 await page.getByRole("button",{name:"Consultar",exact:true}).click();
 await page.getByRole("button",{name:/Ana Silva/}).waitFor({timeout:12000}).catch(async e=>{console.log(await page.locator("body").innerText(),calls,errors);await page.screenshot({path:path.join(out,"checkpoint-red.png"),fullPage:true});throw e;});await page.getByRole("button",{name:/Ana Costa/}).waitFor();assert.equal((await db.query("SELECT count(*)::int n FROM municipal_user_assignments WHERE user_id=2")).rows[0].n,0);
 await page.screenshot({path:path.join(out,"checkpoint-01-identidade.png"),fullPage:true});
 await page.getByRole("button",{name:/Ana Silva/}).click();await page.getByRole("button",{name:"Criar atribuição"}).click();
 await page.getByRole("heading",{name:"Qual será o papel e a unidade?"}).waitFor().catch(async e=>{console.log(await page.locator("body").innerText());throw e;});await page.getByLabel("Papel",{exact:true}).selectOption("ACS");await page.getByLabel("Unidade",{exact:true}).selectOption("ubs-centro");await page.getByRole("button",{name:"Continuar",exact:true}).click();
 await page.getByLabel("Saúde do ACS",{exact:true}).check();await page.getByLabel("Agendar visita",{exact:true}).check();await page.getByLabel("Registrar visita",{exact:true}).uncheck();await page.getByRole("button",{name:"Continuar",exact:true}).click();
 await page.getByLabel("Justificativa",{exact:true}).fill("Homologação fictícia");
 await page.getByRole("button",{name:"Revisar",exact:true}).click();
 await page.getByRole("heading",{name:"Confira antes de confirmar"}).waitFor();assert.equal((await db.query("SELECT count(*)::int n FROM municipal_user_assignments WHERE user_id=2")).rows[0].n,0);
 await page.screenshot({path:path.join(out,"checkpoint-02-revisao.png"),fullPage:true});
 await page.getByRole("button",{name:"Confirmar atribuição"}).click();
 await page.getByRole("heading",{name:"Acesso efetivo",exact:true}).waitFor();
 await page.getByText("Atribuição confirmada pelo servidor.",{exact:false}).waitFor();
 assert.equal((await db.query("SELECT count(*)::int n FROM municipal_user_assignments WHERE user_id=2")).rows[0].n,1);
 assert.equal((await db.query("SELECT count(*)::int n FROM municipal_access_audit WHERE target_user_id=2")).rows[0].n,1);
 const effective=await run(1,"municipal_governance_list_effective_access",{},{user_id:2});assert.deepEqual(effective.data[0].task_ids,["acs.visita.agendar"]);
 await page.screenshot({path:path.join(out,"checkpoint-03-efetivo.png"),fullPage:true});
 assert.equal(errors.length,0,errors.join("; "));
 await writeFile(path.join(out,"checkpoint-calls.json"),JSON.stringify(calls,null,2));
 console.log("PASS G01 browser path: synthetic hall → Ana homonym selection → review (no write) → guarded real SQL persistence → effective read + audit. No remote calls.");
}finally{await browser?.close();await server?.close();await db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
