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
useEffect(()=>{let live=true;Promise.all([api("municipal_governance_first_access_status"),api("g01_fixture_effective_acs_tasks"),api("municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})]).then(([st,visit,family])=>{if(live){setState(st.data);setCaps((a===1||a===10)?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:(Array.isArray(visit.data)?visit.data.filter((t:any)=>typeof t==="string"):[]))}});return()=>{live=false}},[a,rev]);
const logOut=()=>{actor=7;setState(null);setA(7);setRev(v=>v+1)};
return <NoticeReady.Provider value={()=>{}}><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada, PostgreSQL PGlite</div>{!state?<p>Validando sessão…</p>:state.status==="PENDENTE"?<GovernanceFirstAccess state={state} onDone={async()=>{setRev(x=>x+1)}} onLogout={async()=>logOut()}/>:state.status==="NOVA_SESSAO"?<button onClick={async()=>{await api("fixture:new_session");setRev(x=>x+1)}}>Entrar novamente (sessão fictícia)</button>:state.status!=="LIBERADO"?<p role="alert">Primeiro acesso indisponível: {state.status}</p>:<MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:a===9?"Bia Teste":"Renan Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(caps),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1||a===10} onOpen={(i:any)=>{(window as any).lastOpen=i.id;return true}} onLogout={logOut}/>}</NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:Number(process.env.G01_PORT||4211),strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(flags.failList&&x.fn==="municipal_governance_list_users_v2")result={data:null,error:{code:"fixture_offline"}};else if(flags.failEffective&&x.fn==="municipal_governance_list_effective_access")result={data:null,error:{code:"fixture_offline"}};else if(flags.lostSave&&x.fn==="municipal_governance_mia_save_assignment"){await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);result={data:null,error:{code:"fixture_lost_response"}};}else if(x.fn.startsWith("edge:"))result=await handleEdge(fixture,x.actor,x.fn.slice(5),x.args);else if(x.fn==="fixture:new_session"){await fixture.newSession(x.actor);result={data:true,error:null}}else if(x.fn==="table:municipal_modules")result={data:(await fixture.db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_")){if(flags.slowNotices)await new Promise(r=>setTimeout(r,400));result={data:[],error:null};}else result=await fixture.run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const tests={};const rows=[];
 const heading=(p,t)=>p.getByRole("heading",{name:t,exact:true});
 const button=(p,t)=>p.getByRole("button",{name:t,exact:true});
 const click=(p,t)=>width<1024?button(p,t).tap():button(p,t).click();
 const text=(p,t)=>p.getByText(t,{exact:false}).first().waitFor();
 const goto=async(p,q)=>{await heading(p,"O que vamos fazer hoje?").waitFor();await p.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill(q);await click(p,"Encontrar atividade");};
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
 const setupInvite=async(p)=>{await goto(p,"criar usuário bia@example.invalid");await search(p);await click(p,"Preparar criação");await p.getByLabel("Nome completo").fill("Bia Teste");await p.getByLabel("Papel",{exact:true}).selectOption("ACS");await p.getByLabel("Unidade",{exact:true}).selectOption("ubs-centro");await click(p,"Continuar");await moduleTasks(p);await p.getByLabel("Justificativa",{exact:true}).fill("Convite fictício G01");await click(p,"Revisar");await heading(p,"Confira antes de confirmar").waitFor()};
 const command=async(p,q)=>{await p.getByLabel("Orientação à MIA").fill(q);await click(p,"Enviar orientação")};
 const switchActor=async(p,a)=>{await p.evaluate(n=>window.setG01Actor(n),a)};
 const baseDraft={p_assignment_id:null,p_user_id:2,p_org_unit_id:"ubs-centro",p_role_id:"ACS",p_module_ids:["census"],p_active:true,p_valid_from:new Date().toISOString().slice(0,10),p_valid_until:null,p_justification:"fixture",p_task_ids:["acs.visita.agendar","acs.cadastro.familia_pessoa"],p_expected_assignments:[]};
 const seed=async(a={})=>{const r=await fixture.run(1,"municipal_governance_mia_save_assignment",{...baseDraft,...a});assert.equal(r.error,null);return r.data}
 const snapshot=async()=>{const r=await fixture.run(1,"municipal_governance_list_users_v2");return r.data.find(u=>u.user_id===2).assignments.map(a=>({id:a.id,role_id:a.role_id,org_unit_id:a.org_unit_id,module_ids:a.module_ids.slice().sort(),task_ids:a.task_ids.slice().sort(),active:a.active,valid_from:a.valid_from,valid_until:a.valid_until})).sort((x,y)=>x.id.localeCompare(y.id))};


 const context=await browser.newContext({serviceWorkers:"block",viewport:{width,height}});
 await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());
 const p=await context.newPage();p.setDefaultTimeout(8000);
 // Seed explicit authorizations through existing guarded RPC; this is setup
 // in the isolated synthetic DB, never a consequence of a Hall utterance.
 await fixture.db.exec("INSERT INTO municipal_module_tasks VALUES('acs.cadastro.consultar','census','Consultar cadastro','Leitura','RETAGUARDA','cadastro',true,5)");
 const seeded=await fixture.run(1,"municipal_governance_mia_save_assignment",{...baseDraft,p_task_ids:["acs.cadastro.familia_pessoa","acs.cadastro.consultar"]});assert.equal(seeded.error,null);
 const baseline=await count();assert.equal(baseline,1);
 await p.goto("http://127.0.0.1:"+port+"/"+base+".html");await heading(p,"O que vamos fazer hoje?").waitFor();await switchActor(p,2);await heading(p,"O que vamos fazer hoje?").waitFor();
 await goto(p,"Preciso cadastrar uma família");
 await p.waitForFunction(()=>window.lastOpen==="acs.cadastro.familia_pessoa");
 assert.equal(await p.locator(".mia-gov").count(),0);
 rows.push({id:"CARE-01",expected:"ACS family",observed:await p.evaluate(()=>window.lastOpen),pass:true});
 await p.screenshot({path:path.join(out,"CARE-01.jpg"),type:"jpeg",quality:65});
 await p.evaluate(()=>window.lastOpen=null);
 await goto(p,"A Ana já tem cadastro?");
 await text(p,"Qual cadastro você quer consultar");
 assert.equal(await button(p,"Cadastro de servidor").count(),0);
 await click(p,"Cadastro de paciente/cidadão (consultar pessoas)");
 await p.waitForFunction(()=>window.lastOpen==="acs.cadastro.consultar.pessoas");
 assert.equal(await p.locator(".mia-gov").count(),0);
 rows.push({id:"CARE-02",expected:"authorized patient/citizen lookup, no gov lookup",observed:await p.evaluate(()=>window.lastOpen),pass:true});
 await p.screenshot({path:path.join(out,"CARE-02.jpg"),type:"jpeg",quality:65});
 await p.evaluate(()=>window.lastOpen=null);
 await goto(p,"Quero cadastrar uma nova agente de saúde");
 await text(p,"A Governança não está disponível");
 assert.equal(await p.locator(".mia-gov").count(),0);
 assert.equal(await p.evaluate(()=>window.lastOpen),null);
 assert.equal(fixture.calls.filter(c=>c.actor===2&&c.fn==="municipal_governance_list_users_v2").length,0);
 assert.equal(await count(),baseline);
 assert.equal(fixture.mail.length,0);
 rows.push({id:"CARE-03",expected:"ACS cannot create accounts",pass:true});
 await p.screenshot({path:path.join(out,"CARE-03.jpg"),type:"jpeg",quality:65});
 await writeFile(path.join(out,"care-results.json"),JSON.stringify({rows,fixtureCalls:fixture.calls,auditBaseline:baseline,auditAfter:await count()},null,2));
 console.log("PASS_TOTAL",rows.length);
 await context.close();
}finally{await browser?.close();await server?.close();await fixture.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
