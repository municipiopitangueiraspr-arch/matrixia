// Production Pages bundle (not a synthetic component tree). All external
// requests are intercepted or blocked. Baseline is an optional prior build.
// CHROMIUM_PATH=... BASELINE_DIST=... PERFORMANCE_EVIDENCE_DIR=... node ...
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile,readdir,mkdir} from "node:fs/promises";
import {gzipSync} from "node:zlib";
import path from "node:path";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../dist/public");
const evidence=process.env.PERFORMANCE_EVIDENCE_DIR;
if(evidence)await mkdir(evidence,{recursive:true});
const types={".js":"application/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"};
const user={id:"00000000-0000-4000-8000-000000000001",email:"fixture@example.invalid",user_metadata:{name:"Usuário sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01T00:00:00Z"};
const exp=Math.floor(Date.now()/1000)+3600;
const token=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({sub:user.id,aud:"authenticated",role:"authenticated",exp,iat:exp-3600})).toString("base64url")+".synthetictestsignature";
const session={access_token:token,refresh_token:"fixture-not-real",token_type:"bearer",expires_in:3600,expires_at:exp,user};
let browser,server,count=0;const pass=m=>{console.log("PASS",m);count++};
let dist=root,mode="guest",delayChunk="",failChunk="",page;
const calls=[];
async function summarize(base,files){
 const unique=[...new Set(files)].sort();let raw=0,gzip=0;
 for(const name of unique){const bytes=await readFile(path.join(base,name));raw+=bytes.length;gzip+=gzipSync(bytes).length}
 return {files:unique,raw,gzip};
}
async function buildSummary(base){
 const html=await readFile(path.join(base,"index.html"),"utf8");
 const entry=html.match(/<script[^>]+src="\/matrixia\/(assets\/[^"]+\.js)"/)?.[1];assert.ok(entry);
 const all=(await readdir(path.join(base,"assets"))).filter(f=>f.endsWith(".js")).map(f=>"assets/"+f);
 const worker=await readFile(path.join(base,"sw.js"),"utf8");
 const cache=JSON.parse(worker.match(/const FILES=(.*);/)[1]).map(f=>f.replace(/^\/matrixia\//,""));
 return {entry:await summarize(base,[entry]),allJs:await summarize(base,all),cacheJs:await summarize(base,cache.filter(f=>f.endsWith(".js"))),cacheAll:await summarize(base,cache)};
}
function mockRpc(name,args){
 if(name==="municipal_governance_first_access_status")return {status:"LIBERADO"};
 if(name==="municipal_governance_get_my_context")return {status:"ready",is_administrator:mode==="admin",user:{id:1,auth_user_id:user.id,first_access_pending:false},assignments:[{role_id:mode==="admin"?"SYSTEM_ADMIN":"ACS",module_ids:["census"]}],module_ids:["census"],permission_ids:[]};
 if(name==="health_acs_entry_profile")return mode==="field";
 if(name==="municipal_governance_is_admin")return mode==="admin";
 if(name==="municipal_governance_list_users_v2")return mode==="admin"?[{uuid:user.id,user_id:1,name:"Usuário sintético",email:user.email,ativo:true}]:[];
 if(name==="health_current_municipality_id")return "00000000-0000-4000-8000-000000000101";
 if(name==="saude_questionarios_contexto")return [{municipio_id:"m",municipio_nome:"Município de teste",usuario_id:1,pode_acessar:true,pode_gerir:true}];
 if(name==="health_acs_field_context")return mode==="field"?[{assignment_id:"a",municipality_id:"m",municipio_id:"t",microarea_id:"area",microarea_name:"Área sintética",team_name:"Equipe",establishment_name:"UBS",map_version_id:null}]:[];
 if(name==="municipal_governance_acs_effective_tasks")return mode==="field"?["acs.visita.agendar","acs.relatorio.consultar"]:[];
 if(name==="health_acs_visit_subjects")return [{id:"fixture-house",label:"Casa de teste",context:"Lote sintético"}];
 if(name==="health_acs_reports")return {from:"2026-12-01",to:"2026-12-25",as_of:"2026-12-25",scope:"ACS",lots:0,households:0,families:0,people:0,declared_residents:0,contacts:0,visits_realized:0,returns_open:0,visits_planned:0,agenda_overdue:0,followups_open:0,needs_pending:0,needs_verification:0,search_open:0,search_overdue:0,demands_open:0,needs_unassigned:null,agenda_unassigned:null,unlinked_households:null,lot_stages:{etapa1:{},etapa2:{}},contacts_by_mode:{},contacts_by_outcome:{},demands_by_status:{},scope_note:"Teste sintético"};
 return [];
}
try{
 server=createServer(async(req,res)=>{
  const u=new URL(req.url,"http://localhost");
  let f=u.pathname==="/matrixia/"||u.pathname==="/matrixia/governanca"?"index.html":u.pathname==="/matrixia/acs-offline/"?"acs-offline/index.html":u.pathname.replace(/^\/matrixia\//,"");
  const dest=path.resolve(dist,f);
  if(!dest.startsWith(dist+path.sep)){res.writeHead(404);return res.end()}
  try{const bytes=await readFile(dest);if(delayChunk&&f.includes(delayChunk))await new Promise(r=>setTimeout(r,1000));
   if(failChunk&&f.includes(failChunk)){res.writeHead(503);return res.end("synthetic load failure")}
   res.writeHead(200,{"Content-Type":types[path.extname(dest)]||"application/octet-stream","Cache-Control":"no-store"});res.end(bytes);
  }catch{res.writeHead(404);res.end("not found")}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 async function openContext(auth=false,worker=false){
  const ctx=await browser.newContext({serviceWorkers:worker?"allow":"block",viewport:{width:1440,height:900},hasTouch:true});
  if(auth)await ctx.addInitScript(({session})=>{if(location.hostname==="127.0.0.1")for(const key of ["sb-qgkjnzcqjhhqdgxmvtew-auth-token","sb-homologacao-auth-token"])localStorage.setItem(key,JSON.stringify(session))},{session});
  await ctx.route("**/*",async r=>{
   const req=r.request(),url=new URL(req.url());
   if(url.origin===origin)return r.continue();
   // This is a simulated response, never a live network operation.
   if(["qgkjnzcqjhhqdgxmvtew.supabase.co","homologacao.invalid"].includes(url.hostname)){
    const name=url.pathname.match(/\/rest\/v1\/rpc\/([^/]+)/)?.[1];
    if(name){calls.push({name});return r.fulfill({json:mockRpc(name,req.postDataJSON()||{}),headers:{"access-control-allow-origin":"*"}})}
    if(url.pathname==="/auth/v1/user")return r.fulfill({json:user,headers:{"access-control-allow-origin":"*"}});
    if(url.pathname.includes("/rest/v1/")){
     const records={
      saude_questionarios:[{id:"qid",municipio_id:"m",codigo:"FIXTURE",titulo:"Questionário sintético",descricao:"Teste local",categoria:"Teste",status:"PUBLICADO",versao:1,ativo:true,created_at:"2026-12-01",updated_at:"2026-12-01"}],
      saude_questionario_respostas:[{id:"rid",questionario_id:"qid",versao_id:"vid",municipio_id:"m",status:"ENVIADA",respondente_nome:"Pessoa sintética",respondente_identificador:null,respostas:{Q1:"Teste local"},observacoes:null,criada_em:"2026-12-01",enviada_em:"2026-12-01"}],
      saude_questionario_versoes:[{id:"vid",questionario_id:"qid",numero:1,status:"PUBLICADO",titulo:"Questionário sintético",descricao:"Teste",estrutura:{perguntas:[]},criada_em:"2026-12-01",publicada_em:"2026-12-01"}]
     };
     return r.fulfill({json:records[url.pathname.split("/").at(-1)]||[],headers:{"access-control-allow-origin":"*"}});
    }
   }
   return r.abort();
  });
  return ctx;
 }
 async function guestMeasure(base){
  dist=base;mode="guest";const ctx=await openContext(),p=await ctx.newPage(),requested=new Set();
  p.on("request",r=>{const u=new URL(r.url());if(u.origin===origin&&u.pathname.endsWith(".js")&&u.pathname.includes("/assets/"))requested.add(u.pathname.replace(/^\/matrixia\//,""))});
  await p.goto(origin+"/matrixia/");await p.getByRole("heading",{name:/Acesso seguro à plataforma|Acesse o MatrixIA/}).waitFor();await p.waitForTimeout(350);
  const result={...(await buildSummary(base)),guestJs:await summarize(base,[...requested])};await ctx.close();return result;
 }
 const before=process.env.BASELINE_DIST?await guestMeasure(path.resolve(process.env.BASELINE_DIST)):null;
 const after=await guestMeasure(root);
 console.log("PERFORMANCE_MEASUREMENTS",JSON.stringify({before,after}));
 if(before&&process.env.BASELINE_MODE==="preserve"){assert.ok(after.entry.raw<=before.entry.raw*1.10);assert.ok(after.guestJs.raw<=before.guestJs.raw*1.10);assert.ok(after.cacheJs.raw<=before.cacheJs.raw*1.15);pass("entry, guest foreground JS and offline install payload remain bounded relative to optimized baseline")}
 else if(before){assert.ok(after.entry.raw<before.entry.raw*.5);assert.ok(after.guestJs.raw<before.guestJs.raw*.5);assert.ok(after.cacheJs.raw<before.cacheJs.raw*.6);pass("entry, guest foreground JS and offline install payload reduced (raw bytes)")}
 assert.ok(!after.guestJs.files.some(f=>/GovernanceModule|xlsx-|jspdf|LibraryManagementModule|CentralFluxosComprasModule/.test(f)));
 assert.ok(!after.cacheJs.files.some(f=>/GovernanceModule|xlsx-|jspdf|LibraryManagementModule|CentralFluxosComprasModule/.test(f)));pass("online-only modules and export engines excluded from cold guest and offline install");
 // Cold guest -> actual production PWA install -> first offline direct route.
 let ctx=await openContext(false,true);page=await ctx.newPage();
 await page.goto(origin+"/matrixia/");await page.getByRole("heading",{name:/Acesso seguro à plataforma|Acesse o MatrixIA/}).waitFor();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const installed=await page.evaluate(async()=>{const out=[];for(const k of await caches.keys())for(const req of await(await caches.open(k)).keys())out.push(new URL(req.url).pathname.replace(/^\/matrixia\//,""));return out.sort()});
 assert.deepEqual(installed,after.cacheAll.files);
 await ctx.setOffline(true);await page.goto(origin+"/matrixia/acs-offline/");await page.getByRole("heading",{name:"ACS — trabalho sem conexão",exact:true}).waitFor();await page.getByText(/Não existe uma preparação de campo/).waitFor();pass("fresh first install prepares every offline route dependency without prior ACS visit");
 await ctx.close();
 // Authenticated fixture -> actual production Home -> module lazy boundary.
 mode="field";ctx=await openContext(true);page=await ctx.newPage();const fieldRequests=new Set();page.on("request",r=>fieldRequests.add(r.url()));const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/matrixia/");await page.getByRole("button",{name:/Agendar visita/}).first().waitFor();
 assert.equal([...fieldRequests].some(u=>/AcsGuidedVisit-.*\.js/.test(u)),false);
 delayChunk="AcsGuidedVisit-";
 await page.getByRole("button",{name:/Agendar visita/}).first().click();
 await page.getByText("Carregando atividade do ACS…",{exact:true}).waitFor();
 await page.getByLabel("Como você identifica o domicílio?").waitFor();delayChunk="";
 assert.ok([...fieldRequests].some(u=>/AcsGuidedVisit-.*\.js/.test(u)));pass("field journey requested on click; visible loading retains ACS shell");
 for(const [w,h,device] of [[1440,900,"desktop"],[1180,820,"tablet-landscape"],[820,1180,"tablet-portrait"],[390,844,"smartphone"]]){
  await page.setViewportSize({width:w,height:h});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,device+" overflow");
  if(evidence)await page.screenshot({path:path.join(evidence,"lazy-acs-"+device+".png"),fullPage:true});
 }
 pass("lazy ACS journey fits four viewport sizes");
 await page.getByRole("button",{name:"Voltar à mesa",exact:true}).first().click();
 failChunk="AcsReportsPanel-";await page.getByRole("button",{name:"Relatórios",exact:true}).first().click();
 await page.getByText("Não foi possível abrir esta área.",{exact:true}).waitFor();
 if(evidence)await page.screenshot({path:path.join(evidence,"lazy-acs-error.png"),fullPage:true});
 await page.getByRole("button",{name:"Voltar à mesa",exact:true}).click();
 await page.getByRole("button",{name:/Agendar visita/}).first().waitFor();failChunk="";pass("failed lazy module has safe local error and back action; work desk remains available");
 assert.ok(!errors.some(e=>!e.includes("Failed to fetch dynamically imported module")));
 await ctx.close();
 // Global admin remains able to navigate to modules without downloading them all.
 mode="admin";ctx=await openContext(true);page=await ctx.newPage();const adminRequests=new Set();page.on("request",r=>adminRequests.add(r.url()));
 await page.goto(origin+"/matrixia/");await page.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();
 assert.ok(![...adminRequests].some(u=>/GovernanceModule-.*\.js/.test(u)));
 await page.getByRole("button",{name:"Administração",exact:true}).click();
 await page.getByRole("dialog",{name:"Administração"}).getByRole("button",{name:/Abrir a Governança/}).first().click();
 await page.waitForFunction(()=>!!performance.getEntriesByType("resource").find(r=>/GovernanceModule-.*\.js/.test(r.name)));
 await page.locator(".governance-shell").waitFor();pass("admin opens actual lazy governance from Espaço MIA, not before");
 if(evidence)await page.screenshot({path:path.join(evidence,"lazy-governanca.png"),fullPage:true});
 await page.getByRole("button",{name:"Voltar ao Espaço MIA",exact:true}).click();
 await page.getByRole("button",{name:"Minhas atividades",exact:true}).click();
 await page.getByRole("button",{name:/Consultar questionários da Saúde/i}).first().click();
 // There is one parked activity; user explicitly accepts opening another.
 const swap=page.getByRole("button",{name:"Abrir outra",exact:true});await swap.waitFor();await swap.click();
 await page.getByText("Questionário sintético",{exact:true}).first().waitFor();
 assert.ok(![...adminRequests].some(u=>/xlsx-|jspdf[.-]/.test(u)));pass("Questionários abre sem baixar exportadores PDF/XLSX");
 await page.getByRole("button",{name:/Respostas 1/}).click();
 const [xlsx]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"XLSX",exact:true}).click()]);
 assert.match(xlsx.suggestedFilename(),/fixture-respostas\.xlsx$/);assert.equal((await readFile(await xlsx.path())).subarray(0,2).toString(),"PK");
 const [pdf]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"PDF",exact:true}).click()]);
 assert.match(pdf.suggestedFilename(),/fixture-respostas\.pdf$/);assert.equal((await readFile(await pdf.path())).subarray(0,4).toString(),"%PDF");
 assert.ok([...adminRequests].some(u=>/xlsx-/.test(u)));assert.ok([...adminRequests].some(u=>/jspdf[.-]/.test(u)));pass("exportadores sob demanda geram XLSX/PDF reais com fixture sintética");
 await ctx.close();
 console.log("ACS_PERFORMANCE_BROWSER_PASS_TOTAL",count);
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));}
