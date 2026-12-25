// Repeatable browser benchmark with synthetic 1,567 lots / 3,134 buildings.
// No remote credentials; synthetic latency models round trips only.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
const name="acs-territory-bench-"+process.pid,html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
const screenshotDir=process.env.ACS_TERRITORY_SCREENSHOTS;
const viewportSizes=[{width:768,height:1024},{width:820,height:1180},{width:1024,height:768},{width:1280,height:800}];const delay=Number(process.env.ACS_BENCH_LATENCY_MS||12);const samples=Number(process.env.ACS_BENCH_SAMPLES||3);
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic";
let server,browser;
try {
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React from "react";import {createRoot} from "react-dom/client";import {AcsRecognitionMap} from "./src/components/acs/AcsRecognitionMap";import {AcsGovernanceProvider} from "./src/components/acs/AcsGovernanceContext";import {supabase} from "./src/lib/supabase";import "./src/index.css";import "./src/acs.css";
const total=1567;const geom=(x:number,y:number,w:number,h:number)=>({type:"Polygon",coordinates:[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]});
const lots=Array.from({length:total},(_,i)=>{const x=-51.6+(i%40)*.0001,y=-23.4+Math.floor(i/40)*.0001;return {id:"lot"+i,registry_code:"L"+String(i).padStart(4,"0"),tipo:"DOMICILIO",endereco:"Rua sintética "+(i%10),reconhecido:i%3===0,elegibilidade:i%7===0?"NAO_RESIDENCIAL":"RESIDENCIAL_POTENCIAL",geometria:geom(x,y,.00008,.00008),vinculo_version:1,edificacoes:[{id:"b"+i+"a",uso:"RESIDENCIAL_POTENCIAL",geometria:geom(x+.00001,y+.00001,.00002,.00002)},{id:"b"+i+"b",uso:"REVISAR",geometria:geom(x+.00004,y+.00004,.00002,.00002)}],etapa1:i%5===0?"PARCIAL":"NAO_AVALIADO",etapa2:"NAO_AVALIADO"}});
const context={municipality_id:"m",municipio_id:"t",microarea_id:"area",microarea_code:"01",microarea_name:"Microárea sintética",team_name:"Equipe sintética",establishment_name:"UBS sintética",assignment_id:"assign",map_version_id:"map"};
const calls:any[]=[];(window as any).__benchmark={calls,total};
(supabase as any).rpc=async(n:string,a:any)=>{calls.push({name:n,limit:a?.p_limit,offset:a?.p_offset});await new Promise(r=>setTimeout(r,${delay}));let data:any=[];
 if(n==="health_acs_field_context")data=[context];
 if(n==="health_acs_field_map")data={items:lots.slice(a.p_offset,a.p_offset+a.p_limit),total,offset:a.p_offset,limit:a.p_limit,microarea_id:"area",map_version_id:"map",scope_revision:"fixture"};
 if(n==="health_acs_map_indicators")data={items:a.p_lots.map((lot_id:string)=>({lot_id,visitas:{realized:1,attempted:0,planned:0,overdue:0}})),microarea_id:"area",assignment_id:"assign",map_version_id:"map"};
 return {data,error:null};};
createRoot(document.getElementById("root")!).render(<AcsGovernanceProvider tasks={["acs.territorio.consultar","acs.visita.consultar"]}><AcsRecognitionMap userId="synthetic"/></AcsGovernanceProvider>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4191,strictPort:true},logLevel:"error"});await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const records=[];
 for(let sample=0;sample<samples;sample++){
   const ctx=await browser.newContext({viewport:{width:768,height:1024}});await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4191/")?route.continue():route.abort());
   const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));const start=performance.now();
   await page.goto("http://127.0.0.1:4191/"+name+".html");
   await page.locator('svg[aria-label="Mapa de lotes e edificações autorizados"]').waitFor();
   await page.getByText("1567 de 1567 lote(s)",{exact:false}).waitFor();
   await page.waitForFunction(()=>!Array.from(document.querySelectorAll('[role=status]')).some(el=>el.textContent.includes("Conferindo indicadores")));
   const loadMs=performance.now()-start;
   const interactionMs=await page.evaluate(async()=>{const button=Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Mover →");const values=[];for(let i=0;i<8;i++){const t=performance.now();button.click();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));values.push(performance.now()-t);}return values;});
   const stats=await page.evaluate(()=>({rpcMap:window.__benchmark.calls.filter(x=>x.name==="health_acs_field_map").length,rpcIndicators:window.__benchmark.calls.filter(x=>x.name==="health_acs_map_indicators").length,shapeNodes:document.querySelectorAll('svg[aria-label="Mapa de lotes e edificações autorizados"] path').length,listNodes:document.querySelectorAll(".acs-recognition-lots li").length}));
   assert.equal(stats.shapeNodes,4701);assert.deepEqual(errors,[]);
   records.push({loadMs,interactionMs:median(interactionMs),...stats});
   if(sample===0&&screenshotDir){
      await mkdir(screenshotDir,{recursive:true});
      for(const size of viewportSizes){const {width}=size;await page.setViewportSize(size);await page.getByRole("button",{name:"Área inteira",exact:true}).click();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);assert.equal(overflow,false,"horizontal overflow at "+width);await page.screenshot({path:path.join(screenshotDir,"mapa-"+width+"x"+size.height+".png"),fullPage:false,animations:"disabled"});}
   }
   await ctx.close();
 }
 console.log("BENCHMARK",JSON.stringify({samples,syntheticLots:1567,syntheticBuildings:3134,mockLatencyMs:delay,viewport:"768x1024",records,medianLoadMs:median(records.map(x=>x.loadMs)),medianPanFrameMs:median(records.map(x=>x.interactionMs))}));
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{})}
