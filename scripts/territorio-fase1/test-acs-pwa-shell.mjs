// Browser test of the actual production build's worker. No network to real
// Supabase and no data in the static cache. Run build:static first.
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../dist/public");
const types={".js":"application/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"};
let browser,server,count=0;
const pass=s=>{console.log("PASS",s);count++};
try{
 await stat(path.join(root,"sw.js"));await stat(path.join(root,"acs-offline","index.html"));assert.deepEqual(await readFile(path.join(root,"acs-offline","index.html")),await readFile(path.join(root,"index.html")));
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/matrixia/api/private-fixture"){res.writeHead(200,{"Content-Type":"application/json"});return res.end(JSON.stringify({fixture:"must never appear in CacheStorage"}));}
  let file=url.pathname==="/matrixia/"?"index.html":url.pathname==="/matrixia/acs-offline/"?"acs-offline/index.html":url.pathname.replace(/^\/matrixia\//,"");
  const dest=path.resolve(root,file);
  if(!dest.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
  try{const bytes=await readFile(dest);res.writeHead(200,{"Content-Type":types[path.extname(dest)]||"application/octet-stream"});res.end(bytes);}
  catch{res.writeHead(404);res.end("not found");}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext();
 await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const page=await ctx.newPage();
 await page.goto(origin+"/matrixia/");
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 const cacheKeys=await page.evaluate(async()=>{const keys=await caches.keys();return Promise.all(keys.filter(k=>k.startsWith("matrixia-static-shell-v1-")).map(async k=>(await (await caches.open(k)).keys()).map(x=>new URL(x.url).pathname)))});
 assert.equal(cacheKeys.length,1);assert.ok(cacheKeys[0].includes("/matrixia/index.html"));assert.ok(cacheKeys[0].some(x=>x.startsWith("/matrixia/assets/")&&x.endsWith(".js")));pass("production static bundle installed and controlled by service worker");
 const data=await page.evaluate(()=>fetch("/matrixia/api/private-fixture").then(x=>x.json()));assert.ok(data.fixture);
 const cachedPrivate=await page.evaluate(async()=>!!(await caches.match("/matrixia/api/private-fixture")));assert.equal(cachedPrivate,false);pass("runtime API response is never cached");
 await ctx.setOffline(true);
 await page.reload({waitUntil:"domcontentloaded"});await page.locator("#root").waitFor();pass("reload offline serves the cached production shell");
 const apiBlocked=await page.evaluate(()=>fetch("/matrixia/api/private-fixture").then(()=>false,()=>true));assert.equal(apiBlocked,true);pass("private API is not served from cache offline");
 await page.goto(origin+"/matrixia/acs-offline",{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"ACS — trabalho sem conexão",exact:true}).waitFor();assert.equal(new URL(page.url()).pathname,"/matrixia/acs-offline");assert.equal(await page.locator(".matrixia-assistant").count(),0);await page.getByText("Não existe uma preparação de campo selecionada neste dispositivo.",{exact:false}).waitFor();pass("dedicated ACS route survives offline navigation, no synthetic session or assistant");
 await page.goto(origin+"/matrixia/acs-offline/",{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"ACS — trabalho sem conexão",exact:true}).waitFor();assert.equal(await page.locator(".matrixia-assistant").count(),0);pass("Pages directory-style ACS route also opens offline");
 const keyList=await page.evaluate(async()=>{const key=(await caches.keys()).find(k=>k.startsWith("matrixia-static-shell-v1-"));return (await (await caches.open(key)).keys()).map(x=>new URL(x.url).pathname)});
 assert.deepEqual([...keyList].sort(),[...cacheKeys[0]].sort());pass("no runtime cache entries were created");
 await ctx.close();
 const cold=await browser.newContext();await cold.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const coldPage=await cold.newPage();await coldPage.goto(origin+"/matrixia/acs-offline/",{waitUntil:"domcontentloaded"});await coldPage.getByRole("heading",{name:"ACS — trabalho sem conexão",exact:true}).waitFor();assert.equal(await coldPage.locator(".matrixia-assistant").count(),0);await coldPage.getByText("Não existe uma preparação de campo selecionada neste dispositivo.",{exact:false}).waitFor();pass("cold online Pages deep link renders without existing session or worker cache");await cold.close();
 console.log("PWA_BROWSER_PASS_TOTAL",count);
}finally{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));}
