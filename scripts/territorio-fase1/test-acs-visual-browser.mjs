// Smoketest da interface real ACS em Chromium, com RPCs estritamente sintéticos.
// Não autentica nem usa o banco municipal. Requer playwright e Chromium locais.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const name="acs-visual-"+process.pid;
const html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
const evidence=path.resolve(process.env.VISUAL_EVIDENCE_DIR||"acs-visual-evidence");
process.chdir(root);
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY="local-synthetic-non-secret";
let server,browser,checks=0;
const pass=m=>{checks++;console.log("PASS",m)};
try{
 await mkdir(evidence,{recursive:true});
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React from "react";import {createRoot} from "react-dom/client";import {AcsModuleShell} from "./src/components/acs/AcsModuleShell";import {supabase} from "./src/lib/supabase";import "./src/index.css";
const context={municipality_id:"fixture",municipio_id:"fixture",microarea_id:"area",microarea_code:"01",microarea_name:"Microárea sintética",team_name:"Equipe sintética",establishment_name:"UBS sintética",assignment_id:"assignment",map_version_id:"map"};
const keys=["lots","households","families","people","declared_residents","contacts","visits_realized","returns_open","visits_planned","agenda_overdue","followups_open","needs_pending","needs_verification","search_open","search_overdue","demands_open"];
const data={...Object.fromEntries(keys.map(k=>[k,1])),from:"2026-12-01",to:"2026-12-24",as_of:"2026-12-24",scope:"ACS",lot_stages:{etapa1:{CONCLUIDO:1},etapa2:{CONCLUIDO:1}},contacts_by_mode:{PRESENCIAL:1},contacts_by_outcome:{REALIZADA:1},demands_by_status:{ENVIADA:1},scope_note:"Fixture local"};
let grants=["acs.territorio.reconhecer","acs.territorio.consultar","acs.cadastro.domicilio","acs.cadastro.consultar","acs.cadastro.familia_pessoa","acs.visita.agendar","acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar","acs.acompanhamento.consultar","acs.acompanhamento.registrar","acs.busca.consultar","acs.busca.registrar","acs.demanda.consultar","acs.demanda.criar","acs.relatorio.consultar","acs.relatorio.exportar"];
(window as any).__fixture={calls:[],setGrants:(x:string[])=>{grants=x;document.dispatchEvent(new Event("visibilitychange"))}};
(supabase as any).rpc=async(n:string,a:any={})=>{
 (window as any).__fixture.calls.push([n,a]);
 if(n==="municipal_governance_acs_effective_tasks")return {data:grants,error:null};
 if(n==="health_acs_visit_subjects")return {data:[{id:"fixture-house",label:"Casa sintética",context:"Lote 1"}],error:null};
 if(n==="health_acs_plan_visit")return {data:{id:"fixture-task",status:"ABERTA",version:1,due_date:"2027-01-01"},error:null};
 let r:any=[];
 if(n==="health_acs_field_context")r=[context];
 if(n==="health_acs_field_map"){const geom={type:"Polygon",coordinates:[[[0,0],[0,1],[1,1],[1,0],[0,0]]]};r={items:[{id:"lot",registry_code:"L001",tipo:"RESIDENCIAL",elegibilidade:"RESIDENCIAL_POTENCIAL",geometria:geom,vinculo_version:1,edificacoes:[{id:"b",uso:"RESIDENCIAL_POTENCIAL",geometria:geom}],etapa1:"NAO_AVALIADO",etapa2:"NAO_AVALIADO"}],total:1,offset:0,limit:50,microarea_id:"area",map_version_id:"map"};}
 if(n==="health_acs_map_indicators")r={map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:(a.p_lots||[]).map(id=>({lot_id:id,cadastro:{updates:1,last_update:"2026-12-24"},visitas:{realized:1,attempted:0,last_contact:"2026-12-24",planned:1,overdue:0},retornos:{open:1,overdue:0,done:0},acompanhamentos:{open:1,done:0},buscas:{open:1,overdue:1,done:0}}))};
 if(n==="health_acs_map_visit_subjects")r=[{id:a.p_kind==="LOTE"?"lot":"fixture-house",label:a.p_kind==="LOTE"?"Lote L001":"Casa sintética",context:a.p_kind==="LOTE"?null:"Lote L001"}];
 if(n==="health_acs_list_drafts")r=[{id:"draft",flow:"DOMICILIO",lot_id:"lot",building_id:"b",version:1,expires_at:"2027-01-10",updated_at:"2026-12-25T09:00:00Z"}];

 if(n==="health_acs_directory")r={items:[{id:"person",household_id:"house",family_id:"family",member_id:"member",lot_id:"lot",building_id:"building",registry_code:"L-001",label:"Pessoa sintética de teste",context:"Família sintética"}],total:1,offset:0,limit:25,map_version_id:"map"};
 if(n==="health_acs_agenda"){const offset=a.p_offset??0,total=a.p_filter?2:3;r=Array.from({length:Math.min(101,total-offset)},(_,i)=>({id:String(offset+i),kind:"VISITA",subject_type:"PESSOA",subject_id:"person",label:"Tarefa sintética "+String(offset+i+1),due_date:"2026-12-24",reason:"Fixture",status:"ABERTA",version:1,urgency:"HOJE"}));}
 if(n==="health_acs_followup_catalog")r={categories:[],barriers:[]};
 if(n==="health_acs_reports"||n==="health_acs_export_report")r=data;
 if(n==="health_acs_search_list")r=[{task_id:"task",need_id:"need",person_id:"person",person_name:"Pessoa sintética de teste",category:"VACINA",label:"Busca sintética",question:"Conferir?",origin:"ACS",reason:"Fixture",need_status:"PENDENTE",service_id:"s",service:"Saúde",task_status:"ABERTA",version:1,due_date:"2026-12-24"}];
 if(n==="health_demands_list")r=[{id:"demand",status:"ENVIADA",version:1,appointment:null,updated_at:"2026-12-24",service:"Odontologia sintética",person_name:"Pessoa sintética de teste",reason:null,unread:false}];
 return {data:r,error:null};
};
createRoot(document.getElementById("root")!).render(<AcsModuleShell user={{id:"synthetic",email:"fixture@example.invalid",user_metadata:{name:"ACS sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} onBack={()=>{}} onLogout={()=>{}}/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4188,strictPort:true},logLevel:"error"});
 await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true,acceptDownloads:true,locale:"pt-BR"});
 await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4188/")?route.continue():route.abort());
 const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:4188/"+name+".html");

 const side=page.getByLabel("Fluxos do módulo ACS");
 const tabs=["Mesa de Trabalho","Território e lotes","Domicílios","Famílias","Pessoas","Visitas","Acompanhamentos","Buscas ativas","Missões e agenda","Minhas solicitações","Sincronização offline","Relatórios"];
 for(const [width,height,mode] of [[1440,900,"desktop"],[1180,820,"tablet-horizontal"],[820,1180,"tablet-vertical"],[390,844,"smartphone"]]){
  await page.setViewportSize({width,height});
  for(const [index,tab] of tabs.entries()){
   await side.getByRole("button",{name:tab,exact:true}).click();await page.waitForTimeout(180);await page.evaluate(()=>scrollTo(0,0));
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
   const layout=await page.evaluate(()=>{const a=document.querySelector(".acs-operational-nav").getBoundingClientRect(),b=document.querySelector(".acs-main").getBoundingClientRect();return {sidebar:a.width,overlap:a.right>b.left+2&&a.bottom>b.top+2}});
   assert.equal(layout.overlap,false,mode+" barra de navegação sobre conteúdo");
   if(width>1100)assert.equal(layout.sidebar,224,mode+" largura da barra");
   if(overflow){console.log(await page.evaluate(()=>[...document.querySelectorAll("body *")].map(x=>({c:x.className?.baseVal||x.className,tag:x.tagName,l:x.getBoundingClientRect().left,r:x.getBoundingClientRect().right,w:x.getBoundingClientRect().width})).filter(x=>x.r>innerWidth+2&&x.l>=0).slice(0,25))); await page.screenshot({path:path.join(evidence,"overflow-debug.png"),fullPage:true});}
   assert.equal(overflow,false,mode+" "+tab+" overflow horizontal");
   await page.screenshot({path:path.join(evidence,mode+"-"+String(index+1).padStart(2,"0")+".png"),fullPage:true});
  }
  await side.getByRole("button",{name:"Território e lotes",exact:true}).click();
  await page.getByRole("button",{name:/Lote L001 ·/}).click();
  await page.getByRole("button",{name:"Visitas neste local",exact:true}).click();
  await page.getByLabel("Quem ou o que você quer visitar?").selectOption("DOMICILIO");
  await page.getByRole("button",{name:"Casa sintética · Lote L001",exact:true}).waitFor();
  await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:path.join(evidence,mode+"-14-visita-mapa.png"),fullPage:true});
  await side.getByRole("button",{name:"Mesa de Trabalho",exact:true}).click();
  await page.getByRole("button",{name:/Agendar visita/}).first().click();
  await page.getByLabel("Como você identifica o domicílio?").waitFor();
  await page.screenshot({path:path.join(evidence,mode+"-13-jornada.png"),fullPage:true});
  await page.getByRole("button",{name:"Voltar à mesa",exact:true}).first().click();
  pass(mode+" — 12 telas, jornada de agendamento e visita pelo mapa, sem overflow global");
 }
 await page.evaluate(()=>window.__fixture.setGrants(["acs.visita.agendar"]));await page.getByRole("button",{name:/Agendar visita/}).first().waitFor();
 assert.equal(await side.getByRole("button",{name:"Pessoas",exact:true}).count(),0);assert.equal(await side.getByRole("button",{name:"Missões e agenda",exact:true}).count(),0);pass("revogação de permissões retira retaguarda e indicadores não autorizados");
 assert.deepEqual(errors,[]);pass("nenhuma exceção JavaScript sem tratamento");
 await ctx.close();
 console.log("BROWSER_PASS_TOTAL",checks);
}finally{await browser?.close();await server?.close();await unlink(source).catch(()=>{});await unlink(html).catch(()=>{});}
