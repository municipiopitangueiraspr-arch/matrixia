// Real production bundle; every remote request is intercepted. No real
// sign-in, municipal account, user information or database writes.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist/public");
const evidence = process.env.MIA_EVIDENCE_DIR;
if (evidence) await mkdir(evidence,{recursive:true});
const types={".js":"application/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".webp":"image/webp",".png":"image/png",".webmanifest":"application/manifest+json"};
const user={id:"00000000-0000-4000-8000-000000000001",email:"fixture@example.invalid",user_metadata:{name:"Usuário sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01T00:00:00Z"};
const exp=Math.floor(Date.now()/1000)+3600;
const token=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({sub:user.id,aud:"authenticated",role:"authenticated",exp,iat:exp-3600})).toString("base64url")+".synthetic-signature";
const session={access_token:token,refresh_token:"synthetic-refresh",token_type:"bearer",expires_in:3600,user};
const posters=[1,2].map(n=>({id:String(n),title:"Cartaz sintético "+n,body:"Fixture local",image_path:"cartaz"+n+".svg",image_alt:"Informativo sintético "+n,sort_order:n,valid_from:"2026-01-01"}));
const picture=n=>`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320" viewBox="0 0 900 320"><rect width="900" height="320" fill="${n===1?"#236a76":"#5d55a0"}"/><text x="450" y="165" text-anchor="middle" font-family="sans-serif" font-size="48" fill="white">Informativo sintético ${n}</text></svg>`;
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"};
let server,browser,passed=0;
const pass=message=>{console.log("PASS",message);passed++};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function gate(){
 let release, mark;
 const entered=new Promise(r=>{mark=r}),unblock=new Promise(r=>{release=r});
 return {entered,release,wait:async()=>{mark();await unblock;}};
}
const save=async(page,name)=>{if(evidence)await page.screenshot({path:path.join(evidence,name+".png"),fullPage:true})};
try{
 server=createServer(async(req,res)=>{
   const u=new URL(req.url,"http://localhost");
   let rel=u.pathname==="/matrixia/"||u.pathname==="/matrixia"?"index.html":u.pathname.replace(/^\/matrixia\//,"");
   const f=path.resolve(dist,rel);
   if(!f.startsWith(dist+path.sep)){res.writeHead(404);return res.end()}
   try{const data=await readFile(f);res.writeHead(200,{"Content-Type":types[path.extname(f)]||"application/octet-stream","Cache-Control":"no-store"});res.end(data)}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 async function open(options={}) {
   const context=await browser.newContext({serviceWorkers:"block", viewport:options.viewport||{width:1440,height:900},reducedMotion:options.reducedMotion||"no-preference"});
   const errors=[];const requests=[];
   await context.route("**/*",async route=>{
     const request=route.request(),u=new URL(request.url());
     if(u.origin===origin)return route.continue();
     if(!["homologacao.invalid","qgkjnzcqjhhqdgxmvtew.supabase.co"].includes(u.hostname))return route.abort();
     try{
       if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
       if(u.pathname==="/auth/v1/token"){
         requests.push("auth"); if(options.auth)await options.auth.wait();
         if(options.invalid)return route.fulfill({status:400,json:{error_code:"invalid_credentials",msg:"Invalid login credentials"},headers});
         return route.fulfill({json:session,headers});
       }
       if(u.pathname==="/auth/v1/user")return route.fulfill({json:user,headers});
       const rpc=u.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
       if(rpc){
         requests.push(rpc);
         if(rpc==="municipal_governance_first_access_status"){
           if(options.identity)await options.identity.wait();
           return route.fulfill({json:{status:options.identityStatus||"LIBERADO"},headers});
         }
         if(rpc==="municipal_governance_get_my_context"){
           if(options.modules)await options.modules.wait();
           if(options.denyModules)return route.fulfill({status:403,json:{code:"42501",message:"Fixture denied"},headers});
           return route.fulfill({json:{status:"ready",is_administrator:true,assignments:[]},headers});
         }
         if(rpc==="health_acs_entry_profile")return route.fulfill({json:false,headers});
         if(rpc==="municipal_governance_list_active_internal_notices"){
           if(options.notices)await options.notices.wait();
           if(options.noticesError)return route.fulfill({status:503,json:{message:"Fixture unavailable"},headers});
           return route.fulfill({json:options.empty?[]:posters,headers});
         }
         return route.fulfill({json:[],headers});
       }
       const poster=u.pathname.match(/\/cartaz([12])\.svg$/)?.[1];
       if(poster){
         requests.push("cartaz"+poster);
         if(options.images?.[poster])await options.images[poster].wait();
         if(options.broken===Number(poster))return route.fulfill({status:404,body:"Não encontrado",headers});
         return route.fulfill({contentType:"image/svg+xml",body:picture(Number(poster)),headers});
       }
       if(u.pathname.startsWith("/rest/"))return route.fulfill({json:[],headers});
       return route.abort();
     }catch{ /* expected when a timed-out request is canceled by the browser */ }
   });
   const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));
   await page.goto(origin+"/matrixia/");
   await page.getByRole("heading",{name:"Acesse o MatrixIA"}).waitFor();
   async function login(){
     await page.locator("input[type=email]").fill(user.email);
     await page.locator("input[type=password]").fill("senha-local-sintetica");
     const start=Date.now();await page.getByRole("button",{name:"Entrar",exact:true}).click();return start;
   }
   async function waiting(){
     await page.locator(".mia-wait").waitFor({state:"visible"});
     assert.equal(await page.locator(".mia-wait").count(),1);
     const shown=await page.locator(".dashboard-shell").count();
     if(shown){
       assert.equal(await page.locator(".dashboard-shell").evaluate(node=>!!node.closest("[inert][aria-hidden=true]")),true);
       assert.equal(await page.locator(".dashboard-shell").evaluate(node=>getComputedStyle(node).visibility),"hidden");
       assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),"hall must not extend the visible loading document");
     }
   }
   async function revealed(){
     await page.locator(".dashboard-shell").waitFor({state:"visible"});
     await page.locator(".mia-wait").waitFor({state:"detached"});
     assert.equal(await page.locator(".dashboard-shell").evaluate(node=>!!node.closest("[inert]")),false);
   }
   return {context,page,requests,errors,login,waiting,revealed};
 }
 // Verify the actual click-to-ready trajectory across every independent gate.
 const auth=gate(),identity=gate(),modules=gate(),notices=gate(),first=gate(),second=gate();
 let c=await open({auth,identity,modules,notices,images:{1:first,2:second},viewport:{width:820,height:1180}});
 await c.login();await auth.entered;await c.waiting();
 await c.page.getByText("Verificando seu acesso…",{exact:true}).waitFor();await save(c.page,"01-autenticando-tablet");
 assert.equal(await c.page.evaluate(()=>document.activeElement?.className),"mia-wait");
 await pause(800);auth.release();await identity.entered;await c.waiting();
 await c.page.getByRole("heading",{name:"Preparando seu ambiente…"}).waitFor();
 await pause(800);identity.release();await modules.entered;await c.waiting();
 assert.equal(await c.page.locator(".dashboard-shell").count(),0);
 await pause(1000);modules.release();await notices.entered;await c.waiting();
 assert.ok(await c.page.locator(".dashboard-shell").count());
 await save(c.page,"02-carregando-hall-tablet");
 notices.release();await Promise.all([first.entered,second.entered]);await c.waiting();
 first.release();await c.page.locator('[data-mia-notice="1"]').evaluate(img=>img.decode());await pause(350);
 await c.waiting();await save(c.page,"03-aguardando-ultimo-cartaz-tablet");
 second.release();await c.revealed();
 assert.equal(await c.page.locator(".institutional-carousel h1").textContent(),"Cartaz sintético 1");
 assert.equal(await c.page.locator(".institutional-carousel img").evaluateAll(images=>images.every(i=>i.complete&&i.naturalWidth>0)),true);
 assert.equal(await c.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
 await save(c.page,"04-hall-pronto-tablet");assert.deepEqual(c.errors,[]);
 await c.context.close();pass("animação única do clique até acesso, módulos, listagem e último cartaz real decodificado");
 c=await open({empty:true,viewport:{width:1440,height:900}});
 const started=await c.login();await c.waiting();await save(c.page,"05a-mia-desktop");await c.revealed();
 assert.ok(Date.now()-started>=2350,"transição mínima");
 await c.page.getByText("Nenhum informativo está vigente neste momento.").waitFor();
 await save(c.page,"05-hall-sem-cartazes-desktop");assert.deepEqual(c.errors,[]);await c.context.close();pass("Hall rápido conserva a animação mínima e estado vazio legítimo");
 c=await open({broken:2,viewport:{width:390,height:844}});
 await c.login();await c.waiting();await save(c.page,"06-mia-smartphone");await c.revealed();
 await c.page.getByRole("button",{name:"Próximo informativo"}).click();
 await c.page.getByText("Imagem indisponível. Informativo sintético 2").waitFor();
 assert.equal(await c.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
 await save(c.page,"07-cartaz-indisponivel-smartphone");assert.deepEqual(c.errors,[]);await c.context.close();pass("cartaz quebrado tem substituição explícita e não trava o Hall");
 const stalled=gate();
 c=await open({notices:stalled});
 await c.login();await stalled.entered;await c.waiting();await c.revealed();
 await c.page.getByText("Informativos indisponíveis",{exact:true}).waitFor();
 stalled.release();await pause(300);
 assert.equal(await c.page.locator(".institutional-carousel img").count(),0);
 await save(c.page,"08-informativos-timeout");assert.deepEqual(c.errors,[]);await c.context.close();pass("listagem travada expira para aviso/repetição sem reaparecimento atrasado");
 const slowPoster=gate();
 c=await open({images:{2:slowPoster}});
 await c.login();await slowPoster.entered;await c.waiting();await c.revealed();
 assert.equal(await c.page.locator(".institutional-carousel img").count(),1);
 slowPoster.release();await pause(300);
 assert.equal(await c.page.locator(".institutional-carousel img").count(),1);
 await c.page.getByRole("button",{name:"Próximo informativo"}).click();
 await c.page.getByText("Imagem indisponível. Informativo sintético 2").waitFor();
 await save(c.page,"08a-cartaz-timeout");assert.deepEqual(c.errors,[]);await c.context.close();pass("cartaz travado expira sem bloquear o Hall ou substituir o aviso por resposta atrasada");
 c=await open({invalid:true});await c.login();
 await c.page.getByRole("alert").filter({hasText:"Confira o e-mail e a senha"}).waitFor();
 assert.equal(await c.page.locator(".mia-wait").count(),0);
 assert.equal(await c.page.locator(".dashboard-shell").count(),0);await save(c.page,"09-credenciais-incorretas");assert.deepEqual(c.errors,[]);await c.context.close();pass("credencial incorreta encerra animação e não exibe Hall");
 c=await open({denyModules:true,reducedMotion:"reduce"});await c.login();await c.waiting();
 assert.equal(await c.page.locator(".mia-wait .mia-float").evaluate(node=>getComputedStyle(node).animationName),"none");
 await c.page.getByRole("alert").filter({hasText:"Não foi possível confirmar os módulos liberados"}).waitFor();
 assert.equal(await c.page.locator(".mia-wait").count(),0);assert.equal(await c.page.locator(".dashboard-shell").count(),0);
 assert.ok(!c.requests.includes("municipal_governance_list_active_internal_notices"));assert.deepEqual(c.errors,[]);await c.context.close();pass("permissão negada permanece bloqueada; movimento reduzido respeitado");
 console.log("MIA_BROWSER_PASS_TOTAL",passed);
}finally{await browser?.close();await server?.close()}
