// Real Chromium IndexedDB, WebCrypto, reload and network loss. A synthetic
// stand-alone fixture mounts the ACS offline workspace. No municipal access.
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {build} from "vite";
import tailwindcss from "@tailwindcss/vite";
import {mkdir,mkdtemp,writeFile,readFile,readdir,rm} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const {buildStaticShellWorker}=await import(pathToFileURL(path.resolve(process.env.ACS_WORKER_MODULE||path.join(root,"server/_core/staticPwa.ts"))).href);
const user=randomUUID(),other=randomUUID(),person=randomUUID(),municipality_id=randomUUID(),microarea_id=randomUUID(),map_version_id=randomUUID();
const context={municipality_id,municipio_id:randomUUID(),microarea_id,map_version_id,assignment_id:randomUUID(),microarea_code:"01",microarea_name:"Microárea de teste",team_name:"Equipe de teste",establishment_name:"UBS de teste"};
const marker="PESSOA-SINTETICA-"+randomUUID(),note1="MOTIVO-OFFLINE-"+randomUUID(),note2="MOTIVO-CONFLITO-"+randomUUID(),secret="SegredoTeste-"+randomUUID();
const task="acs.visita.agendar",tasks=[task,"acs.visita.consultar"];
const called=[],mutationIds=new Set();let mutationCount=0,currentUser=user,deny=false,server,browser,checks=0;const confirmations=new Map();let incompleteOnce=true;
const pass=s=>{console.log("PASS",s);checks++};
const dir=await mkdtemp(path.join(root,".acs-offline-browser-")),dist=path.join(dir,"dist");
const evidence=process.env.OFFLINE_EVIDENCE_DIR;
if(evidence)await mkdir(evidence,{recursive:true});
async function screenshot(page,name){if(evidence)await page.screenshot({path:path.resolve(evidence,name+".png"),fullPage:true});}
try{
 await writeFile(path.join(dir,"index.html"),'<html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="./fixture.tsx"></script></html>');
 await writeFile(path.join(dir,"fixture.tsx"),[
 'import React from "react";import {createRoot} from "react-dom/client";import "../client/src/index.css";',
 'import {AcsOfflineWorkspace,AcsOfflineEntry} from "../client/src/components/acs/AcsOfflineEntry";',
 'import * as vault from "../client/src/lib/acsSecureOffline";import * as queue from "../client/src/lib/acsOfflineQueue";import {prepareOfflineVault} from "../client/src/lib/acsOfflinePrepare";',
 'import {supabase} from "../client/src/lib/supabase";',
 '(supabase as any).rpc=async(name:string,args:any={})=>fetch("/matrixia/fixture/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,args})}).then(r=>r.json());',
 '(supabase.auth as any).getUser=async()=>fetch("/matrixia/fixture/auth").then(r=>r.json());',
 '(window as any).__offlineTest={...vault,...queue,prepareOfflineVault};',
 'createRoot(document.getElementById("root")!).render(location.pathname.endsWith("acs-offline")?<AcsOfflineEntry/>:<AcsOfflineWorkspace userId={'+JSON.stringify(user)+'}/>);',
 'void navigator.serviceWorker.register("/matrixia/sw.js",{scope:"/matrixia/"});'
 ].join("\n"));
 process.env.VITE_SUPABASE_URL="https://invalid.synthetic.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-not-secret";
 await build({configFile:false,plugins:[tailwindcss()],root:dir,base:"/matrixia/",resolve:{alias:{"@":path.join(root,"client/src")}},esbuild:{jsx:"automatic"},build:{outDir:dist,emptyOutDir:true},logLevel:"error"});
 const assets=(await readdir(path.join(dist,"assets"))).map(f=>"assets/"+f);
 await writeFile(path.join(dist,"sw.js"),buildStaticShellWorker("/matrixia/","offline-test-"+randomUUID(),["index.html",...assets]));
 const json=(res,value)=>{res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(value))};
 server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(pathname==="/matrixia/fixture/auth")return json(res,{data:{user:{id:currentUser}},error:null});
  if(pathname==="/matrixia/fixture/private")return json(res,{marker});
  if(pathname==="/matrixia/fixture/rpc"){
   let body="";for await(const c of req)body+=c;
   let {name,args}=JSON.parse(body);called.push({name,args});
   if(name==="health_acs_offline_replay"){assert.equal(args.p_task,task);name=args.p_rpc;args=args.p_args;}
   switch(name){
    case "health_acs_offline_runtime":return json(res,{data:{userId:currentUser,context,tasks:deny?["acs.visita.consultar"]:tasks},error:null});
    case "health_acs_offline_lease":{const now=Date.now();return json(res,{data:{version:1,scopeRevision:"a".repeat(64),userId:currentUser,context,tasks:deny?["acs.visita.consultar"]:tasks,issuedAt:now-1000,expiresAt:now+60*60*1000},error:null})}
    case "health_acs_agenda":return json(res,{data:args.p_offset?[]:[{id:randomUUID(),kind:"VISITA",subject_type:"PESSOA",subject_id:person,label:marker,due_date:"2027-01-01",reason:"Teste",status:"ABERTA",version:1,urgency:"PROXIMO"}],error:null});
    case "health_acs_plan_visit":{
     mutationCount++;assert.ok(/^[0-9a-f-]{36}$/i.test(args.p_operation));assert.equal(args.p_subject,person);mutationIds.add(args.p_operation);
     if(args.p_reason===note2)return json(res,{data:null,error:{code:"40001",message:"Fixture stale revision"}});
     let receipt=confirmations.get(args.p_operation);if(!receipt){receipt={id:randomUUID(),version:1,status:"ABERTA",synced_at:new Date().toISOString()};confirmations.set(args.p_operation,receipt);}
     if(incompleteOnce){incompleteOnce=false;const {synced_at,...incomplete}=receipt;return json(res,{data:incomplete,error:null});}
     return json(res,{data:receipt,error:null});
    }
    default:return json(res,{data:null,error:{code:"42501",message:"Unexpected synthetic RPC"}});
   }
  }
  const name=pathname==="/matrixia/"||pathname==="/matrixia/acs-offline"?"index.html":pathname.replace(/^\/matrixia\//,"");
  const dest=path.resolve(dist,name);if(!dest.startsWith(dist+path.sep)){res.writeHead(404);return res.end()}
  try{const contents=await readFile(dest);res.writeHead(200,{"Content-Type":({".html":"text/html",".js":"application/javascript",".css":"text/css"})[path.extname(dest)]||"application/octet-stream"});res.end(contents)}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true});
 await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/matrixia/");await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const workspace=page.getByRole("region",{name:"Trabalho offline"});
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);
 await workspace.getByLabel("Repita a frase").fill(secret);
 await workspace.getByRole("button",{name:"Preparar dados autorizados"}).click();
 await workspace.getByText("Atividades preparadas neste dispositivo.",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.__offlineTest.rememberedOfflineOwner()),user);
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u).subjects.length,user),1);
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),other),null);
 assert.equal(mutationCount,0);
 pass("preparação confirma sessão, escopo e dados limitados; outro titular não abre");
 await page.evaluate(()=>fetch("/matrixia/fixture/private").then(r=>r.json()));
 for(const [w,h,mode] of [[1440,900,"desktop"],[1180,820,"tablet-landscape"],[820,1180,"tablet-portrait"],[390,844,"smartphone"]]){
  await page.setViewportSize({width:w,height:h});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,"offline "+mode+" overflow");
  assert.match(await workspace.evaluate(el=>getComputedStyle(el).fontFamily),/DM Sans|Arial/);
  await screenshot(page,"01-preparado-"+mode);
 }
 await page.setViewportSize({width:820,height:1180});
 pass("interface offline com CSS MatrixIA em quatro dimensões sem overflow");
 const urlsBefore=await page.evaluate(async()=>{const result=[];for(const n of await caches.keys())for(const k of await (await caches.open(n)).keys())result.push(k.url);return result.sort()});
 assert.ok(!urlsBefore.some(k=>k.includes("/fixture/")));
 await ctx.setOffline(true);
 await page.goto(origin+"/matrixia/acs-offline");
 await workspace.getByText("Desbloquear dados do dispositivo").waitFor();
 assert.ok(await page.evaluate(()=>navigator.onLine===false));
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill("errado-segredo-de-teste");
 await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByRole("alert").waitFor();
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);
 await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByText("Cofre desbloqueado.",{exact:true}).waitFor();
 pass("navegação offline real pela service worker; frase errada não abre e correta decifra");
 // Exactly one authorized operational journey. Both entries are made through
 // the real UI rather than directly seeding the persistence layer.
 async function plan(reason){
  const form=workspace.locator(".acs-offline-form");
  await form.getByLabel("O que precisa fazer?").selectOption(task);
  await form.getByRole("button",{name:"Continuar",exact:true}).click();
  await form.getByLabel("Quem será atendido?").selectOption("PESSOA:"+person);
  await form.getByRole("button",{name:"Continuar",exact:true}).click();
  await form.getByLabel("Quando pretende voltar?").fill("2027-01-01");
  await form.getByLabel("Descreva a atividade").fill(reason);
  await form.getByRole("button",{name:"Revisar",exact:true}).click();
  await form.getByRole("button",{name:"Guardar neste dispositivo",exact:true}).click();
  await form.getByLabel("O que precisa fazer?").waitFor();
 }
 await plan(note1);await plan(note2);
 await workspace.getByText("Fila de atividades (2 pendentes ou em revisão)",{exact:true}).waitFor();
 assert.equal(mutationCount,0);await screenshot(page,"02-fila-offline");
 pass("duas operações pela jornada visual protegidas localmente sem RPC de mutação desconectado");
 const audit=await page.evaluate(async()=>{
  const dbs=await indexedDB.databases(),records=[];
  for(const {name} of dbs){
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
   for(const store of db.objectStoreNames){
    const values=await new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    records.push({name,store,values:values.map(v=>({keys:Object.keys(v).sort(),serialized:JSON.stringify(v,(_,x)=>x instanceof ArrayBuffer?Array.from(new Uint8Array(x)):x),cipherLength:v.ciphertext?.byteLength??0,rawCipherText:v.ciphertext instanceof ArrayBuffer?new TextDecoder().decode(v.ciphertext):null}))});
   }db.close();
  }
  const cache=[];for(const name of await caches.keys()){const c=await caches.open(name);for(const k of await c.keys()){const res=await c.match(k);cache.push({url:k.url,text:await res.text()})}}
  return {storage:JSON.stringify([localStorage,sessionStorage]),records,cache}
 });
 const all=JSON.stringify(audit);
 for(const value of [marker,note1,note2,secret,person])assert.ok(!all.includes(value),"nominal marker not permitted in flat persistence");
 const vault=audit.records.find(r=>r.name==="matrixia-acs-secure-v1"&&r.store==="vaults");
 assert.ok(vault&&vault.values.length===1&&vault.values[0].cipherLength>100);
 assert.deepEqual(vault.values[0].keys,["ciphertext","id","iv","revision","salt","version"]);
 assert.deepEqual(audit.cache.map(c=>c.url).sort(),urlsBefore);
 pass("IndexedDB apenas envelope cifrado; storage/cache não têm dados nominais nem entradas de runtime");
 await page.reload();await workspace.getByText("Desbloquear dados do dispositivo").waitFor();
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByText("Fila de atividades (2 pendentes ou em revisão)",{exact:true}).waitFor();
 pass("reload offline bloqueia chave em memória; fila decifrada preserva duas operações");
 await ctx.setOffline(false);await workspace.getByRole("alert").filter({hasText:/Não foi possível sincronizar/}).waitFor();
 const incompleteStatus=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u).operations.map(o=>o.status),user);
 assert.deepEqual(incompleteStatus,["pending","pending"]);assert.equal(mutationCount,1);pass("ACK sem timestamp do servidor não confirma operação e preserva dependências");
 await workspace.getByRole("button",{name:"Sincronizar agora"}).click();await workspace.getByText("Confirmado pelo servidor",{exact:true}).waitFor();
 await workspace.getByText(/Conflito — precisa de revisão/).waitFor();
 assert.equal(mutationCount,3);assert.equal(mutationIds.size,2);
 await screenshot(page,"03-conflito");
 await workspace.getByRole("button",{name:"Sincronizar agora"}).click();await page.waitForTimeout(300);
 assert.equal(mutationCount,3);pass("reconexão confirma uma operação e registra conflito sem reaplicar nem descartar");
 // Account change is authenticated by a new fixture identity; previous vault
 // cannot be synchronized by another identity even if its key was unlocked.
 await page.evaluate(({user,task,person})=>window.__offlineTest.enqueueOffline(user,task,"health_acs_plan_visit",{p_kind:"PESSOA",p_subject:person,p_date:"2027-01-01",p_days:null,p_reason:"Teste revogação"}),{user,task,person});
 currentUser=other;
 assert.equal(await page.evaluate(async u=>{try{await window.__offlineTest.synchronizeOffline(u);return false}catch{return true}},user),true);
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);
 assert.equal(mutationCount,3);pass("identidade trocada não envia pendência e bloqueia chave");
 // Account switch must persist the denial and clear the opaque selector.
 assert.equal(await page.evaluate(()=>window.__offlineTest.rememberedOfflineOwner()),null);
 currentUser=user;deny=true;await ctx.setOffline(true);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();
 await workspace.getByRole("alert").filter({hasText:/autorização anterior foi bloqueada/i}).waitFor();
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);
 await ctx.setOffline(false);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Renovar autorização vencida"}).click();
 await workspace.getByText(/Autorização renovada/).waitFor();
 await workspace.getByText(/Autorização bloqueada/).waitFor();
 const renewed=await page.evaluate(u=>{const x=window.__offlineTest.offlineSnapshot(u);return {tasks:x.lease.tasks,subjects:x.subjects.length,status:x.operations.map(o=>o.status)}},user);
 assert.deepEqual(renewed,{tasks:["acs.visita.consultar"],subjects:0,status:["applied","conflict","blocked"]});
 assert.equal(mutationCount,3);pass("troca de conta persiste bloqueio; renovação limpa cache nominal e preserva fila revogada");
 await screenshot(page,"04-revogacao");
 await page.evaluate(()=>window.__offlineTest.forgetOfflineOwner());
 assert.equal(await page.evaluate(()=>window.__offlineTest.rememberedOfflineOwner()),null);
 await page.goto(origin+"/matrixia/acs-offline");await page.getByText(/Não existe uma preparação de campo/).waitFor();
 pass("saída limpa seletor/chave; rota offline não revela a sessão anterior");
 // A short local lease must expire even without contacting the server.
 await ctx.setOffline(true);
 await page.evaluate(async({other,secret,context,tasks})=>{
  const now=Date.now();
  await window.__offlineTest.createOfflineVault(other,secret,{lease:{version:1,scopeRevision:"a".repeat(64),userId:other,context,tasks,issuedAt:now-100,expiresAt:now+1500},lastSeen:now,lastSync:null,map:null,subjects:[],catalogs:{},operations:[]});
 },{other,secret,context,tasks});
 assert.ok(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),other));
 await page.waitForTimeout(1600);
 assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),other),null);
 assert.equal(await page.evaluate(async({other,secret})=>{try{await window.__offlineTest.unlockOfflineVault(other,secret);return true}catch{return false}},{other,secret}),false);
 pass("lease vencida bloqueia snapshot e desbloqueio mesmo sem rede");
 assert.deepEqual(errors,[]);pass("nenhuma exceção JavaScript sem tratamento");
 console.log("OFFLINE_BROWSER_PASS_TOTAL",checks);
 await ctx.close();
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
