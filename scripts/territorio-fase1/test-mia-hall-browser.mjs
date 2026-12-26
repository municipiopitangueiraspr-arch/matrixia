// Production Pages bundle, real Supabase JS client and browser. Requests to
// all external hosts are intercepted with synthetic data; no municipal login.
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile,mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../dist/public");
const evidence=process.env.MIA_EVIDENCE_DIR;if(evidence)await mkdir(evidence,{recursive:true});
const types={".js":"application/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".webmanifest":"application/manifest+json"};
const user={id:"00000000-0000-4000-8000-000000000001",email:"fixture@example.invalid",user_metadata:{name:"Usuário sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01T00:00:00Z"};
const municipality="00000000-0000-4000-8000-000000000101";
const exp=Math.floor(Date.now()/1000)+3600;
const token=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({sub:user.id,aud:"authenticated",role:"authenticated",exp,iat:exp-3600})).toString("base64url")+".synthetic-signature";
const session={access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_in:3600,user};
const posters=[1,2].map(n=>({id:String(n),title:"Comunicado sintético "+n,body:"Informação de teste local",image_path:"notices/cartaz"+n+".png",image_alt:"Cartaz sintético "+n,sort_order:n,valid_from:"2026-01-01",valid_until:null}));
const picture=n=>`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320"><rect width="900" height="320" fill="${n===1?"#236a76":"#5d55a0"}"/><text x="450" y="165" text-anchor="middle" font-family="sans-serif" font-size="40" fill="white">Comunicado sintético ${n}</text></svg>`;
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"};
let server,browser,passed=0;const pass=m=>{console.log("PASS",m);passed++};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function gate(){let release,mark;const entered=new Promise(r=>mark=r),go=new Promise(r=>release=r);return {entered,release,wait:async()=>{mark();await go}}}
const save=async(page,name)=>{if(evidence)await page.screenshot({path:path.join(evidence,name+".png"),fullPage:true})};
try{
 server=createServer(async(req,res)=>{
  const u=new URL(req.url,"http://localhost");
  const rel=/^\/matrixia(?:\/?|\/governanca\/?|\/compras\/[a-z_]+\/?)$/.test(u.pathname)?"index.html":u.pathname.replace(/^\/matrixia\//,"");
  const f=path.resolve(dist,rel);if(!f.startsWith(dist+path.sep)){res.writeHead(404);return res.end()}
  try{const data=await readFile(f);res.writeHead(200,{"Content-Type":types[path.extname(f)]||"application/octet-stream","Cache-Control":"no-store"});res.end(data)}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 async function open(options={}){
  const context=await browser.newContext({serviceWorkers:"block",viewport:options.viewport||{width:1440,height:900},reducedMotion:options.reducedMotion||"no-preference"});
  const errors=[],requests=[],writes=[];let contextCount=0;
  let role=options.role||"admin";const admin=()=>role==="admin"&&!options.revoked;
  const field=role==="acs",module_ids=field?["census"]:options.compras?["compras"]:admin()?["governanca"]:[];
  const gov=()=>({status:"ready",is_administrator:admin(),user:{id:10,auth_user_id:user.id,first_access_pending:false,name:"Usuário sintético"},assignments:[{id:"a",role_id:field?"ACS":admin()?"SYSTEM_ADMIN":"OPERATOR",org_unit_id:field?"ubs":"prefeitura",module_ids}],module_ids,permission_ids:[]});
  await context.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===origin)return route.continue();
   if(u.origin!=="http://127.0.0.1:9"&&u.hostname!=="homologacao.invalid")return route.abort();
   try{
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    if(u.pathname==="/auth/v1/token"){
     requests.push("auth");if(options.auth)await options.auth.wait();
     if(options.invalid)return route.fulfill({status:400,json:{error_code:"invalid_credentials",msg:"Invalid login credentials"},headers});
     return route.fulfill({json:session,headers});
    }
    if(u.pathname==="/auth/v1/user")return route.fulfill({json:user,headers});
    if(u.pathname==="/auth/v1/logout")return route.fulfill({status:204,headers});
    const rpc=u.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
    if(rpc){
     requests.push(rpc);
     if(/(?:save|create|insert|delete|update|commit|start_draft|grant|decide|provision|transition|persist|send)/i.test(rpc)){writes.push(rpc);return route.fulfill({status:403,json:{message:"Mutation blocked in browser fixture"},headers});}
     if(rpc==="municipal_governance_first_access_status"){if(options.identity)await options.identity.wait();return route.fulfill({json:{status:options.identityStatus||"LIBERADO"},headers})}
     if(rpc==="municipal_governance_get_my_context"){
      if(contextCount++===0&&options.modules)await options.modules.wait();
      if(options.denyModules)return route.fulfill({status:403,json:{code:"42501",message:"Fixture denied"},headers});
      return route.fulfill({json:gov(),headers});
     }
     if(rpc==="municipal_governance_is_admin")return route.fulfill({json:admin(),headers});
     if(rpc==="municipal_governance_list_users_v2")return route.fulfill({json:admin()?[{uuid:user.id,user_id:10,name:"Usuário sintético",email:user.email,ativo:true}]:[],headers});
     if(rpc==="health_current_municipality_id")return route.fulfill({json:municipality,headers});
     if(rpc==="health_acs_entry_profile")return route.fulfill({json:field,headers});
     if(rpc==="health_acs_field_context")return route.fulfill({json:field?[{assignment_id:"a",municipality_id:municipality,municipio_id:"tenant",microarea_id:"area",microarea_name:"Área sintética",team_name:"Equipe",establishment_name:"UBS",map_version_id:null}]:[],headers});
     if(rpc==="municipal_governance_acs_effective_tasks")return route.fulfill({json:field?["acs.visita.agendar","acs.busca.registrar"]:[],headers});
     if(rpc==="municipal_governance_list_active_internal_notices"){
      if(options.notices)await options.notices.wait();if(options.noticesError)return route.fulfill({status:503,json:{message:"Fixture unavailable"},headers});
      return route.fulfill({json:options.empty?[]:posters,headers});
     }
     if(rpc==="municipal_lot_registry_can_manage")return route.fulfill({json:admin()&&options.territory===true,headers});
     if(rpc==="territorio_admin_consultar")return route.fulfill({json:{importacoes:[],versoes:[]},headers});
     if(rpc==="municipal_health_territory_can_manage"||rpc==="health_governance_can_manage_clinical"||rpc==="health_demand_inbox_allowed"||rpc==="bib_pode_acessar")return route.fulfill({json:false,headers});
     if(rpc==="compras_mesa_resumo")return route.fulfill({json:options.compras?{drafts:0}:null,headers});
     if(rpc==="compras_onda3_pagina"||rpc==="compras_recebimento_fila_pagina")return route.fulfill({json:options.compras?{rows:[],total:0}:null,headers});
     return route.fulfill({json:[],headers});
    }
    const poster=u.pathname.match(/\/cartaz([12])\.png$/)?.[1];
    if(poster){requests.push("cartaz"+poster);return route.fulfill({contentType:"image/svg+xml",body:picture(Number(poster)),headers})}
    if(u.pathname.startsWith("/rest/")){if(["PATCH","PUT","DELETE"].includes(req.method()))writes.push(u.pathname);return route.fulfill({json:[],headers})}
    return route.abort();
   }catch{/* route can be cancelled by timeout or closing page */}
  });
  const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+(options.path||"/matrixia/"));await page.getByRole("heading",{name:"Acesse o MatrixIA"}).waitFor();
  async function login(){await page.locator("input[type=email]").fill(user.email);await page.locator("input[type=password]").fill("senha-sintetica-local");const started=Date.now();await page.getByRole("button",{name:"Entrar",exact:true}).click();return started}
  async function waiting(){await page.locator(".mia-wait").waitFor({state:"visible"});assert.equal(await page.locator(".mia-wait").count(),1);if(await page.locator(".mia-space").count()){assert.equal(await page.locator(".mia-space").evaluate(n=>!!n.closest("[inert][aria-hidden=true]")),true);assert.equal(await page.locator(".mia-space").evaluate(n=>getComputedStyle(n).visibility),"hidden")}}
  async function revealed(){await page.locator(".mia-wait").waitFor({state:"detached"});await page.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();assert.equal(await page.locator(".dashboard-shell:visible").count(),0);assert.equal(await page.locator(".matrixia-assistant").count(),0)}
  async function query(q){await page.getByLabel("Diga o que você precisa fazer",{exact:true}).fill(q);await page.getByRole("button",{name:"Encontrar atividade"}).click()}
  return {context,page,errors,requests,writes,login,waiting,revealed,query};
 }
 const auth=gate(),identity=gate(),modules=gate(),notices=gate();
 let c=await open({auth,identity,modules,notices,viewport:{width:820,height:1180}});
 await c.login();await auth.entered;await c.waiting();await save(c.page,"01-login-tablet");
 await pause(800);auth.release();await identity.entered;await c.waiting();await pause(800);identity.release();await modules.entered;await c.waiting();await pause(1000);modules.release();await notices.entered;await c.waiting();
 await save(c.page,"02-preparando-espaco-tablet");notices.release();await c.revealed();
 assert.ok(!c.requests.includes("cartaz1")&&!c.requests.includes("cartaz2"));await save(c.page,"03-espaco-tablet");
 await c.page.getByRole("button",{name:"Comunicados institucionais",exact:true}).click();
 await c.page.getByRole("heading",{name:"Comunicado sintético 1"}).waitFor();
 await c.page.locator(".mia-communication img").first().evaluate(img=>img.decode());
 assert.ok(c.requests.includes("cartaz1"));await save(c.page,"04-comunicados-tablet");await c.page.keyboard.press("Escape");
 assert.deepEqual(c.writes,[]);assert.deepEqual(c.errors,[]);await c.context.close();pass("entrada contínua real: credencial, identidade, permissões, metadados; cartazes fechados não atrasam nem aparecem antes");
 c=await open({empty:true});const start=await c.login();await c.waiting();await c.revealed();assert.ok(Date.now()-start>=2350);await save(c.page,"05-espaco-desktop");
 await c.query("Quero cadastrar um usuário");await c.page.getByRole("region",{name:"Jornada guiada da Governança"}).waitFor({state:"visible"});
 await save(c.page,"06-governanca-guiada");await c.page.getByRole("button",{name:"Voltar ao hall",exact:true}).click();
 await c.revealed();await c.page.getByRole("button",{name:/Continuar atividade/}).waitFor({timeout:8000}).catch(async e=>{console.log(await c.page.locator("body").innerText(),c.errors);await save(c.page,"07-red-hall");throw e});
 await c.page.getByRole("button",{name:"Histórico",exact:true}).click();await c.page.getByText("Área acessada",{exact:false}).waitFor();await save(c.page,"07-atividade-estacionada-historico");
 await c.page.getByRole("button",{name:/Continuar atividade/}).click();await c.page.getByRole("region",{name:"Jornada guiada da Governança"}).waitFor({state:"visible"});
 await c.page.getByRole("button",{name:"Abrir retaguarda",exact:true}).click();await c.page.locator(".governance-shell").waitFor({state:"visible"});
 await c.page.getByRole("button",{name:"Voltar aos módulos",exact:true}).click();await c.page.getByRole("region",{name:"Jornada guiada da Governança"}).waitFor({state:"visible"});
 assert.deepEqual(c.writes,[]);assert.deepEqual(c.errors,[]);await c.context.close();pass("mínimo 2,4 s, jornada guiada abre, estaciona, retoma e acessa retaguarda sem gravação");
 c=await open({role:"operator",empty:true,viewport:{width:390,height:844}});await c.login();await c.revealed();await c.query("Quero cadastrar um usuário");
 assert.equal(await c.page.locator(".governance-shell").count(),0);assert.equal(await c.page.getByRole("button",{name:"Administração",exact:true}).count(),0);
 await save(c.page,"08-sem-permissao-smartphone");assert.deepEqual(c.writes,[]);assert.deepEqual(c.errors,[]);await c.context.close();pass("perfil sem grants não vê retaguarda nem abre intenção restrita");
 c=await open({role:"acs"});await c.login();await c.page.getByText("Agendar visita",{exact:true}).first().waitFor();await c.page.locator(".mia-wait").waitFor({state:"detached"});assert.equal(await c.page.locator(".mia-space").count(),0);await save(c.page,"09-entrada-direta-acs");
 await c.page.getByRole("button",{name:"Voltar aos módulos",exact:true}).first().click();await c.revealed();await c.query("Quero marcar uma visita");await c.page.getByLabel("Como você identifica o domicílio?").waitFor();await save(c.page,"09a-jornada-acs-pela-mia");assert.deepEqual(c.writes,[]);assert.deepEqual(c.errors,[]);await c.context.close();pass("entrada direta ACS preservada; MIA abre jornada individual autorizada sem gravação");
 c=await open({territory:true,empty:true});await c.login();await c.revealed();await c.query("Quero ver o mapa da cidade");await c.page.locator(".integrated-shell").waitFor({state:"visible"});await save(c.page,"09b-territorio-pela-mia");assert.deepEqual(c.writes,[]);assert.deepEqual(c.errors,[]);await c.context.close();pass("território compartilhado abre na tela real autorizada");
 c=await open({invalid:true});await c.login();await c.page.getByRole("alert").filter({hasText:"Confira o e-mail e a senha"}).waitFor();assert.equal(await c.page.locator(".mia-space").count(),0);await c.context.close();pass("credenciais incorretas não revelam Espaço");
 c=await open({identityStatus:"PENDENTE"});await c.login();await c.page.getByRole("heading",{name:"Complete seu primeiro acesso"}).waitFor();assert.equal(await c.page.locator(".mia-space").count(),0);assert.ok(!c.requests.includes("municipal_governance_get_my_context"));await c.context.close();pass("primeiro acesso obrigatório não pula para MIA");
 c=await open({denyModules:true,reducedMotion:"reduce"});await c.login();await c.waiting();assert.equal(await c.page.locator(".mia-wait .mia-float").evaluate(n=>getComputedStyle(n).animationName),"none");await c.page.getByRole("alert").filter({hasText:"Não foi possível confirmar os módulos liberados"}).waitFor();assert.equal(await c.page.locator(".mia-space").count(),0);await c.context.close();pass("contexto negado falha fechado e respeita movimento reduzido");
 const stuck=gate();c=await open({notices:stuck});await c.login();await stuck.entered;await c.revealed();await c.page.getByRole("button",{name:"Comunicados institucionais",exact:true}).click();await c.page.getByText("Não foi possível consultar os comunicados agora.").waitFor();stuck.release();await pause(200);assert.equal(await c.page.locator(".mia-communication img").count(),0);await c.context.close();pass("comunicação sem resposta tem fallback sem travar acesso");
 c=await open({path:"/matrixia/governanca"});await c.login();await c.page.locator(".governance-shell").waitFor({state:"visible"});assert.equal(await c.page.locator(".mia-space").count(),0);await c.context.close();pass("rota profunda Governança mantém destino autorizado");
 c=await open({path:"/matrixia/compras/pedido?pedido=154",role:"operator",compras:true});await c.login();await c.page.getByRole("heading",{name:"Continuar a atividade de compras"}).waitFor();assert.deepEqual(c.writes,[]);await save(c.page,"10-entrada-link-pedido");await c.page.getByRole("button",{name:"Voltar ao Espaço MIA"}).click();await c.revealed();await c.context.close();pass("rota profunda de compras mantém contexto e não cria rascunho por visitar link");
 console.log("MIA_SPACE_PRODUCTION_PASS_TOTAL",passed);
}finally{await browser?.close();await server?.close()}
