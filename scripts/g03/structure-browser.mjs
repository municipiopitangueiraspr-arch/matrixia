import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {setup,uid} from "../g01/db.mjs";
import {applyStructureFixture,structureRpc} from "./structure-fixture.mjs";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
if(!process.env.VITE_SUPABASE_URL?.startsWith("http://127.0.0.1:")||!process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("synthetic-"))throw Error("Local sandbox endpoint and synthetic key required");
const base="g03-structure-"+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),html=path.join(root,"client",base+".html"),source=path.join(root,"client",base+".tsx");
const port=Number(process.env.G03_STRUCTURE_PORT||4246),out=path.resolve(process.env.G03_STRUCTURE_BROWSER_RESULT||"../g03-structure-browser");await mkdir(out,{recursive:true});
const [width,height]=(process.env.G03_STRUCTURE_VIEWPORT||"1440x900").split("x").map(Number);let f,server,browser,flags={},calls=[];
async function fresh(){await f?.db.close();f=await setup();if((await f.db.query("SELECT to_regprocedure('public.municipal_governance_mia_structure_context()') AS p")).rows[0].p===null)await applyStructureFixture(f.db);flags={};calls=[];}
async function rpc(actor,fn,args){
 await f.db.exec("RESET ROLE");await f.db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.session_id',$2,false)",[uid(actor),f.sessions.get(actor)||""]);await f.db.exec("SET ROLE authenticated");
 try{const [,params]=structureRpc[fn],vals=params.map(([k,t])=>t==="jsonb"?JSON.stringify(args[k]):args[k]??null);
  const sq="SELECT public."+fn+"("+params.map(([,t],i)=>"$"+(i+1)+"::"+t).join(",")+") AS value";
  return {data:(await f.db.query(sq,vals)).rows[0].value,error:null};
 }catch(e){return {data:null,error:{code:e.code||"fixture",message:e.message}};}finally{await f.db.exec("RESET ROLE");}
}
async function data(sql,p=[]){await f.db.exec("RESET ROLE");return (await f.db.query(sql,p)).rows;}
const readCount=async()=>Number((await data("SELECT count(*)::int n FROM municipal_access_audit"))[0].n);
try{
 await fresh();
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+base+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState,useEffect} from "react";import {createRoot} from "react-dom/client";import {MiaSpace} from "./src/mia/space/MiaSpace";import {NoticeReady} from "./src/mia/LoginTransition";import {supabase} from "./src/lib/supabase";import "./src/index.css";
let actor=1;const uid=(a:number)=>"00000000-0000-4000-8000-"+String(a).padStart(12,"0");
const api=(fn:string,args:any={},filter:any={},limit=500)=>fetch("/g03-structure-api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,fn,args,filter,limit})}).then(r=>r.json());
function builder(fn:string,args:any={}){let filter:any={},limit=500;const b:any={eq:(k:string,v:any)=>{filter[k]=v;return b},limit:(v:number)=>{limit=v;return b},order:()=>b,select:()=>b,then:(ok:any,fail:any)=>api(fn,args,filter,limit).then(ok,fail)};return b;}
(supabase as any).rpc=(fn:string,args:any)=>builder(fn,args);
(supabase as any).from=(table:string)=>({select:()=>builder("table:"+table)});
(supabase.auth as any).getUser=async()=>({data:{user:{id:uid(actor)}},error:null});
function App(){const [a,setA]=useState(1);const [online,setOnline]=useState(true);(window as any).setG03Actor=(n:number)=>{actor=n;setA(n)};(window as any).setG03Online=setOnline;
return <NoticeReady.Provider value={()=>{}}><div role="status" style={{background:"#fdf3cd",padding:8,textAlign:"center"}}>HOMOLOGAÇÃO ISOLADA · dados fictícios · autenticação simulada · PGlite</div><MiaSpace key={a} user={{id:uid(a),email:"teste@example.invalid",user_metadata:{name:"Servidor sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} enableGovernanceJourney access={{capabilities:new Set(a===1?["mia.admin.governance"]:a===6?["mia.admin.health-grants"]:[]),online}} municipalityKey="municipio-ficticio" canOpenLegacy={a===1} onOpen={(i:any)=>{(window as any).lastOpen=i.id;return true}} onLogout={()=>{actor=7;setA(7)}}/></NoticeReady.Provider>;}
createRoot(document.getElementById("root")!).render(<App/>);
`,{flag:"wx"});
 server=await createServer({base:"/",server:{host:"127.0.0.1",port,strictPort:true,hmr:false,watch:{ignored:["**/client/src/**"]}},logLevel:"error",plugins:[{name:"g03-structure-local-api",configureServer(s){s.middlewares.use("/g03-structure-api",async(req,res)=>{try{let body="";for await(const chunk of req)body+=chunk;const x=JSON.parse(body);let result;
 if(structureRpc[x.fn]){if(flags.failRead&&x.fn==="municipal_governance_mia_structure_context")result={data:null,error:{code:"fixture_offline"}};else{result=await f.serial(()=>rpc(x.actor,x.fn,x.args));if(flags.lostResponse&&x.fn.includes("_mia_save_")&&!result.error){flags.lostResponse=false;result={data:null,error:{code:"fixture_lost_response"}};}}}
 else if(x.fn==="table:municipal_modules")result={data:await data("SELECT id,label,is_ready FROM municipal_modules"),error:null};
 else if(x.fn==="municipal_governance_list_active_internal_notices"||x.fn.startsWith("health_"))result={data:[],error:null};
 else result=await f.run(x.actor,x.fn,x.args,x.filter,x.limit);
 calls.push({actor:x.actor,fn:x.fn,error:result.error?.code||null});res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));}catch(e){res.statusCode=500;res.end(JSON.stringify({error:{message:e.message}}));}});}}]});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const heading=(p,t)=>p.getByRole("heading",{name:t,exact:true});
 const button=(p,t)=>p.getByRole("button",{name:t,exact:true});
 const click=(p,t)=>width<1024?button(p,t).tap():button(p,t).click();
 const text=(p,t)=>p.getByText(t,{exact:false}).first().waitFor();
 const goto=async(p,q)=>{await heading(p,"O que vamos fazer hoje?").waitFor();await p.getByRole("textbox",{name:"Diga o que você precisa fazer"}).fill(q);await click(p,"Encontrar atividade");};
 const openOrg=async p=>{await goto(p,"Quero criar uma unidade administrativa");await heading(p,"Qual unidade você quer consultar?").waitFor();await p.getByRole("button",{name:/^Prefeitura/}).waitFor();};
 const openModule=async(p,q="Desativar módulo Compras")=>{await goto(p,q);await heading(p,"Qual módulo você quer consultar?").waitFor();};
 const unitDraft=async(p,options={})=>{
  await openOrg(p);await click(p,"Criar nova unidade");await p.getByLabel("Nome da unidade").fill(options.name||"Unidade G03");await click(p,"Continuar");
  await p.getByLabel("Código oficial da unidade").fill(options.code||"G03");await click(p,"Continuar");
  await p.getByLabel("Tipo de unidade").selectOption("DEPARTAMENTO");await click(p,"Continuar");
  await p.getByLabel("Unidade superior",{exact:true}).selectOption("outra");await click(p,"Continuar");
  await p.getByLabel("Descrição (opcional)").fill("Descrição sintética");await click(p,"Continuar");await click(p,"Continuar");
 };
 const review=async p=>{await heading(p,"Qual é o motivo desta mudança?").waitFor();await p.getByLabel("Motivo da alteração").fill("Homologação sintética");await click(p,"Revisar alteração");await heading(p,"Confira antes de confirmar").waitFor();};
 const moduleDraft=async p=>{await openModule(p);await p.getByRole("button",{name:/^Compras/}).click();await click(p,"Revisar indisponibilização");await review(p);};
 const moduleReady=async()=>Boolean((await data("SELECT is_ready FROM municipal_modules WHERE id='compras'"))[0].is_ready);
 const newCount=async()=>Number((await data("SELECT count(*)::int n FROM municipal_org_units WHERE code='G03'"))[0].n);
 const countSaves=()=>calls.filter(c=>c.fn.includes("_mia_save_")).length;
 const result=async p=>{await click(p,"Confirmar alteração");await heading(p,"Resultado da atividade").waitFor();};
 const tests={
  "L06-F01":async p=>{await unitDraft(p);await review(p);await result(p);await text(p,"Alteração confirmada pelo servidor");assert.equal(await newCount(),1);assert.equal(Number((await data("SELECT count(*)::int n FROM municipal_user_assignments a JOIN municipal_org_units u ON a.org_unit_id=u.id WHERE u.code='G03'"))[0].n),0);assert.equal(countSaves(),1);},
  "L06-F02":async p=>{await unitDraft(p,{code:"SMS",name:"Duplicata"});await text(p,"Já existe unidade com esse código");assert.equal(await newCount(),0);assert.equal(countSaves(),0);},
  "L06-F03":async p=>{await p.evaluate(()=>window.setG03Actor(7));await goto(p,"Consulte a estrutura organizacional");await p.waitForTimeout(500);assert.equal(await p.locator(".mia-gov[data-gov-action=organization]").count(),0);assert.equal(calls.filter(c=>c.fn==="municipal_governance_mia_structure_context").length,0);assert.equal(await readCount(),0);},
  "L06-F04":async p=>{await unitDraft(p);await review(p);await click(p,"Cancelar atividade");await heading(p,"Atividade encerrada").waitFor();assert.equal(await button(p,"Confirmar alteração").count(),0);assert.equal(await newCount(),0);assert.equal(countSaves(),0);},
  "L06-F05":async p=>{await unitDraft(p);await review(p);flags.lostResponse=true;await result(p);await text(p,"Não consegui confirmar");await click(p,"Consultar situação antes de repetir");await text(p,"Não repeti a operação");assert.equal(await newCount(),1);assert.equal(countSaves(),1);},
  "L06-F06":async p=>{await unitDraft(p);await review(p);await f.db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false); UPDATE municipal_org_units SET name='Outra Secretaria concorrente',updated_at=now() WHERE id='outra'");await result(p);await text(p,"Não consegui confirmar");assert.equal(await newCount(),0);assert.equal(countSaves(),1);assert.ok(calls.some(c=>c.error==="40001"));},
  "L07-F01":async p=>{const before=Number((await data("SELECT count(*)::int n FROM municipal_assignment_modules WHERE module_id='compras'"))[0].n);await moduleDraft(p);await result(p);await text(p,"Alteração confirmada pelo servidor");assert.equal(await moduleReady(),false);assert.equal(Number((await data("SELECT count(*)::int n FROM municipal_assignment_modules WHERE module_id='compras'"))[0].n),before);assert.equal(countSaves(),1);},
  "L07-F02":async p=>{await openModule(p,"Ativar módulo futuro");await p.getByLabel("Nome do módulo").fill("futuro");await p.getByRole("button",{name:/^Módulo futuro/}).click();await text(p,"Implantação técnica não confirmada");assert.equal(await button(p,"Revisar disponibilização").isDisabled(),true);assert.equal(countSaves(),0);},
  "L07-F03":async p=>{await p.evaluate(()=>window.setG03Actor(6));await goto(p,"Desativar módulo Compras");await p.waitForTimeout(500);assert.equal(await p.locator(".mia-gov[data-gov-action=availability]").count(),0);assert.equal(calls.filter(c=>c.fn==="municipal_governance_mia_structure_context").length,0);assert.equal(await readCount(),0);},
  "L07-F04":async p=>{await moduleDraft(p);await click(p,"Cancelar atividade");await heading(p,"Atividade encerrada").waitFor();assert.equal(await button(p,"Confirmar alteração").count(),0);assert.equal(await moduleReady(),true);assert.equal(countSaves(),0);},
  "L07-F05":async p=>{await moduleDraft(p);flags.lostResponse=true;await result(p);await text(p,"Não consegui confirmar");await click(p,"Consultar situação antes de repetir");await text(p,"Não repeti a operação");assert.equal(await moduleReady(),false);assert.equal(countSaves(),1);},
  "L07-F06":async p=>{await moduleDraft(p);await f.db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false); UPDATE municipal_modules SET label='Compras concorrente',updated_at=now() WHERE id='compras'");await result(p);await text(p,"Não consegui confirmar");assert.equal(await moduleReady(),true);assert.ok(calls.some(c=>c.error==="40001"));assert.equal(countSaves(),1);},
 };
 const selected=(process.env.G03_STRUCTURE_ONLY||"").split(",").filter(Boolean);const rows=[];
 for(const [id,test] of Object.entries(tests)){
  if(selected.length&&!selected.includes(id))continue;
  let page,context,observed,error;
  try{await fresh();context=await browser.newContext({serviceWorkers:"block",viewport:{width,height},hasTouch:width<1024,isMobile:false});await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:"+port+"/")?r.continue():r.abort());page=await context.newPage();page.setDefaultTimeout(8000);await page.goto("http://127.0.0.1:"+port+"/"+base+".html");
   await test(page);observed=(await page.locator("body").innerText()).slice(0,2000);
  }catch(e){error=String(e);observed=await page?.locator("body").innerText().catch(()=>null);}
  finally{if(page)await page.screenshot({path:path.join(out,id+".jpg"),type:"jpeg",quality:60,fullPage:true}).catch(()=>{});await context?.close();}
  rows.push({id,viewport:`${width}x${height}`,status:error?"FALHOU":"PASSOU",observed,error,calls:calls.slice(),capture:id+".jpg",mode:"MiaSpace Hall + PGlite; Auth e RPC legado save_module simulados"});
  console.log(error?"FAIL":"PASS",id,error?.split("\n")[0]||"");
  await writeFile(path.join(out,"results.json"),JSON.stringify(rows,null,2));
 }
 console.log("PASS_TOTAL",rows.filter(x=>x.status==="PASSOU").length,"/",rows.length);
 if(rows.some(x=>x.status!=="PASSOU"))process.exitCode=1;
}finally{await browser?.close();await server?.close();await f?.db.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{});}
