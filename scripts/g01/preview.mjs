import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {setup} from "./db.mjs";
import {handleEdge} from "./edge.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-non-secret";
const base="g01-fixture-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");

const fixture=await setup();const {db,run,calls}=fixture;let server,browser;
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
useEffect(()=>{let live=true;Promise.all([api("municipal_governance_first_access_status"),api("g01_fixture_effective_acs_tasks"),api("municipal_user_has_task",{p_task_id:"acs.cadastro.familia_pessoa"})]).then(([st,visit,family])=>{if(live){setState(st.data);setCaps(a===1?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:[...(Array.isArray(visit.data)&&visit.data.includes("acs.visita.agendar")?["acs.visita.agendar"]:[]),...(Array.isArray(visit.data)&&visit.data.includes("acs.cadastro.familia_pessoa")?["acs.cadastro.familia_pessoa"]:[])])}});return()=>{live=false}},[a,rev]);
const logOut=()=>{actor=7;setState(null);setA(7);setRev(v=>v+1)};
return <NoticeReady.Provider value={()=>{}}><div style={{padding:8,borderBottom:"1px solid #dedede"}}><label>Conta fictícia para ensaio <select value={a} onChange={e=>(window as any).setG01Actor(Number(e.target.value))}><option value="1">Administrador</option><option value="6">Secretário</option><option value="7">Operador</option><option value="9">Bia (após convite)</option></select></label></div><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada, PostgreSQL PGlite</div>{!state?<p>Validando sessão…</p>:state.status==="PENDENTE"?<GovernanceFirstAccess state={state} onDone={async()=>{setRev(x=>x+1)}} onLogout={async()=>logOut()}/>:state.status==="NOVA_SESSAO"?<button onClick={async()=>{await api("fixture:new_session");setRev(x=>x+1)}}>Entrar novamente (sessão fictícia)</button>:state.status!=="LIBERADO"?<p role="alert">Primeiro acesso indisponível: {state.status}</p>:<MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:a===9?"Bia Teste":"Renan Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(caps),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1} onOpen={()=>true} onLogout={logOut}/>}</NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port:4211,strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g01-local-api",configureServer(server){server.middlewares.use("/g01-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;if(x.fn.startsWith("edge:"))result=await handleEdge(fixture,x.actor,x.fn.slice(5),x.args);else if(x.fn==="fixture:new_session"){await fixture.newSession(x.actor);result={data:true,error:null}}else if(x.fn==="table:municipal_modules")result={data:(await db.query("SELECT id,label,is_ready FROM municipal_modules")).rows,error:null};else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_"))result={data:[],error:null};else result=await run(x.actor,x.fn,x.args,x.filter,x.limit);res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}))}});}}]});
 await server.listen();
 console.log("PREVIA LOCAL FICTÍCIA: http://127.0.0.1:4211/"+base+".html");
 console.log("Nenhum serviço municipal conectado. Ctrl+C encerra.");
 await new Promise(resolve=>{process.once("SIGINT",resolve);process.once("SIGTERM",resolve)});
}finally{await server?.close();await db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
