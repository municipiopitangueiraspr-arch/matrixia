import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Plugin,Rollup } from "vite";
type OutputBundle=Rollup.OutputBundle;
type OutputChunk=Rollup.OutputChunk;

export const MATRIXIA_SHELL_CACHE = "matrixia-static-shell-v1-";
const staticPublic = ["index.html","favicon.svg","manifest.webmanifest","pwa/icon-192.png","pwa/icon-512.png"];

/** Only build-produced public static assets. Never include a source map, API,
 * cartographic file, request payload, authentication response or runtime data. */
export function isStaticShellAsset(name:string):boolean {
  return staticPublic.includes(name) || /^assets\/[A-Za-z0-9_.-]+\.(?:js|css|woff2?|ttf|otf|png|svg|webp|jpe?g|gif|ico)$/.test(name);
}

export function buildStaticShellWorker(base:string,hash:string,files:string[]):string {
 const root = base.endsWith("/") ? base : base+"/";
 if (!root.startsWith("/") || root.includes("..") || !/^[a-zA-Z0-9_/-]+$/.test(root)) throw new Error("Base PWA inválida");
 const assets=[...new Set(files.filter(isStaticShellAsset))].sort().map(x=>root+x);
 if (!assets.includes(root+"index.html")) throw new Error("HTML de entrada obrigatório");
 return `/* Gerado a partir do build estático. Sem cache de dados operacionais. */
const CACHE_PREFIX=${JSON.stringify(MATRIXIA_SHELL_CACHE)};
const CACHE_NAME=CACHE_PREFIX+${JSON.stringify(hash)};
const ROOT=${JSON.stringify(root)};
const FILES=${JSON.stringify(assets)};
const FILE_SET=new Set(FILES);
const OFFLINE_ENTRY=ROOT+"acs-offline";
self.addEventListener("install",event=>{
 event.waitUntil((async()=>{
  try{
   const cache=await caches.open(CACHE_NAME);
   // Complete shell before activating; no response fetched from an API.
   await Promise.all(FILES.map(async file=>{
    const request=new Request(file,{cache:"reload",credentials:"omit"});
    const response=await fetch(request);
    if(!response.ok||response.redirected||new URL(response.url).pathname!==file||new URL(response.url).origin!==self.location.origin)
      throw new Error("Arquivo estático indisponível: "+file);
    await cache.put(request,response);
   }));
  }catch(error){await caches.delete(CACHE_NAME);throw error;}
 })());
 // No skipWaiting: an ongoing workflow must not switch bundles in mid-use.
});
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 // Exact URL allow-list; never intercept API, POST, cross-origin, bearer or
 // auth callback query strings. Cached responses are build files only.
 if(request.method!=="GET"||url.origin!==self.location.origin||url.search||request.headers.has("authorization"))return;
 if(request.mode==="navigate"&&(url.pathname===ROOT||url.pathname===ROOT.slice(0,-1)||(url.pathname===OFFLINE_ENTRY||url.pathname===OFFLINE_ENTRY+"/"))){
  event.respondWith((async()=>{
   try{
    const live=await fetch(request);
    if(live.ok||(![OFFLINE_ENTRY,OFFLINE_ENTRY+"/"].includes(url.pathname))||live.status!==404)return live;
   }catch(error){/* network unavailable; fall back to the verified public shell */}
   const cached=await (await caches.open(CACHE_NAME)).match(ROOT+"index.html");
   return cached||new Response("Aplicativo ainda não preparado para uso offline.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
  })());return;
 }
 if(FILE_SET.has(url.pathname)){
  event.respondWith((async()=>{
   const cached=await (await caches.open(CACHE_NAME)).match(url.pathname);
   return cached||fetch(request); // never write network/runtime responses
  })());
 }
});
`;
}

/**
 * Derive the offline shell from Rollup's emitted dependency graph, not file
 * name guesses. Online-only back-office modules and export engines do not
 * belong to the install download. The Home route and ACS connected shell
 * need their static closures; the offline workspace may itself use lazy
 * imports, so traverse both static and dynamic edges for its closure.
 */
