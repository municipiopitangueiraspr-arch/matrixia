// Real Home entry point with a synthetic session and read-only RPC projections.
// Distinguishes a field-only ACS from global admin and no-module configuration.
// Does not contact Supabase or create a real login.
import {createRequire} from "node:module";
import {createServer} from "vite";
import {writeFile,unlink} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const name="acs-entry-smoke-"+process.pid,html=path.join(root,"client",name+".html"),source=path.join(root,"client",name+".tsx");
let browser,server,count=0;const pass=s=>{count++;console.log("PASS",s)};
try{
 process.chdir(root);process.env.VITE_SUPABASE_URL="https://homologacao.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="fixture-non-secret";
 await writeFile(html,'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/'+name+'.tsx"></script></html>',{flag:"wx"});
 await writeFile(source,`
import React from "react";import {createRoot} from "react-dom/client";import Home from "./src/pages/Home";import {DialogProvider} from "./src/contexts/DialogContext";import {supabase} from "./src/lib/supabase";import "./src/index.css";
const mode=new URLSearchParams(location.search).get("mode");
const user={id:"00000000-0000-4000-8000-000000000001",email:"acs@example.invalid",user_metadata:{name:"ACS sintético"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"};
let role=mode==="admin"?"SYSTEM_ADMIN":"ACS";let module_ids=mode==="missing"||mode==="revoked"?[]:["census"];
(supabase.auth as any).getSession=async()=>({data:{session:{user}},error:null});
(supabase.auth as any).onAuthStateChange=()=>({data:{subscription:{unsubscribe(){}}}});
(supabase.auth as any).getUser=async()=>({data:{user},error:null});
(supabase as any).rpc=async(name:string,args:any={})=>{
 if(name==="municipal_governance_first_access_status")return {data:{status:"LIBERADO"},error:null};
 if(name==="municipal_governance_get_my_context")return {data:{status:mode==="revoked"?"pending-assignment":"ready",is_administrator:mode==="admin",user:{id:1,auth_user_id:user.id,first_access_pending:false},assignments:mode==="revoked"?[]:[{role_id:role,module_ids}],module_ids},error:null};
 if(name==="health_acs_entry_profile")return {data:mode!=="admin",error:null};
 if(name==="health_acs_field_context")return {data:mode==="admin"?[]:[{assignment_id:"a",municipality_id:"m",municipio_id:"t",microarea_id:"area",microarea_name:"Área sintética",team_name:"Equipe",establishment_name:"UBS",map_version_id:null}],error:null};
 if(name==="municipal_governance_acs_effective_tasks")return {data:mode==="admin"?[]:["acs.visita.agendar"],error:null};
 return {data:[],error:null};
};
(supabase as any).from=()=>({select:()=>({order:()=>({limit:async()=>({data:[],error:null})})})});
createRoot(document.getElementById("root")!).render(<DialogProvider><Home/></DialogProvider>);
`,{flag:"wx"});
 server=await createServer({server:{host:"127.0.0.1",port:4197,strictPort:true},logLevel:"error"});await server.listen();
 const origin="http://127.0.0.1:4197";
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=await browser.newContext();await ctx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const page=await ctx.newPage();
 await page.goto(origin+"/"+name+".html?mode=field");
 await page.getByText("Agendar visita",{exact:true}).first().waitFor();
 assert.equal(await page.getByText("Administração e Finanças",{exact:true}).count(),0);pass("field-only ACS enters directly into governed work desk without broad secretariat cards");
 await page.goto(origin+"/"+name+".html?mode=missing");
 await page.getByText("Seu módulo ACS ainda não foi liberado.",{exact:false}).waitFor();
 assert.equal(await page.getByText("Administração e Finanças",{exact:true}).count(),0);pass("field-only without module stays in configuration landing");
 await page.goto(origin+"/"+name+".html?mode=revoked");await page.getByText("Seu módulo ACS ainda não foi liberado.",{exact:false}).waitFor();assert.equal(await page.getByText("Administração e Finanças",{exact:true}).count(),0);pass("revoked field user remains in configuration landing, not broad dashboard");
 await page.goto(origin+"/"+name+".html?mode=admin");
 await page.getByRole("heading",{name:"O que vamos fazer hoje?"}).waitFor();
 await page.getByRole("button",{name:"Minhas atividades",exact:true}).click();
 assert.equal(await page.getByRole("button",{name:/Agendar visita/}).count(),0);pass("global administrator does not receive field ACS journey by inheritance");
 await ctx.close();console.log("ACS_ENTRY_BROWSER_PASS_TOTAL",count);
}finally{await browser?.close();await server?.close();await unlink(source).catch(()=>{});await unlink(html).catch(()=>{});}
