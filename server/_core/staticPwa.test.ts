import {describe,expect,it} from "vitest";
import {buildStaticShellWorker,isStaticShellAsset,selectOfflineShellAssets} from "./staticPwa";
describe("PWA ACS public shell",()=>{
 it("does not precache API, private data, source maps or original DXF",()=>{
  expect(isStaticShellAsset("index.html")).toBe(true);
  expect(isStaticShellAsset("assets/index-X.js")).toBe(true);
  for(const p of ["api/platform/config.js","api/acs/person","data/people.json","assets/map.dxf","assets/app.js.map",".env","assets/sub/file.js","../private.csv"])expect(isStaticShellAsset(p),p).toBe(false);
 });
 it("prepares static closure and offline lazy dependencies without back-office exports",()=>{
  type Bundle=Parameters<typeof selectOfflineShellAssets>[0];
  const chunk=(fileName:string,source:string,imports:string[]=[],dynamicImports:string[]=[],isEntry=false,css:string[]=[])=>({type:"chunk",fileName,isEntry,modules:{[source]:{}},imports,dynamicImports,referencedFiles:[],viteMetadata:{importedCss:new Set(css),importedAssets:new Set()}});
  const bundle=Object.fromEntries([
   chunk("assets/index.js","/client/src/main.tsx",[],["assets/Home.js","assets/Offline.js","assets/other.js"],true,["assets/index.css"]),
   chunk("assets/Home.js","/client/src/pages/Home.tsx",["assets/shared.js"],["assets/ACS.js","assets/Governance.js"]),
   chunk("assets/ACS.js","/client/src/components/acs/AcsModuleShell.tsx",["assets/Offline.js"],["assets/Journey.js"]),
   chunk("assets/Offline.js","/client/src/components/acs/AcsOfflineEntry.tsx",["assets/index.js","assets/shared.js"],["assets/OfflineReview.js"],false,["assets/offline.css"]),
   chunk("assets/OfflineReview.js","/client/src/components/acs/AcsOfflineReview.tsx",["assets/shared.js"],["assets/OfflineCrypto.js"]),
   chunk("assets/OfflineCrypto.js","/client/src/lib/acsOfflineCrypto.ts"),
   ...["shared","Governance","other","Journey"].map(n=>chunk("assets/"+n+".js","/client/src/"+n+".tsx"))
  ].map(x=>[x.fileName,x])) as unknown as Bundle;
  const files=selectOfflineShellAssets(bundle);
  expect(files).toEqual(expect.arrayContaining(["index.html","assets/index.js","assets/index.css","assets/Home.js","assets/ACS.js","assets/Offline.js","assets/offline.css","assets/shared.js","assets/OfflineReview.js","assets/OfflineCrypto.js"]));
  for(const file of ["assets/Governance.js","assets/other.js","assets/Journey.js"])expect(files).not.toContain(file);
  expect(()=>selectOfflineShellAssets({})).toThrow("entradas obrigatórias");
 });
 it("builds an explicit versioned allowlist and permits only static fallback",()=>{
  const worker=buildStaticShellWorker("/matrixia/","fixture",["index.html","assets/app.js","data/person.json","api/secret.js"]);
  expect(worker).toContain('"/matrixia/assets/app.js"');
  expect(worker).not.toContain("data/person.json");
  expect(worker).not.toContain("api/secret.js");
  expect(worker).toContain('request.headers.has("authorization")');
  expect(worker).toContain('ROOT+"acs-offline"');
  expect(worker).toContain("credentials:\"omit\"");
  expect(()=>new Function(worker)).not.toThrow();
 });
});
