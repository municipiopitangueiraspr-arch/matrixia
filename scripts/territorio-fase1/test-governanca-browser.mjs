// Chromium smoke with synthetic fixtures only. No Auth or live database.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink,mkdir} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const name="governanca-smoke-"+process.pid;
const html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
const evidence=path.resolve(process.env.VISUAL_EVIDENCE_DIR||"governanca-evidence");
process.chdir(root);process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="fixture-non-secret";
let server,browser,checks=0;const pass=s=>{checks++;console.log("PASS",s)};
try{
 await mkdir(evidence,{recursive:true});
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React from "react";import {createRoot} from "react-dom/client";import {GovernanceModule} from "./src/components/GovernanceModule";import {GovernanceFirstAccess} from "./src/components/GovernanceFirstAccess";import {supabase} from "./src/lib/supabase";import {acsGovernanceCatalog} from "./src/lib/acsGovernanceCatalog";import "./src/index.css";
const units=[{id:"ssvs",name:"Secretaria de Saúde",code:"SAUDE",unit_type:"SECRETARIA",is_active:true,sort_order:1},{id:"ubs",parent_id:"ssvs",name:"Unidade Sintética",code:"UBS",unit_type:"UNIDADE",is_active:true,sort_order:2}];
const roles=[{id:"ACS",label:"Agente Comunitário",is_active:true},{id:"SYSTEM_ADMIN",label:"Administrador",is_active:true}];
const modules=[{id:"census",label:"ACS",is_ready:true,sort_order:1,description:"Jornadas territoriais"},{id:"compras",label:"Compras",is_ready:true,sort_order:2,description:"Pedidos e recebimentos"}];
const assignment={id:"assignment",role_id:"ACS",org_unit_id:"ubs",active:true,valid_from:"2026-01-01",module_ids:["census"],task_ids:["acs.visita.agendar"]};
const users=[{user_id:1,name:"Pessoa sintética",email:"pessoa@example.invalid",ativo:true,primeiro_acesso:false,assignments:[assignment]}];
const tasks=acsGovernanceCatalog.map((t,i)=>({...t,module_id:"census",task_group:t.group,is_active:true,status:"active",sort_order:i}));
let failQueue=false,failSnapshot=sessionStorage.getItem("fixture-fail")==="1"; const calls:string[]=[];(window as any).fixture={calls,failQueue:()=>failQueue=true,failSnapshot:(v:boolean)=>failSnapshot=v};
(supabase as any).rpc=async(n:string,args:any={})=>{calls.push(n);if(failSnapshot&&n==="municipal_governance_list_users_v2")return {data:null,error:{message:"fixture"}};const map:any={municipal_governance_get_my_context:[{is_admin:true}],municipal_governance_list_users_v2:users,municipal_governance_list_org_units:units,municipal_governance_list_roles:roles,municipal_governance_list_effective_access:[],municipal_governance_list_assignment_scopes:[],municipal_governance_list_pending_invite_requests_v2:[],municipal_governance_list_audit:[{id:"audit",action:"GRANT",created_at:"2026-01-01T12:00:00Z",actor_name:"Gestor sintético",target_name:"Pessoa sintética"}],municipal_governance_list_internal_notices:[],municipal_governance_scoped_task_context:{module_id:"census",catalog:tasks.map(t=>({id:t.id,label:t.label,description:t.description,surface:t.surface,group:t.group,active:true})),assignments:[{id:"assignment",user_id:1,name:"Pessoa sintética",email:"pessoa@example.invalid",unit:"Unidade Sintética",role:"ACS",pending_first_access:false,task_ids:["acs.visita.agendar"]}]}};
return {data:n.startsWith("municipal_governance_list_task_catalog")?(args.p_module_id==="census"?tasks:[]):map[n]??[],error:null}};
(supabase as any).from=()=>({select:()=>({order:()=>({limit:async()=>({data:modules,error:null})})})});
Object.defineProperty(supabase,"functions",{value:{invoke:async(n:string,a:any)=>{calls.push(a.body.action);return failQueue?{data:null,error:{message:"fixture"}}:{data:{ok:true,items:[{request_id:"synthetic",name:"Servidor pendente",email:"pendente@example.invalid",mode:"TEMPORARIA",created_at:"2026-01-01",expires_at:null,action:"REEMITIR"}]},error:null}}}});
const first=new URLSearchParams(location.search).has("first");
createRoot(document.getElementById("root")!).render(first?<GovernanceFirstAccess state={{status:"PENDENTE",nome:"Servidor sintético"}} onDone={async()=>{}} onLogout={async()=>{}}/>:<GovernanceModule user={{id:"fixture",email:"admin@example.invalid",user_metadata:{name:"Administrador sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"} as any} onBack={()=>{}} onLogout={()=>{}}/>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4185,strictPort:true},logLevel:"error"});await server.listen();
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
 const ctx=await browser.newContext({viewport:{width:1440,height:900}});await ctx.route("**/*",route=>route.request().url().startsWith("http://127.0.0.1:4185/")?route.continue():route.abort());
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 const url="http://127.0.0.1:4185/"+name+".html";
 await page.goto(url);await page.getByRole("navigation",{name:"Áreas de Governança"}).waitFor();await page.waitForTimeout(600);
 const tabs=["Mesa de trabalho","Resumo","Usuários","Convites e solicitações","Módulos","Estrutura organizacional","Atribuições de acesso","Permissões por tarefa","Acessos efetivos","Auditoria","Informativos da abertura"];
 for(const [width,height,mode] of [[1440,900,"desktop"],[900,1180,"tablet"]]){
  await page.setViewportSize({width,height});for(const [index,tab] of tabs.entries()){
   await page.getByRole("navigation",{name:"Áreas de Governança"}).getByRole("button",{name:tab,exact:true}).click();
   await page.waitForTimeout(120);await page.locator(".governance-main").waitFor();await page.evaluate(()=>scrollTo(0,0));
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);assert.equal(overflow,false,`${mode} ${tab}: horizontal overflow`);
   if(tab==="Usuários")assert.equal(await page.getByText("Recuperar cadastros e senhas provisórias").count(),0);
   if(tab==="Convites e solicitações"){const panel=page.getByRole("button",{name:/Recuperar cadastros/});assert.equal(await panel.getAttribute("aria-expanded"),"false");await panel.click();await page.getByText("Servidor pendente",{exact:true}).waitFor();await page.screenshot({path:path.join(evidence,`${mode}-04-recuperacao.png`),fullPage:true});await page.getByRole("button",{name:"Gerar nova senha"}).click();await page.getByRole("alertdialog").waitFor();await page.screenshot({path:path.join(evidence,`${mode}-04-confirmacao.png`)});await page.getByRole("button",{name:"Cancelar",exact:true}).click();await panel.click();}
   await page.screenshot({path:path.join(evidence,`${mode}-${String(index+1).padStart(2,"0")}.png`),fullPage:true});
  }
  await page.goto(url+"?first=1");await page.getByRole("heading",{name:"Complete seu primeiro acesso"}).waitFor();await page.screenshot({path:path.join(evidence,`${mode}-12-primeiro-acesso.png`),fullPage:true});
  await page.goto(url);await page.getByRole("navigation",{name:"Áreas de Governança"}).waitFor();await page.waitForTimeout(600);pass(mode+" — 11 abas, recuperação, confirmação e primeiro acesso");
 }
 await page.getByRole("navigation",{name:"Áreas de Governança"}).getByRole("button",{name:"Convites e solicitações",exact:true}).click();
 await page.evaluate(()=>window.fixture.failQueue());await page.getByRole("button",{name:/Recuperar cadastros/}).click();await page.getByRole("alert").waitFor();assert.equal(await page.getByRole("button",{name:"Gerar nova senha"}).count(),0);await page.screenshot({path:path.join(evidence,"tablet-recuperacao-erro.png"),fullPage:true});pass("falha da consulta é visível e não apresenta ações antigas");
 await page.evaluate(()=>sessionStorage.setItem("fixture-fail","1"));await page.reload();await page.getByRole("button",{name:"Tentar novamente"}).waitFor();assert.equal(await page.getByRole("button",{name:"Convidar nova pessoa"}).count(),0);await page.screenshot({path:path.join(evidence,"tablet-dados-nao-confirmados.png")});await page.evaluate(()=>{sessionStorage.removeItem("fixture-fail");window.fixture.failSnapshot(false)});await page.getByRole("button",{name:"Tentar novamente"}).click();await page.getByRole("button",{name:"Tentar novamente"}).waitFor({state:"hidden"});pass("carga parcial bloqueia operações e permite nova tentativa");
 assert.deepEqual(errors,[]);pass("nenhum erro JavaScript não tratado");
 console.log("BROWSER_PASS_TOTAL",checks);await ctx.close();
}finally{await browser?.close();await server?.close();await unlink(source).catch(()=>{});await unlink(html).catch(()=>{});}
