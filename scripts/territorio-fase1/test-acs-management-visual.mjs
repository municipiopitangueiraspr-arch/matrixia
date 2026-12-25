// Real management components + synthetic backend, no municipal auth/data.
// Four viewport sizes, loaded, empty, loading and failed with screenshots.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
const name="acs-manager-visual-"+process.pid,html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="local-synthetic-non-secret";
const out=path.resolve(process.env.MANAGEMENT_EVIDENCE_DIR||"acs-manager-evidence");
let server,browser,passed=0;const pass=n=>{passed++;console.log("PASS",n)};
try{
 await mkdir(out,{recursive:true});
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState} from "react";import {createRoot} from "react-dom/client";import {DialogProvider} from "./src/contexts/DialogContext";import {CartographyAdminWorkspace} from "./src/components/CartographyAdminWorkspace";import {AcsCanonicalAreaMap} from "./src/components/AcsCanonicalAreaMap";import {AcsIdentityReviewPanel} from "./src/components/acs/AcsIdentityReviewPanel";import {AcsReportsPanel,AcsAuditOverview} from "./src/components/acs/AcsReportsPanel";import {HealthDemandList} from "./src/components/acs/HealthDemandPanel";import {AcsGovernanceProvider} from "./src/components/acs/AcsGovernanceContext";import {AcsOfflineWorkspace} from "./src/components/acs/AcsOfflineEntry";import {supabase} from "./src/lib/supabase";import "./src/index.css";import "./src/acs.css";
const geom={type:"Polygon",coordinates:[[[0,0],[0,1],[1,1],[1,0],[0,0]]]};const lot={id:"lot",registry_code:"L-0001",endereco:"Rua de teste · 14",microarea_id:"area",version:1,geometria:geom};
const feature={entidade_indice:1,camada:"Lotes_Urbanos",handle:"fixture",valida:true,status_extracao:"extraido",geometria_bruta:geom,geometria_wgs84:geom,lote_id:"lot",decisao:"INCLUIR"};
const version={id:"fixture-map",arquivo_sha256:"synthetic",parser_versao:"1.1.0",estado:"PUBLICADA",versao_estado:1,srid_confirmado:4326,revisadas:1};
const keys=["lots","households","families","people","declared_residents","contacts","visits_realized","returns_open","visits_planned","agenda_overdue","followups_open","needs_pending","needs_verification","search_open","search_overdue","demands_open"];
let status="ready";(window as any).__fixture={setStatus:(s:string)=>status=s};
(supabase as any).rpc=async(n:string,a:any={})=>{
 const state=status;await new Promise(r=>setTimeout(r,state==="loading"?1800:150));
 if(state==="error")return {data:null,error:{code:"42501",message:"Consulta indisponível para esta autorização de teste."}};
 const empty=state==="empty";let data:any=[];
 if(n==="territorio_admin_consultar"){if(a.p_tipo==="RESUMO")data={importacoes:empty?[]:[{arquivo_sha256:"synthetic",parser_versao:"1.1.0",arquivo_nome:"origem-sintetica.dxf",srid_candidato:4326,total:1}],versoes:empty?[]:[version],publicada:empty?null:version.id,tipos:[]};else data={items:empty?[]:[feature],total:empty?0:1,offset:0};}
 if(n==="health_acs_admin_map_page")data={items:empty?[]:[lot],total:empty?0:1,map_version_id:empty?null:"fixture-map"};
 if(n==="health_acs_manager_identity_reviews")data=empty?[]:[{id:"identity",name:"Pessoa inteiramente sintética",birth:"1990-01-01",reason:"Conferência de identidade",created_at:"2026-12-01",approval:"PROVISORIO",replacement_options:[]}];
 if(n==="health_acs_duplicate_candidates")data=empty?[]:[{id:"person1",name:"Pessoa sintética de teste",birth:"1990-01-01",sex:"F",version:1,other_id:"person2",other_name:"Pessoa sintética de teste",other_birth:"1990-01-01",other_sex:"F",other_version:1,has_history:true,other_has_history:false,document_types:["CPF"],other_document_types:[]}];
 if(n==="health_acs_report_options")data={units:[],teams:[],professionals:[]};
 if(n==="health_acs_reports_v2")data={...Object.fromEntries(keys.map(k=>[k,empty?0:3])),from:"2026-12-01",to:"2026-12-25",as_of:"2026-12-25",scope:"GESTAO",lot_stages:{etapa1:{CONCLUIDO:empty?0:3},etapa2:{CONCLUIDO:empty?0:3}},contacts_by_mode:{PRESENCIAL:empty?0:3},contacts_by_outcome:{REALIZADA:empty?0:3},demands_by_status:{ENVIADA:empty?0:3},scope_note:"Indicadores sintéticos para a verificação visual."};
 if(n==="health_acs_audit_v3")data={items:empty?[]:[{id:"event",entity_type:"DOMICILIO",entity_id:"00000000-0000-0000-0000-000000000001",action:"UPDATE",actor_uid:"fixture-actor",actor_name:"Gestor sintético",occurred_at:"2026-12-25T12:00:00Z",has_before:true,has_after:true,audit_origin:"FILA_OFFLINE",audit_sync_at:"2026-12-25T12:00:00Z"}],total:empty?0:1,offset:0,limit:25};
 if(n==="health_acs_unassigned")data={items:[],total:0,offset:0,limit:25};
 if(n==="health_acs_audit_detail")data={before:{version:1,declared_residents:2},after:{version:2,declared_residents:3},changed_keys:["version","declared_residents"],protected_content:true,origin:"FILA_OFFLINE",synchronized_at:"2026-12-25T12:00:00Z"};
 if(n==="health_demands_list")data=empty?[]:[{id:"d",service:"Odontologia de teste",person_name:"Pessoa sintética de teste",reason:"Solicitação administrativa de teste",status:"ENVIADA",priority:0,version:1,unread:true,awaiting_route:true}];
 return {data,error:null};
};
const selected=[{id:"area",code:"01",name:"Microárea de teste",active:true}];
function Fixture(){const [screen,setScreen]=useState("cartografia"),[rev,setRev]=useState(0);return <DialogProvider><AcsGovernanceProvider tasks={[]}>
<div style={{maxWidth:1400,margin:"0 auto",padding:"14px"}}><nav aria-label="Escolher tela de teste" style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>{["cartografia","microáreas","identidade","relatórios","auditoria","demandas","offline"].map(k=><button key={k} onClick={()=>{setScreen(k);setRev(x=>x+1)}}>{k}</button>)}</nav>
<div key={screen+rev}>{screen==="cartografia"?<CartographyAdminWorkspace/>:screen==="microáreas"?<AcsCanonicalAreaMap areas={selected} onReload={()=>{}}/>:screen==="identidade"?<AcsIdentityReviewPanel/>:screen==="relatórios"?<AcsReportsPanel manage areas={selected.map(a=>({id:a.id,label:a.name}))}/>:screen==="auditoria"?<AcsAuditOverview/>:screen==="demandas"?<HealthDemandList inbox/>:<AcsOfflineWorkspace userId="00000000-1111-4444-8000-000000000000"/>}</div></div></AcsGovernanceProvider></DialogProvider>}
createRoot(document.getElementById("root")!).render(<Fixture/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4191,strictPort:true},logLevel:"error"});await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:1440,height:900},hasTouch:true,locale:"pt-BR"});await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4191/")?route.continue():route.abort());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto("http://127.0.0.1:4191/"+name+".html");
 const nav=page.getByLabel("Escolher tela de teste");
 const click=async n=>{await nav.getByRole("button",{name:n,exact:true}).click()};
 const shot=async(name)=>{await page.evaluate(()=>scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,name+" overflow global");await page.screenshot({path:path.join(out,name+".png"),fullPage:true})};
 for(const [w,h,device] of [[1440,900,"desktop"],[1180,820,"tablet-landscape"],[820,1180,"tablet-portrait"],[390,844,"smartphone"]]){
  await page.setViewportSize({width:w,height:h});await page.evaluate(()=>window.__fixture.setStatus("ready"));
  await click("cartografia");await page.getByRole("button",{name:"3. Mapa vigente"}).click();await page.waitForTimeout(400);await shot(device+"-cartografia");
  await click("microáreas");await page.getByText("1 de 1 lotes",{exact:false}).waitFor();await shot(device+"-microareas");
  await click("identidade");await page.getByRole("button",{name:"Consultar revisões"}).click();await page.getByRole("button",{name:/Pessoa inteiramente sintética/}).click();await page.getByLabel("Nome da pessoa").fill("Pessoa sintética");await page.getByRole("button",{name:"Consultar possíveis duplicidades"}).click();await page.getByRole("button",{name:"Comparar cadastros"}).click();await shot(device+"-identidade");
  await click("relatórios");await page.getByText("Indicadores locais",{exact:true}).waitFor();await shot(device+"-relatorios");
  await click("auditoria");await page.getByRole("button",{name:"Ver alteração",exact:true}).click();await page.getByText("Moradores declarados",{exact:true}).waitFor();await shot(device+"-auditoria-detalhe");
  await click("demandas");await page.getByText("Odontologia de teste",{exact:false}).waitFor();await shot(device+"-demandas");
  await click("offline");await page.getByText("Preparar atividades de campo",{exact:true}).waitFor();await shot(device+"-offline");
  pass(device+" 7 telas de administração/offline sem overflow global");
 }
 await page.evaluate(()=>window.__fixture.setStatus("loading"));await click("demandas");await page.getByText("Consultando solicitações…").waitFor();await shot("smartphone-demandas-loading");
 await page.evaluate(()=>window.__fixture.setStatus("empty"));await click("demandas");await page.getByText("Nenhuma solicitação disponível.").waitFor();await shot("smartphone-demandas-empty");
 await page.evaluate(()=>window.__fixture.setStatus("error"));await click("demandas");await page.getByRole("alert").waitFor();await shot("smartphone-demandas-error");
 await page.evaluate(()=>window.__fixture.setStatus("empty"));await click("identidade");await page.getByRole("button",{name:"Consultar revisões"}).click();await page.getByText("Nenhuma revisão pendente.").waitFor();await shot("smartphone-identidade-empty");
 await page.evaluate(()=>window.__fixture.setStatus("error"));await click("microáreas");await page.getByRole("alert").waitFor();await shot("smartphone-microareas-error");
 await page.evaluate(()=>window.__fixture.setStatus("empty"));await click("relatórios");await page.getByText("Indicadores locais",{exact:true}).waitFor();await shot("smartphone-relatorios-zero");
 await page.evaluate(()=>window.__fixture.setStatus("empty"));await click("auditoria");await page.getByText("Nenhuma alteração encontrada para os filtros atuais.").waitFor();await shot("smartphone-auditoria-empty");
 pass("estados consultando, vazio, erro e zero confirmado em telas reais");
 assert.deepEqual(errors,[]);pass("nenhuma exceção JavaScript");
 console.log("MANAGEMENT_VISUAL_PASS_TOTAL",passed);
 await ctx.close();
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{})}
