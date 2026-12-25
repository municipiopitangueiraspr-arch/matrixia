// Real Chromium IndexedDB, WebCrypto, reload and network loss. A synthetic
// stand-alone fixture mounts the ACS offline workspace. No municipal access.
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {build} from "vite";
import {mkdir,mkdtemp,writeFile,readFile,readdir,rm} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const {buildStaticShellWorker}=await import(pathToFileURL(path.resolve(process.env.ACS_WORKER_MODULE||path.join(root,"server/_core/staticPwa.ts"))).href);

const user=randomUUID(),lot=randomUUID(),building=randomUUID(),home=randomUUID(),family=randomUUID(),person=randomUUID(),member=randomUUID(),hDraft=randomUUID(),fDraft=randomUUID(),pDraft=randomUUID();
const context={municipality_id:randomUUID(),municipio_id:randomUUID(),microarea_id:randomUUID(),map_version_id:randomUUID(),assignment_id:randomUUID(),microarea_code:"01",microarea_name:"Microárea sintética",team_name:"Equipe de teste",establishment_name:"UBS de teste"};
const tasks=["acs.territorio.consultar","acs.cadastro.domicilio","acs.cadastro.familia_pessoa","acs.esus.complementar","acs.visita.reprogramar","acs.visita.registrar","acs.busca.registrar"],secret="SegredoTeste-"+randomUUID(),called=[],writes=[];
const agendaId=randomUUID(),agendaPerson=randomUUID(),firstSearch=randomUUID(),secondSearch=randomUUID();let postponed=false;const searchRow=(id,name)=>({need_id:id,person_id:agendaPerson,person_name:name,category:"CONSULTA",label:"Busca sintética",question:"O que aconteceu?",origin:"MANUAL",reason:"Fixture",need_status:"PENDENTE",service_id:randomUUID(),service:"UBS",task_id:id,task_status:"ABERTA",version:1,due_date:"2020-01-01",closed_reason:null});const first=searchRow(firstSearch,"Primeira busca"),second=searchRow(secondSearch,"Segunda busca");let agendaVersion=1,scopeRevision="a".repeat(64),agendaVisible=true,homeCreated=false,familyCreated=false,personCreated=false,denied=false;
let server,browser,checks=0;const pass=s=>{console.log("PASS",s);checks++};
const question=(flow,key,prompt)=>({flow,revision:2,key,prompt,kind:"TEXT",required:true,options:null});
const questions=[question("DOMICILIO","unidade","Como identifica a casa?"),question("DOMICILIO","logradouro","Qual a rua?"),question("FAMILIA","referencia","Como identifica a família?"),question("PESSOA","nome","Nome da pessoa?")];
const esus=[{subject_type:"PESSOA",block:"IDENTIFICACAO",revision:2,step:1,key:"telefone",prompt:"Qual o telefone informado?",kind:"TEXT",options:null,parent_key:null,parent_value:null}];
const marker="Pessoa sintética "+randomUUID();
const dir=await mkdtemp(path.join(root,".acs-offline-browser-")),dist=path.join(dir,"dist");
const evidence=process.env.OFFLINE_CHAIN_EVIDENCE_DIR;
if(evidence)await mkdir(evidence,{recursive:true});
async function screenshot(page,name){if(evidence)await page.screenshot({path:path.resolve(evidence,name+".png"),fullPage:true});}
try{
 await writeFile(path.join(dir,"index.html"),'<html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="./fixture.tsx"></script></html>');
 await writeFile(path.join(dir,"fixture.tsx"),[
 'import React from "react";import {createRoot} from "react-dom/client";',
 'import {AcsOfflineWorkspace,AcsOfflineEntry} from "../client/src/components/acs/AcsOfflineEntry";',
 'import * as vault from "../client/src/lib/acsSecureOffline";import * as queue from "../client/src/lib/acsOfflineQueue";import {prepareOfflineVault} from "../client/src/lib/acsOfflinePrepare";',
 'import {supabase} from "../client/src/lib/supabase";',
 '(supabase as any).rpc=async(name:string,args:any={})=>fetch("/matrixia/fixture/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,args})}).then(r=>r.json());',
 '(supabase.auth as any).getUser=async()=>fetch("/matrixia/fixture/auth").then(r=>r.json());',
 '(window as any).__offlineTest={...vault,...queue,prepareOfflineVault};',
 'createRoot(document.getElementById("root")!).render(location.pathname.endsWith("acs-offline")?<AcsOfflineEntry/>:<AcsOfflineWorkspace userId={'+JSON.stringify(user)+'}/>);',
 'void navigator.serviceWorker.register("/matrixia/sw.js",{scope:"/matrixia/"});'
 ].join("\n"));
 process.env.VITE_SUPABASE_URL="https://invalid.synthetic.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="synthetic-not-secret";
 await build({configFile:false,root:dir,base:"/matrixia/",resolve:{alias:{"@":path.join(root,"client/src")}},esbuild:{jsx:"automatic"},build:{outDir:dist,emptyOutDir:true},logLevel:"error"});
 const assets=(await readdir(path.join(dist,"assets"))).map(f=>"assets/"+f);
 await writeFile(path.join(dist,"sw.js"),buildStaticShellWorker("/matrixia/","offline-test-"+randomUUID(),["index.html",...assets]));
 const json=(res,value)=>{res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(value))};
 server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;

  if(pathname==="/matrixia/fixture/auth")return json(res,{data:{user:{id:user}},error:null});
  if(pathname==="/matrixia/fixture/rpc"){
   let body="";for await(const c of req)body+=c;const {name,args}=JSON.parse(body);called.push({name,args});
   const ok=data=>json(res,{data,error:null});
   switch(name){
    case "health_acs_offline_runtime":return denied?json(res,{data:null,error:{code:"42501",message:"Revogado"}}):ok({userId:user,context,tasks});
    case "health_acs_offline_lease":{if(denied)return json(res,{data:null,error:{code:"42501",message:"Revogado"}});const now=Date.now();return ok({version:1,scopeRevision,userId:user,context,tasks,issuedAt:now-1000,expiresAt:now+60*60*1000});}
    case "health_acs_field_context":return ok(context);
    case "health_acs_field_map":return ok({map_version_id:context.map_version_id,microarea_id:context.microarea_id,offset:args.p_offset,limit:50,total:1,items:[{id:lot,registry_code:"Lote A",tipo:"RESIDENCIA",elegibilidade:"RESIDENCIAL_POTENCIAL",geometria:{type:"Polygon",coordinates:[[[0,0],[0,1],[1,1],[1,0],[0,0]]]},vinculo_version:1,etapa1:"PENDENTE",etapa2:"PENDENTE",edificacoes:[{id:building,uso:"RESIDENCIAL_POTENCIAL",geometria:null}]}]});
    case "health_acs_offline_questions":return ok(questions);
    case "health_acs_list_households":return ok(homeCreated?[{id:home,unit_reference:"Casa sintética",version:1,declared_residents:2}]:[]);
    case "health_acs_list_families":return ok(familyCreated?[{id:family,reference:"Família sintética",declared_members:2,version:1,pending_reviews:0,members:personCreated?[{id:member,person_id:person,name:marker,relationship:"RESPONSIBLE",responsible:true}]:[]}]:[]);
    case "health_acs_offline_esus_catalog":return ok(esus);
    case "health_acs_search_next":return ok(postponed?second:first);
    case "health_acs_search_list":return ok(args.p_offset?[]:[first,second]);
    case "health_search_catalog":return ok({categories:[],rules:[]});
    case "health_services":return ok([]);
    case "health_acs_contact_catalog":return ok([{code:"ROTINA",label:"Rotina"}]);
    case "health_acs_visit_participants":return ok([]);
    case "health_acs_agenda":return ok(args.p_offset||!agendaVisible?[]:[{id:agendaId,kind:"VISITA",subject_type:"PESSOA",subject_id:agendaPerson,label:"Agenda de teste",due_date:"2027-01-02",reason:"Retorno existente",status:"ABERTA",version:agendaVersion,urgency:"PROXIMO"}]);
    case "health_acs_offline_replay":{
     const acknowledge=data=>ok({...data,synced_at:new Date().toISOString()});const {p_rpc,p_args:a}=args;writes.push({name:p_rpc,args:a});
     if(p_rpc==="health_acs_start_draft"){await new Promise(r=>setTimeout(r,250));assert.equal(a.p_lot,lot);return acknowledge({id:hDraft,revision:2,version:1,status:"RASCUNHO"})}
     if(p_rpc==="health_acs_answer_draft")return acknowledge({id:a.p_id,revision:2,version:a.p_expected+1,status:"RASCUNHO"});
     if(p_rpc==="health_acs_offline_commit_household"){homeCreated=true;scopeRevision="b".repeat(64);return acknowledge({id:home,version:1,status:"EFETIVADO"});}
     if(p_rpc==="health_acs_offline_open_family"){assert.equal(a.p_household,home);assert.equal(a.p_household_version,1);if(a.p_flow==="FAMILIA")return acknowledge({id:fDraft,version:1,revision:2,status:"RASCUNHO"});assert.equal(a.p_family,family);assert.equal(a.p_family_version,1);return acknowledge({id:pDraft,version:1,revision:2,status:"RASCUNHO"})}
     if(p_rpc==="health_acs_offline_commit_family_person"){if(a.p_id===fDraft){familyCreated=true;scopeRevision="c".repeat(64);return acknowledge({id:family,version:1,status:"EFETIVADO"})}personCreated=true;scopeRevision="d".repeat(64);return acknowledge({id:member,person_id:person,version:1,status:"EFETIVADO"});}
     if(p_rpc==="health_acs_record_contact"){assert.equal(a.p_subject,agendaPerson);assert.equal(a.p_time,"09:30");return acknowledge({id:randomUUID(),version:1,status:"REGISTRADO"})}
     if(p_rpc==="health_acs_search_attempt"){assert.equal(a.p_task,firstSearch);assert.equal(a.p_action,"ADIAR_SEM_CONTATO");assert.equal(a.p_mode,null);assert.equal(a.p_date,"2027-01-03");assert.ok(!postponed);postponed=true;return acknowledge({id:firstSearch,version:2,status:"ABERTA"})}
     if(p_rpc==="health_acs_change_task"){if(!agendaVisible)return json(res,{data:null,error:{code:"42501",message:"Fora da área"}});if(a.p_expected!==agendaVersion)return json(res,{data:null,error:{code:"40001",message:"Versão alterada"}});return acknowledge({id:agendaId,status:"ABERTA",version:++agendaVersion,synced_at:new Date().toISOString()});}
     if(p_rpc==="health_acs_esus_save"){assert.equal(a.p_subject,person);assert.equal(a.p_revision,2);assert.equal(a.p_expected,null);assert.equal(a.p_answers.telefone,"12345678");return acknowledge({id:randomUUID(),version:1});}
     throw Error("unexpected replay "+p_rpc);
    }
    default:return json(res,{data:null,error:{code:"42501",message:"Unexpected synthetic RPC "+name}});
   }
  }
  const name=pathname==="/matrixia/"||pathname==="/matrixia/acs-offline"?"index.html":pathname.replace(/^\/matrixia\//,"");
  const dest=path.resolve(dist,name);if(!dest.startsWith(dist+path.sep)){res.writeHead(404);return res.end()}
  try{const contents=await readFile(dest);res.writeHead(200,{"Content-Type":({".html":"text/html",".js":"application/javascript",".css":"text/css"})[path.extname(dest)]||"application/octet-stream"});res.end(contents)}catch{res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true});
 await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 let page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin+"/matrixia/");await page.waitForFunction(()=>!!navigator.serviceWorker.controller);

 let workspace=page.getByRole("region",{name:"Trabalho offline"});
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByLabel("Repita a frase").fill(secret);await workspace.getByRole("button",{name:"Preparar dados autorizados"}).click();await workspace.getByText("Atividades preparadas neste dispositivo.",{exact:true}).waitFor();
 await ctx.setOffline(true);await page.goto(origin+"/matrixia/acs-offline");await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();
 await page.locator('svg[aria-label="Mapa offline da microárea"]').waitFor();pass("mapa autorizado acessível no reload sem rede");
 await ctx.setOffline(false);await workspace.getByText(/Sincronizando atividades/).waitFor({state:"hidden"});await workspace.getByLabel("Escolher lote").selectOption(lot);await workspace.getByLabel("Qual edificação?").selectOption(building);await workspace.getByRole("button",{name:"Cadastrar domicílio",exact:true}).click();
 await workspace.getByLabel("Como identifica a casa?").fill("Casa sintética");await ctx.setOffline(true);await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByLabel("Qual a rua?").waitFor();
 await page.close();page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(origin+"/matrixia/acs-offline");workspace=page.getByRole("region",{name:"Trabalho offline"});await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByRole("button",{name:/Retomar Novo domicílio/}).click();await workspace.getByLabel("Qual a rua?").fill("Rua sintética");await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByRole("button",{name:"Guardar entrevista para sincronizar"}).click();pass("perda de conexão durante entrevista; fechamento/reabertura recupera rascunho cifrado");
 await workspace.getByRole("button",{name:"Cadastrar família neste domicílio"}).click();await workspace.getByLabel("Como identifica a família?").fill("Família sintética");await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByRole("button",{name:"Guardar entrevista para sincronizar"}).click();
 await workspace.getByRole("button",{name:"Cadastrar pessoa nesta família"}).click();await workspace.getByLabel("Nome da pessoa?").fill(marker);await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByRole("button",{name:"Guardar entrevista para sincronizar"}).click();pass("casa, família e pessoa cadastradas em sequência sem rede");
 const personCommit=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u).localEntities.find(e=>e.kind==="PESSOA").commit,user);
 await workspace.getByLabel("Qual cadastro precisa de complemento?").selectOption("PESSOA:"+personCommit);await workspace.getByRole("button",{name:"Identificação",exact:true}).click();await workspace.getByLabel("Qual o telefone informado?").fill("12345678");await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByLabel("Motivo do complemento").fill("Informação relatada");await workspace.getByRole("button",{name:"Guardar complemento para sincronizar"}).click();pass("complemento da pessoa local guardado sem UUID oficial");
 assert.equal(writes.length,0);
 await workspace.getByLabel("Escolher lote").selectOption(lot);await workspace.getByLabel("Qual edificação?").selectOption(building);await workspace.getByRole("button",{name:"Cadastrar domicílio",exact:true}).click();await workspace.getByLabel("Como identifica a casa?").fill("Outro rascunho autorizado");await workspace.getByRole("button",{name:"Guardar resposta e continuar"}).click();await workspace.getByRole("button",{name:"Pausar entrevista"}).click();
 await screenshot(page,"01-cadeia-local");
 await page.reload();await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByText(/Fila de atividades \(11 pendentes/).waitFor();
 await ctx.setOffline(false);await workspace.getByText(/Sincronizando atividades/).waitFor();await workspace.getByText("Fila de atividades (0 pendentes ou em revisão)",{exact:true}).waitFor();
 await workspace.getByText(/Sincronizando atividades/).waitFor({state:"hidden"});assert.equal(writes.length,11);assert.ok(writes.every(w=>w.args.p_operation));await screenshot(page,"02-cadeia-confirmada");pass("ACKs resolvem identidades/versões e complemento usa somente person_id confirmado");
 await ctx.setOffline(true);
 const activity=workspace.locator(".acs-offline-form");
 await activity.getByLabel("O que precisa fazer?").selectOption("acs.visita.registrar");await activity.getByRole("button",{name:"Continuar",exact:true}).click();await activity.getByLabel("Quem será atendido?").selectOption("PESSOA:"+agendaPerson);await activity.getByRole("button",{name:"Continuar",exact:true}).click();await activity.getByLabel("Qual o motivo?").selectOption("ROTINA");await activity.getByLabel("Horário do contato (se souber)").fill("09:30");await activity.getByLabel("Descreva a atividade").fill("Visita registrada em campo");await activity.getByRole("button",{name:"Revisar",exact:true}).click();await activity.getByRole("button",{name:"Guardar neste dispositivo",exact:true}).click();
 await activity.getByLabel("O que precisa fazer?").selectOption("acs.busca.registrar");await activity.getByRole("button",{name:"Continuar",exact:true}).click();await activity.getByText(/Primeira busca · Busca sintética/).waitFor();assert.equal(await activity.getByText(/Segunda busca/).count(),0);assert.equal(await page.evaluate(async({u,t})=>{try{await window.__offlineTest.enqueueOffline(u,"acs.busca.registrar","health_acs_search_attempt",{p_task:t,p_expected:1,p_mode:null,p_action:"ADIAR_SEM_CONTATO",p_reason:"Tentativa fora da ordem",p_date:"2027-01-03",p_days:null});return false}catch{return true}},{u:user,t:secondSearch}),true);await activity.getByRole("button",{name:"Continuar",exact:true}).click();await activity.getByLabel("Desfecho da tentativa").selectOption("ADIAR_SEM_CONTATO");assert.equal(await activity.getByLabel("Modalidade da busca").count(),0);await activity.getByLabel("Quando voltar?").fill("2027-01-03");await activity.getByLabel("Descreva a atividade").fill("Adiamento justificado");await activity.getByRole("button",{name:"Revisar",exact:true}).click();await activity.getByRole("button",{name:"Guardar neste dispositivo",exact:true}).click();
 assert.equal(writes.length,11);assert.equal(await page.evaluate(async({u,t})=>{try{await window.__offlineTest.enqueueOffline(u,"acs.busca.registrar","health_acs_search_attempt",{p_task:t,p_expected:1,p_mode:null,p_action:"ADIAR_SEM_CONTATO",p_reason:"Repetição local",p_date:"2027-01-03",p_days:null});return false}catch{return true}},{u:user,t:firstSearch}),true);await screenshot(page,"04-busca-adiada-offline");
 await activity.getByLabel("O que precisa fazer?").selectOption("acs.busca.registrar");await activity.getByRole("button",{name:"Continuar",exact:true}).click();await activity.getByText(/Nenhuma próxima busca autorizada/).waitFor();assert.ok(await activity.getByRole("button",{name:"Continuar",exact:true}).isDisabled());
 await ctx.setOffline(false);await workspace.getByText("Fila de atividades (0 pendentes ou em revisão)",{exact:true}).waitFor();await workspace.getByText(/Sincronizando atividades/).waitFor({state:"hidden"});assert.equal(writes.length,13);assert.equal(postponed,true);assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u).catalogs.searchNext.task_id,user),secondSearch);pass("visita realizada e adiamento da próxima busca offline; segunda só liberada após confirmação");
 await ctx.setOffline(true);agendaVersion=3;
 await workspace.getByLabel("Qual providência deseja tomar?").selectOption("agenda");await workspace.getByLabel("Qual registro?").selectOption(agendaId);await workspace.getByLabel("O que deseja fazer?").selectOption("REPROGRAMADA");await workspace.getByLabel("Data",{exact:true}).fill("2027-01-04");await workspace.getByLabel("O que aconteceu?",{exact:true}).fill("Mudança solicitada");await workspace.getByRole("button",{name:"Guardar providência para sincronizar"}).click();
 await ctx.setOffline(false);await workspace.getByText(/Conflito — precisa de revisão/).waitFor();
 const details=workspace.getByText("Revisar esta atividade",{exact:true});await details.click();await workspace.getByRole("button",{name:"Consultar versão atual"}).click();await workspace.getByText(/Versão 3 · agendada/).waitFor();assert.equal(writes.length,14);await screenshot(page,"03-comparacao");
 await workspace.getByRole("button",{name:"Confirmar nova operação"}).click();await workspace.getByText(/Nova revisão guardada/).waitFor();await workspace.getByRole("button",{name:"Sincronizar agora"}).click();await workspace.getByText(/Uma nova revisão foi aberta/).waitFor();
 await page.waitForFunction(u=>window.__offlineTest.offlineSnapshot(u).operations.some(x=>x.rpc.name==="health_acs_change_task"&&x.status==="applied"),user);
 const reviewed=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u).operations.filter(x=>x.rpc.name==="health_acs_change_task"),user);
 assert.equal(reviewed.length,2);assert.equal(reviewed[0].status,"conflict");assert.equal(reviewed[0].rpc.args.p_expected,1);assert.equal(reviewed[1].rpc.args.p_expected,3);assert.equal(reviewed[0].supersededBy,reviewed[1].id);assert.notEqual(reviewed[0].id,reviewed[1].id);assert.equal(writes.length,15);pass("revisão visual de conflito consulta versão atual e só cria nova operação após confirmação, preservando histórico");
 const current=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user);assert.equal(current.lease.scopeRevision,"d".repeat(64));assert.equal(current.map.lots.length,1);assert.ok(current.subjects.some(x=>x.id===person));assert.ok(current.drafts.some(d=>d.answers.unidade==="Outro rascunho autorizado"&&!d.quarantined));pass("alterações por ACK próprio não quebram a cadeia; retrato renovado autorizado no final");
 await ctx.setOffline(true);await workspace.getByLabel("Qual providência deseja tomar?").selectOption("agenda");await workspace.getByLabel("Qual registro?").selectOption(agendaId);await workspace.getByLabel("O que deseja fazer?").selectOption("REPROGRAMADA");await workspace.getByLabel("Data",{exact:true}).fill("2027-01-05");await workspace.getByLabel("O que aconteceu?",{exact:true}).fill("Outra solicitação");await workspace.getByRole("button",{name:"Guardar providência para sincronizar"}).click();
 const sentBefore=writes.length;scopeRevision="e".repeat(64);agendaVisible=false;
 await ctx.setOffline(false);await workspace.getByText("Desbloquear dados do dispositivo").waitFor();assert.equal(writes.length,sentBefore);
 await ctx.setOffline(true);await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByRole("alert").filter({hasText:/autorização anterior foi bloqueada/i}).waitFor();assert.equal(await page.getByText("Agenda de teste",{exact:true}).count(),0);assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);pass("transferência conhecida online persiste bloqueio; desconectar imediatamente não reabre cofre");
 await ctx.setOffline(false);
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Renovar autorização vencida"}).click();await workspace.getByText(/Autorização renovada/).waitFor();await workspace.getByText(/Autorização bloqueada/).waitFor();
 const after=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user);assert.equal(after.lease.scopeRevision,"e".repeat(64));assert.equal(after.map,null);assert.equal(after.subjects.length,0);assert.ok(after.operations.some(o=>o.status==="blocked"&&o.quarantined));assert.equal(await page.getByText("Agenda de teste",{exact:true}).count(),0);pass("transferência com mapa inalterado bloqueia antes do replay, renovação preserva fila cifrada sem revelar destino");
 await workspace.getByRole("button",{name:"Atualizar dados de campo"}).click();await workspace.getByText("Preparação atualizada. Pendências preservadas.",{exact:true}).waitFor();
 const restored=await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user);
 assert.ok(restored.drafts.some(d=>d.answers.unidade==="Outro rascunho autorizado"&&!d.quarantined));
 assert.ok(restored.operations.some(o=>o.status==="blocked"&&o.quarantined));assert.equal(await page.getByText("Agenda de teste",{exact:true}).count(),0);
 await workspace.getByRole("button",{name:/Retomar Novo domicílio/}).click();await workspace.getByLabel("Qual a rua?").waitFor();pass("reautorização seletiva retoma endereço atual comprovado, mantém antiga pessoa transferida protegida");
 await workspace.getByRole("button",{name:"Bloquear agora"}).click();denied=true;
 await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByRole("alert").filter({hasText:/Lotação não autorizada/}).waitFor();
 await ctx.setOffline(true);await workspace.getByLabel("Frase secreta",{exact:true}).fill(secret);await workspace.getByRole("button",{name:"Desbloquear",exact:true}).click();await workspace.getByRole("alert").filter({hasText:/autorização anterior foi bloqueada/i}).waitFor();assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);pass("negação explícita online enquanto cofre estava fechado sela autorização; não reabre offline");


 const otherTab=await ctx.newPage();await otherTab.goto(origin+"/matrixia/");await otherTab.evaluate(()=>localStorage.removeItem("matrixia:acs:offline-owner"));await page.getByText(/Não existe uma preparação de campo selecionada/).waitFor();assert.equal(await page.evaluate(u=>window.__offlineTest.offlineSnapshot(u),user),null);await otherTab.close();pass("remoção do seletor em outra aba limpa e bloqueia rota standalone");
 assert.deepEqual(errors,[]);pass("nenhuma exceção JavaScript");
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true})}
console.log("OFFLINE_CHAIN_BROWSER_PASS_TOTAL",checks);
