// Local synthetic browser fixture. No remote endpoints, accounts or municipal data.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");process.chdir(root);
const name="territorio-smoke-"+process.pid,html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="local-synthetic-non-secret";
let server,browser,passed=0;const pass=n=>{passed++;console.log("PASS",n)};
const bytes=Buffer.from("DXF sintético para teste de hash");const hash=createHash("sha256").update(bytes).digest("hex");
const auxiliary=[{entidade_indice:3,camada:"Sistema_Viario",tipo:"LWPOLYLINE",handle:"road",fechado:false,rotulo:null,pontos_brutos:[[0,0,0,0,0],[1,1,0,0,0]],geometria:{type:"LineString",coordinates:[[0,0],[1,1]]},status_extracao:"extraido",motivo_revisao:null},{entidade_indice:4,camada:"Sistema_Viario",tipo:"MTEXT",handle:"label",fechado:false,rotulo:"Rua sintética",pontos_brutos:[[0.5,0.5,0]],geometria:{type:"Point",coordinates:[0.5,0.5]},status_extracao:"extraido",motivo_revisao:null},{entidade_indice:5,camada:"Perimetro_Urbano_2025",tipo:"LWPOLYLINE",handle:"bound",fechado:true,rotulo:null,pontos_brutos:[[0,0,0,0,0],[1,0,0,0,0],[1,1,0,0,0]],geometria:{type:"LineString",coordinates:[[0,0],[1,0],[1,1],[0,0]]},status_extracao:"extraido",motivo_revisao:null}];
const manifest={arquivo_sha256:hash,arquivo_nome:"fixture.dxf",arquivo_tamanho:bytes.length,parser_versao:"1.1.0",srid_original:0,srid_candidato:31982,contornos:[{entidade_indice:1}],auxiliares_versao:"1.0.0",referencias_auxiliares:auxiliary};
const out=process.env.ACS_TERRITORY_SCREENSHOTS;
try{
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React,{useState} from "react";import {createRoot} from "react-dom/client";import {DialogProvider} from "./src/contexts/DialogContext";import {CartographyAdminWorkspace} from "./src/components/CartographyAdminWorkspace";import {AcsRecognitionMap} from "./src/components/acs/AcsRecognitionMap";import {AcsGovernanceProvider} from "./src/components/acs/AcsGovernanceContext";import {AcsCanonicalAreaMap} from "./src/components/AcsCanonicalAreaMap";import {supabase} from "./src/lib/supabase";import "./src/index.css";
import "./src/acs.css";import "./src/components/ProcurementOperationsModule.css";
const geometry={type:"Polygon",coordinates:[[[-52,-23],[-52,-22.999],[-51.999,-22.999],[-51.999,-23],[-52,-23]]]};
const feature={entidade_indice:1,camada:"Lotes_Urbanos",handle:"synthetic",valida:true,status_extracao:"extraido",geometria_bruta:geometry,geometria_wgs84:geometry,lote_id:null,decisao:null};
const lot={id:"synthetic-lot",registry_code:"L-001",tipo:"RESIDENCIAL",elegibilidade:"RESIDENCIAL_POTENCIAL",geometria:geometry,vinculo_version:1,edificacoes:[{id:"b1",uso:"RESIDENCIAL_POTENCIAL",geometria:{type:"Polygon",coordinates:[[[-51.9999,-22.9999],[-51.9999,-22.9997],[-51.9997,-22.9997],[-51.9997,-22.9999],[-51.9999,-22.9999]]]}},{id:"b2",uso:"REVISAR",geometria:{type:"Polygon",coordinates:[[[-51.9993,-22.9994],[-51.9993,-22.9992],[-51.9991,-22.9992],[-51.9991,-22.9994],[-51.9993,-22.9994]]]}}],etapa1:"PARCIAL",etapa2:"NAO_AVALIADO",endereco:"Rua Sintética · 10",reconhecido:false,microarea_id:null,version:0};
const context={municipality_id:"fixture",municipio_id:"fixture",microarea_id:"area",microarea_code:"01",microarea_name:"Microárea sintética",team_name:"Equipe sintética",establishment_name:"UBS sintética",assignment_id:"assignment",map_version_id:"map"};
let imported=false,version:any=null,observations:any[]=[],auxStored:any[]=[];const calls:any[]=[];(window as any).__fixture={calls,completeStage:()=>{lot.etapa1="CONCLUIDO"}};
(supabase as any).rpc=async(n:string,a:any)=>{calls.push([n,a]);let r:any=[];
 if(n==="territorio_aux_listar")r=auxStored;
 if(n==="territorio_aux_importar"){auxStored=a.p_itens.map((x:any)=>({...x,revisao:0}));r=auxStored.length}
 if(n==="territorio_aux_revisar"){auxStored=auxStored.map(x=>x.entidade_indice===a.p_index?{...x,revisao:1,decisao:a.p_decision,justificativa:a.p_reason}:x);r={revision:1}}
 if(n==="territorio_admin_consultar"){if(a.p_tipo==="RESUMO")r={importacoes:imported?[{arquivo_sha256:"${hash}",parser_versao:"1.1.0",arquivo_nome:"fixture.dxf",srid_candidato:31982,total:1}]:[],versoes:version?[version]:[],publicada:version?.estado==="PUBLICADA"?version.id:null,tipos:[]};else if(a.p_tipo==="FEICOES"||a.p_tipo==="PUBLICADA")r={items:[feature],total:1,offset:0};else if(a.p_tipo==="COMPARAR")r={comparacao:[]};else if(a.p_tipo==="OMISSOES")r={items:[],total:0,offset:0};}
 if(n==="territorio_admin_comando"){const p=a.p_payload;if(a.p_acao==="IMPORTAR_MANIFESTO")imported=true;if(a.p_acao==="ABRIR_VERSAO")version={id:p.versao_id,arquivo_sha256:"${hash}",parser_versao:"1.1.0",estado:"RASCUNHO",versao_estado:1,srid_confirmado:null,revisadas:0};if(a.p_acao==="CONFIRMAR_CRS"){version.srid_confirmado=p.srid;version.versao_estado=2;}if(a.p_acao==="REVISAR_FEICOES_EM_LOTE"){feature.decisao="INCLUIR";version.revisadas=1;}if(a.p_acao==="APROVAR_VERSAO"){version.estado="APROVADA";version.versao_estado=3;}if(a.p_acao==="PUBLICAR_VERSAO")version.estado="PUBLICADA";r={ok:true};}
 if(n==="territorio_admin_registrar_identidades_selecionadas"){feature.lote_id="synthetic-lot";r=[{id:feature.lote_id}]}
 if(n==="health_acs_field_context")r=[context];
 if(n==="health_acs_field_map")r={items:[lot],total:1,offset:0,limit:50,map_version_id:"map",microarea_id:"area"};
 if(n==="health_acs_observations")r=observations;
 if(n==="health_acs_map_indicators")r={map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:lot.id,cadastro:{updates:2,last_update:"2026-12-22"},visitas:{realized:1,attempted:1,planned:1,overdue:1,last_realized:"2026-12-22"},retornos:{open:1,overdue:0,done:1,next_return:"2026-12-26"},acompanhamentos:{open:1,done:0},buscas:{open:1,overdue:1,done:0}}]};
 if(n==="health_acs_directory")r={map_version_id:"map",items:[{id:"person",lot_id:lot.id,building_id:null,label:"Pessoa sintética",context:"Família sintética"},{id:"outside",lot_id:"other",label:"Não mostrar",context:"Fora"}]};

 if(n==="health_acs_save_observation"){observations=[{revision:1,observed_use:a.p_use,discrepancy:a.p_discrepancy,note:a.p_note,recorded_at:"2026-01-01T00:00:00Z"}];lot.reconhecido=true;r={revision:1,replay:false}}
 if(n==="health_acs_admin_map_page")r={items:[lot],total:1,map_version_id:"map"};
 if(n==="health_acs_review_lots_batch"){lot.microarea_id=a.p_area;r=[{id:lot.id}]}
 return {data:r,error:null};
};
function Fixture(){const [mode,setMode]=useState("carto");return <DialogProvider><button onClick={()=>setMode("carto")}>Cartografia</button><button onClick={()=>setMode("field")}>Campo</button><button onClick={()=>setMode("admin")}>Áreas</button>{mode==="carto"?<CartographyAdminWorkspace/>:mode==="field"?<AcsGovernanceProvider tasks={["acs.territorio.reconhecer","acs.cadastro.consultar","acs.visita.consultar","acs.acompanhamento.consultar","acs.busca.consultar"]}><AcsRecognitionMap userId="synthetic"/></AcsGovernanceProvider>:<AcsCanonicalAreaMap areas={[{id:"area",code:"01",name:"Área sintética",active:true}]} onReload={()=>{}}/>}</DialogProvider>}
createRoot(document.getElementById("root")!).render(<Fixture/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4187,strictPort:true},logLevel:"error"});await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:1100,height:900}});await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4187/")?route.continue():route.abort());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto("http://127.0.0.1:4187/"+name+".html");
 const button=name=>page.getByRole("button",{name,exact:true});const confirm=()=>page.locator("button.dialog-primary").click();
 await button("1. Importar origem").click();await page.getByLabel("DXF original").setInputFiles({name:"fixture.dxf",mimeType:"image/vnd.dxf",buffer:bytes});await page.getByLabel("Manifesto JSON").setInputFiles({name:"manifest.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(manifest))});
 await button("Conferir arquivo e hash").click();await page.getByText("Origem conferida localmente.",{exact:false}).waitFor();
 assert.equal((await page.evaluate(()=>window.__fixture.calls)).filter(x=>x[0]==="territorio_admin_comando").length,0);pass("DXF hashed and no RPC before confirmation");
 await page.getByText("3 referências na prévia local",{exact:false}).waitFor();assert.equal((await page.evaluate(()=>window.__fixture.calls)).filter(x=>x[0]==="territorio_aux_importar").length,0);pass("auxiliary raw preview with independent street label before write");
 await button("Confirmar importação").click();await confirm();await page.getByText("Origem importada para revisão.",{exact:false}).waitFor();
 await button("Guardar referências auxiliares privadas").click();await confirm();await page.getByText("Referências auxiliares guardadas.",{exact:false}).waitFor();
 await button("Referências auxiliares").click();await page.getByRole("button",{name:/Rua sintética · Rótulo independente/}).click();await page.getByLabel("Justificativa",{exact:true}).fill("Conferência sintética");await button("Registrar conferência").click();await confirm();await page.getByText("Revisão registrada no histórico.",{exact:false}).waitFor();pass("separate auxiliary import and review, no canonical link");
 if(out){await mkdir(out,{recursive:true});await page.waitForFunction(()=>{const el=document.querySelector(".global-dialog-backdrop");return !el||getComputedStyle(el).opacity==="0"});await page.screenshot({path:path.join(out,"referencias-auxiliares.png"),fullPage:true,animations:"disabled"})}
 await button("2. Revisar e aprovar").click();
 await page.getByLabel("Justificativa da decisão").fill("Revisão sintética");await button("Abrir nova versão").click();await confirm();await page.getByLabel("EPSG confirmado").fill("4326");await page.getByLabel("Evidência de confirmação").fill("Fixture em graus explicitamente documentada");await button("Confirmar CRS documentado").click();await confirm();
 await button("Selecionar contornos válidos sem identidade nesta página").click();await button("Registrar novas identidades selecionadas").click();await confirm();await page.getByText("Identidades novas registradas.",{exact:false}).waitFor();pass("explicit confirmed batch registration after CRS");
 await page.getByLabel("Selecionar feição 1").check();await button("Incluir seleção revisada (1)").click();await confirm();await button("Aprovar versão revisada").click();await confirm();await button("Publicar versão aprovada").click();await confirm();await button("3. Mapa vigente").click();await page.getByText("Mapa do novo contrato publicado",{exact:false}).waitFor();pass("review, approve, publish in browser fixture");
 if(out){await mkdir(out,{recursive:true});await page.screenshot({path:path.join(out,"cartografia.png"),fullPage:true})}
 await button("Áreas").click();await button("Selecionar página").click();await page.getByLabel("Destino").selectOption("area");await page.getByLabel("Justificativa").fill("Área conferida");await button("Revisar vínculos selecionados").click();await confirm();await page.getByText("Vínculos registrados e históricos preservados.",{exact:true}).waitFor();pass("manager selects and assigns permanent lot");
 await page.setViewportSize({width:768,height:1024});await button("Campo").click();await page.getByLabel("Buscar lote").fill("Rua Sintética");await page.getByLabel("Etapa").selectOption("reconhecimento");await page.getByRole("button",{name:/Lote L-001 ·/}).click();await button("Registrar observação territorial").click();await page.getByLabel("Residência",{exact:true}).check();await button("Continuar").click();await button("Revisar observação").click();await button("Confirmar registro").click();await page.getByText("Verde: 1 concluídos",{exact:false}).waitFor();pass("ACS search by address, guided observation and authoritative color refresh");
 await page.getByLabel("Etapa").selectOption("etapa1");
 const lotShape=page.locator("svg path[aria-label='Lote L-001']");
 assert.equal(await lotShape.getAttribute("fill"),"#e99d33");
 await page.getByRole("button",{name:"Edificação 2 do lote L-001",exact:true}).click();
 await page.getByText("Edificação selecionada",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:/Edificação 2 · Revisar/}).getAttribute("aria-pressed"),"true");
 assert.equal(await page.getByRole("button",{name:/Edificação 1 · Residencial potencial/}).getAttribute("aria-pressed"),"false");
 assert.equal(await lotShape.getAttribute("fill"),"#e99d33");pass("scenario 08 separates multiple building identities and selects only the explicit building");
 await page.getByLabel("Etapa").selectOption("etapa2");assert.equal(await lotShape.getAttribute("fill"),"#c4cbd2");
 await page.getByLabel("Etapa").selectOption("etapa1");await page.evaluate(()=>window.__fixture.completeStage());assert.equal(await lotShape.getAttribute("fill"),"#e99d33");await button("Atualizar mapa").click();await page.getByText("Verde: 1 concluídos",{exact:false}).waitFor();assert.equal(await lotShape.getAttribute("fill"),"#299b68");pass("scenario 38 stage color changes only after server-confirmed refresh, not click");
 await page.getByLabel("Etapa").selectOption("visitas");await page.getByText("Vermelho: 1 atrasados",{exact:false}).waitFor();await page.getByLabel("Filtro").selectOption("ATRASADO");await page.getByText("1 de 1 lote(s)",{exact:false}).waitFor();await page.getByLabel("Filtro").selectOption("CONCLUIDO");await page.getByText("0 de 1 lote(s)",{exact:false}).waitFor();await page.getByLabel("Filtro").selectOption("ALL");pass("operational filters reflect facts, not assumed completion");
 await page.getByText("Localizar pessoa ou família cadastrada",{exact:true}).click();await page.getByLabel("Nome ou referência").fill("Pessoa");await button("Localizar no mapa").click();await button("Pessoa sintética · Família sintética").click();assert.equal(await page.getByText("Não mostrar",{exact:false}).count(),0);await page.getByText("última visita/contato realizado:",{exact:false}).waitFor();pass("nominal search selects current area lot; summary uses authorized facts");

 if(out){await page.getByText("Última observação: Residência",{exact:true}).waitFor();await page.screenshot({path:path.join(out,"reconhecimento-tablet.png"),fullPage:true});}
 assert.deepEqual(errors,[]);pass("no browser runtime errors");
}finally{await browser?.close();await server?.close();await unlink(html).catch(()=>{});await unlink(source).catch(()=>{})}
console.log("PASS_TOTAL",passed);
