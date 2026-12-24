// Smoketest da interface real ACS em Chromium, com RPCs estritamente sintéticos.
// Não autentica nem usa o banco municipal. Requer playwright e Chromium locais.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const name="acs-smoke-"+process.pid;
const html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
process.chdir(root);
process.env.VITE_SUPABASE_URL="https://homologacao.invalid";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY="local-synthetic-non-secret";
let server,browser,checks=0;
const pass=m=>{checks++;console.log("PASS",m)};
try{
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React from "react";import {createRoot} from "react-dom/client";import {AcsModuleShell} from "./src/components/acs/AcsModuleShell";import {supabase} from "./src/lib/supabase";import "./src/index.css";
const context={municipality_id:"fixture",municipio_id:"fixture",microarea_id:"area",microarea_code:"01",microarea_name:"Microárea sintética",team_name:"Equipe sintética",establishment_name:"UBS sintética",assignment_id:"assignment",map_version_id:null};
const keys=["lots","households","families","people","declared_residents","contacts","visits_realized","returns_open","visits_planned","agenda_overdue","followups_open","needs_pending","needs_verification","search_open","search_overdue","demands_open"];
const data={...Object.fromEntries(keys.map(k=>[k,1])),from:"2026-12-01",to:"2026-12-24",as_of:"2026-12-24",scope:"ACS",lot_stages:{etapa1:{CONCLUIDO:1},etapa2:{CONCLUIDO:1}},contacts_by_mode:{PRESENCIAL:1},contacts_by_outcome:{REALIZADA:1},demands_by_status:{ENVIADA:1},scope_note:"Fixture local"};
(supabase as any).rpc=async(n:string,a:any={})=>{
 let r:any=[];
 if(n==="health_acs_field_context")r=[context];
 if(n==="health_acs_directory")r={items:[{id:"person",household_id:"house",family_id:"family",member_id:"member",lot_id:"lot",building_id:"building",registry_code:"L-001",label:"Pessoa sintética de teste",context:"Família sintética"}],total:1,offset:0,limit:25,map_version_id:"map"};
 if(n==="health_acs_agenda"){const offset=a.p_offset??0,total=105;r=Array.from({length:Math.min(101,total-offset)},(_,i)=>({id:String(offset+i),kind:"VISITA",subject_type:"PESSOA",subject_id:"person",label:"Tarefa sintética "+String(offset+i+1),due_date:"2026-12-24",reason:"Fixture",status:"ABERTA",version:1,urgency:"HOJE"}));}
 if(n==="health_acs_followup_catalog")r={categories:[],barriers:[]};
 if(n==="health_acs_reports")r=data;
 if(n==="health_acs_search_list")r=[{task_id:"task",need_id:"need",person_id:"person",person_name:"Pessoa sintética de teste",category:"VACINA",label:"Busca sintética",question:"Conferir?",origin:"ACS",reason:"Fixture",need_status:"PENDENTE",service_id:"s",service:"Saúde",task_status:"ABERTA",version:1,due_date:"2026-12-24"}];
 if(n==="health_demands_list")r=[{id:"demand",status:"ENVIADA",version:1,appointment:null,updated_at:"2026-12-24",service:"Odontologia sintética",person_name:"Pessoa sintética de teste",reason:null,unread:false}];
 return {data:r,error:null};
};
createRoot(document.getElementById("root")!).render(<AcsModuleShell user={{id:"synthetic",email:"fixture@example.invalid",user_metadata:{name:"ACS sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} onBack={()=>{}} onLogout={()=>{}}/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4179,strictPort:true},logLevel:"error"});
 await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:768,height:1024},hasTouch:true,acceptDownloads:true});
 await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4179/")?route.continue():route.abort());
 const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:4179/"+name+".html");await page.getByText("Não há mapa cartográfico operacional publicado",{exact:false}).waitFor();pass("shell e mapa sem versão, sem fallback inseguro");
 const nav=async name=>page.getByRole("button",{name,exact:true}).first().click();
 for(const name of ["Domicílios","Famílias","Pessoas"]){await nav(name);await page.getByText("Pessoa sintética de teste",{exact:true}).waitFor();}pass("diretórios territoriais navegáveis em tablet");
 await page.getByRole("button",{name:"Abrir cadastro vinculado",exact:true}).click();await page.getByRole("heading",{name:"Cadastro individual · Pessoa sintética de teste"}).waitFor();assert.equal(await page.getByRole("heading",{name:"Famílias",exact:true}).count(),0);pass("diretório de pessoas abre cadastro individual sem abrir famílias");
 await nav("Visitas");await page.getByText("Tarefa sintética 100",{exact:true}).waitFor();assert.equal(await page.getByText("Tarefa sintética 101",{exact:true}).count(),0);
 await page.getByRole("button",{name:"Próxima",exact:true}).click();await page.getByText("Tarefa sintética 105",{exact:true}).waitFor();pass("agenda com segunda página, sem exibir linha de look-ahead");
 await nav("Acompanhamentos");await page.getByRole("heading",{name:"Acompanhamentos da microárea"}).waitFor();pass("acompanhamentos disponíveis");
 await nav("Buscas ativas");await page.getByText("Pessoa sintética de teste · Busca sintética",{exact:true}).waitFor();pass("busca local e necessidade distinta");
 await nav("Minhas solicitações");await page.getByText("Odontologia sintética · Pessoa sintética de teste",{exact:true}).waitFor();pass("central de solicitações acessível");
 await nav("Relatórios");await page.getByText("Indicadores locais",{exact:true}).waitFor();const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Exportar indicadores locais CSV"}).click()]);assert.match(file.suggestedFilename(),/^matrixia-acs-local-.*\.csv$/);pass("download de relatório agregado CSV");
 await page.setViewportSize({width:1024,height:768});await nav("Pessoas");await page.getByText("Pessoa sintética de teste",{exact:true}).waitFor();pass("navegação em paisagem");
 await ctx.setOffline(true);await page.getByText("Sem conexão",{exact:true}).waitFor();assert.equal(await page.getByText("Pessoa sintética de teste",{exact:true}).count(),0);pass("perda de conexão retira conteúdo pessoal da tela");
 assert.deepEqual(errors,[]);pass("sem erro JavaScript não tratado");
 await ctx.close();
 console.log("BROWSER_PASS_TOTAL",checks);
}finally{await browser?.close();await server?.close();await unlink(source).catch(()=>{});await unlink(html).catch(()=>{});}
