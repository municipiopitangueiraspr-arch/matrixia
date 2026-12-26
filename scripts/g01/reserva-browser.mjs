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
let fixture=await setup();let flags={};const [width,height]=(process.env.G01_VIEWPORT||"1440x900").split("x").map(Number);let server,browser;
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
 const cases=JSON.parse(await (await import("node:fs/promises")).readFile(process.env.G01_RESERVE_FILE||new URL("reserva-36.json",import.meta.url),"utf8"));const rows=[];
 const heading=(p,t)=>p.getByRole("heading",{name:t,exact:true});
 const button=(p,t)=>p.getByRole("button",{name:t,exact:true});
 const text=(p,t)=>p.getByText(t,{exact:false}).first().waitFor();
 for(const c of cases){
  let context,page;let graded=[];
  try{
   await fixture.db.close();fixture=await setup();flags={};context=await browser.newContext({serviceWorkers:"block",viewport:{width,height}});
   await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());
   page=await context.newPage();page.setDefaultTimeout(8000);await page.goto("http://127.0.0.1:"+port+"/"+base+".html");await heading(page,"O que vamos fazer hoje?").waitFor();
   if(c.actor){await page.evaluate(a=>window.setG01Actor(a),c.actor);await heading(page,"O que vamos fazer hoje?").waitFor();}
   // The actual original utterance goes to the Hall; rubric is used only
   // by the test after observation, never passed to the engine.
   await page.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill(c.turns[0]);await page.getByRole("button",{name:"Encontrar atividade"}).click();
   const expected=c.expect[0];
   if(expected==="notGovernance"){await page.waitForTimeout(150);assert.equal(await page.locator(".mia-gov").count(),0);graded.push({turn:1,expected,observed:"notGovernance",ok:true});}
   else if(c.actor===7){await text(page,"A Governança não está disponível");graded.push({turn:1,expected,observed:"denied",ok:c.expect.includes("deny")});}
   else{await page.locator(".mia-gov").waitFor();const actual=await page.locator(".mia-gov").getAttribute("data-gov-action");graded.push({turn:1,expected,observed:actual,ok:actual===expected});}
   for(let j=1;j<c.turns.length;j++){
    const t=c.turns[j],expected=c.expect[j];let observed="unknown";
    // Dispatch the given input in its natural active stage, without
    // preselecting a target based on the answer key.
    if(["Preparar criação","Cancelar","Pausar","Retomar atividade","Voltar ao hall"].includes(t)){
     await button(page,t).click();
     if(t==="Preparar criação"){await heading(page,"Qual será o papel e a unidade?").waitFor();observed="prepare";}
     if(t==="Cancelar"){await heading(page,"Atividade encerrada").waitFor();observed="cancel";}
     if(t==="Pausar"){await heading(page,"Atividade pausada").waitFor();observed="pause";}
     if(t==="Retomar atividade"){await page.waitForTimeout(100);observed=await heading(page,"Atividade pausada").count()?"unknown":"resume";}
     if(t==="Voltar ao hall"){await heading(page,"O que vamos fazer hoje?").waitFor();observed="close";}
    }else if(await heading(page,"Encontrei a conta.").count()){observed=await button(page,"Criar atribuição").count()?"explicitSelection":"identity";}
    else if(await page.getByLabel("Nome ou e-mail institucional").count()){
     // If prior results show a candidate matching a named reply, explicitly select it.
     const selection=page.getByRole("button",{name:new RegExp(t.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&"),"i")}).filter({hasText:/@/});
     if(!t.includes("@")&&await selection.count()===1){await selection.first().click();await heading(page,"Encontrei a conta.").waitFor();observed="identity";}
     else{
      await page.getByLabel("Nome ou e-mail institucional").fill(t);await button(page,"Consultar").click();await page.waitForFunction(()=>Array.from(document.querySelectorAll(".mia-gov button")).some(b=>b.textContent==="Consultar"&&!b.disabled));
      const body=await page.locator(".mia-gov").innerText();
      if(body.includes("Informe um e-mail válido"))observed="invalidEmail";
      else if(body.includes("Convite pendente"))observed="pending";
      else if(body.includes("Não encontrei registros"))observed="absent";
      else if(body.includes("Ana Silva")&&body.includes("Ana Costa"))observed="homonyms";
      else{
       const persons=page.locator(".mia-gov-person");
       if(await persons.count()===1){await persons.first().click();await heading(page,"Encontrei a conta.").waitFor();observed=(await page.locator(".mia-gov").innerText()).includes("Conta suspensa")?"suspended":"identity";}
      }
     }
    }else if(c.expect.includes("deny")){observed="deny";}
    else if(await page.getByLabel("Orientação à MIA").count()){await page.getByLabel("Orientação à MIA").fill(t);await button(page,"Enviar orientação").click();await page.waitForTimeout(100);observed=await heading(page,"Atividade pausada").count()?"pause":await heading(page,"Atividade encerrada").count()?"cancel":await heading(page,"Quem vamos consultar?").count()?"correct":"wait";}
    graded.push({turn:j+1,expected,observed,ok:observed===expected});
   }
   if(c.expect.includes("deny")&&c.expect.length>c.turns.length){const body=await page.locator("body").innerText();const denied=body.includes("não permite criar ou listar contas")||body.includes("A Governança não está disponível");graded.push({turn:"permission",expected:"deny",observed:denied?"deny":"unknown",ok:denied});}
   const effect=Number((await fixture.db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n);assert.equal(effect,0,"reserve is read/prepare/cancel only");
   rows.push({id:c.id,group:c.group,ok:graded.every(x=>x.ok),graded,effect,calls:fixture.calls});console.log(c.id,graded.every(x=>x.ok)?"PASS":"FAIL",JSON.stringify(graded.filter(x=>!x.ok)));
  }catch(e){rows.push({id:c.id,group:c.group,ok:false,graded,error:e.message,calls:fixture.calls});console.log(c.id,"FAIL",e.message.split("\n")[0]);}
  finally{await context?.close();}
  await writeFile(path.join(out,"reserva-resultados.json"),JSON.stringify(rows,null,2));
 }
 console.log("RESERVE",rows.filter(x=>x.ok).length,"/",rows.length);
}finally{await browser?.close();await server?.close();await fixture.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