export function selectOfflineShellAssets(bundle:OutputBundle):string[]{
 const chunks=Object.values(bundle).filter((x):x is OutputChunk=>x.type==="chunk");
 const contains=(chunk:OutputChunk,suffix:string)=>Object.keys(chunk.modules).some(id=>id.replaceAll("\\","/").endsWith(suffix));
 const entry=chunks.filter(x=>x.isEntry);
 const home=chunks.filter(x=>contains(x,"/client/src/pages/Home.tsx"));
 const shell=chunks.filter(x=>contains(x,"/client/src/components/acs/AcsModuleShell.tsx"));
 const offline=chunks.filter(x=>contains(x,"/client/src/components/acs/AcsOfflineEntry.tsx"));
 if(!entry.length||!home.length||!shell.length||!offline.length)throw new Error("Não foi possível identificar todas as entradas obrigatórias do ACS offline.");
 const assets=new Set<string>(staticPublic),seen=new Map<string,boolean>();
 // Shared framework imports may point back to the entry chunk; following its
 // dynamic edges would silently precache every online-only module.
 const onlineBoundaries=new Set([...entry,...home,...shell].map(x=>x.fileName));
 function visit(name:string,withDynamic:boolean){
  if(onlineBoundaries.has(name)&&!offline.some(x=>x.fileName===name))withDynamic=false;
  if(seen.get(name)===true||seen.has(name)&&!withDynamic)return;
  seen.set(name,withDynamic);
  const item=bundle[name];
  if(!item||item.type!=="chunk")throw new Error("Dependência do shell não encontrada: "+name);
  assets.add(name);
  const metadata=(item as OutputChunk&{viteMetadata?:{importedCss?:Set<string>;importedAssets?:Set<string>}}).viteMetadata;
  for(const file of [...(metadata?.importedCss??[]),...(metadata?.importedAssets??[]),...item.referencedFiles])if(isStaticShellAsset(file))assets.add(file);
  for(const imported of item.imports)if(bundle[imported])visit(imported,withDynamic);
  if(withDynamic)for(const imported of item.dynamicImports)if(bundle[imported])visit(imported,true);
 }
 for(const chunk of [...entry,...home,...shell])visit(chunk.fileName,false);
 for(const chunk of offline)visit(chunk.fileName,true);
 return [...assets].sort();
}

export function staticShellPwa():Plugin {
 return {
  name:"matrixia-static-shell-pwa",
  apply:"build",
  writeBundle(options,bundle){
   if(!options.dir)return;
   const dir=path.resolve(options.dir);
   const names=selectOfflineShellAssets(bundle).filter(isStaticShellAsset);
   if(!names.every(file=>fs.existsSync(path.join(dir,file))))throw new Error("Arquivos PWA de entrada não gerados.");
   // If a public HTML entry directly references an emitted static resource,
   // also require it even when Vite does not attach CSS metadata.
   const html=fs.readFileSync(path.join(dir,"index.html"),"utf8");
   for(const match of html.matchAll(/(?:src|href)=["']\/matrixia\/(assets\/[^"'?]+)["']/g)){
    const file=match[1];if(!isStaticShellAsset(file)||!fs.existsSync(path.join(dir,file)))throw new Error("Recurso de entrada PWA ausente: "+file);
    if(!names.includes(file))names.push(file);
   }
   names.sort();
   const digest=createHash("sha256").update(buildStaticShellWorker.toString());
   for(const name of names)digest.update(name).update(fs.readFileSync(path.join(dir,name)));
   const script=buildStaticShellWorker("/matrixia/",digest.digest("hex").slice(0,24),names);
   // A real static entry also supports a first online deep link on Pages.
   // The worker still serves the same cached public shell during disconnection.
   const offlineDir=path.join(dir,"acs-offline");
   fs.mkdirSync(offlineDir,{recursive:true});
   fs.copyFileSync(path.join(dir,"index.html"),path.join(offlineDir,"index.html"));
   // Build output only; no source data or runtime caching.
   fs.writeFileSync(path.join(dir,"sw.js"),script);
  }
 };
}
