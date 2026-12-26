#!/usr/bin/env node
// Static inventory and optional read-only check against explicitly marked G02
// local synthetic stack. Does not connect to any service in the default mode.
import { readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isolatedConfig, psqlSpec } from "../g02/isolated-preflight.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const dir=resolve(root,"supabase/migrations");
const files=readdirSync(dir).filter(x=>/^\d+.*\.sql$/.test(x)).sort();
const sources=files.map(name=>[name,readFileSync(resolve(dir,name),"utf8")]);
const defs=new Map();
function add(name,kind,source,line) {
  name=name.toLowerCase().replaceAll('"',"");
  const rows=defs.get(name)??[];
  rows.push({kind,source,line});
  defs.set(name,rows);
}
const names='(?:[a-z_][a-z0-9_]*|"[a-z_][a-z0-9_]*")';
for(const [name,sql] of sources){
  // Lexical evidence of CREATE, not a parser or guarantee of correct order/body.
  // Remove whole comment lines only; source filenames and line numbers retained.
  const s=sql.replace(/^\s*--[^\n]*/gm,m=>m.replace(/[^\n]/g," "));
  const re=new RegExp('\\bcreate\\s+(?:or\\s+replace\\s+)?(function|procedure|table|view|materialized\\s+view|schema)\\s+(?:if\\s+not\\s+exists\\s+)?('+names+'(?:\\s*\\.\\s*'+names+')?)','gi');
  for(const m of s.matchAll(re)){
    const obj=m[2].replaceAll(" ","").replaceAll(/\s/g,"");
    const qualified=obj.includes(".")||m[1].toLowerCase()==="schema"?obj:`public.${obj}`;
    add(qualified,m[1].toLowerCase(),name,s.slice(0,m.index).split("\n").length);
  }
}
const baseline=[
  {kind:"schema",name:"app_private",reason:"primeira migration + helpers de Governança"},
  {kind:"relation",name:"public.usuarios",reason:"identidade institucional/trigger Auth"},
  {kind:"relation",name:"public.vinculos_acesso_municipais",reason:"vínculo de município; constraint alterada em 20261225113739"},
  {kind:"relation",name:"public.municipal_roles",reason:"papéis"},
  {kind:"relation",name:"public.municipal_org_units",reason:"estrutura"},
  {kind:"relation",name:"public.municipal_modules",reason:"catálogo"},
  {kind:"relation",name:"public.municipal_user_assignments",reason:"atribuições"},
  {kind:"relation",name:"public.municipal_assignment_modules",reason:"módulos atribuídos"},
  {kind:"relation",name:"public.municipal_assignment_scopes",reason:"escopos"},
  {kind:"relation",name:"public.municipal_access_audit",reason:"histórico"},
  {kind:"relation",name:"public.municipal_user_invite_requests",reason:"fila de convites"},
  {kind:"relation",name:"public.municipal_secretariats",reason:"catálogo de secretarias"},
  {kind:"relation",name:"public.municipal_user_modules",reason:"concessão legada, pós-condição conta sem vínculo"},
  {kind:"relation",name:"public.municipal_user_secretariats",reason:"concessão legada, pós-condição conta sem vínculo"},
  {kind:"relation",name:"public.municipal_role_module_restrictions",reason:"compatibilidade dos papéis com módulos"},
  {kind:"relation",name:"public.bib_leitores",reason:"FK da primeira migration"},
  {kind:"relation",name:"public.bib_exemplares",reason:"FK da primeira migration"},
  {kind:"relation",name:"public.bib_configuracoes",reason:"RPCs da primeira migration"},
  {kind:"function",name:"app_private.current_tenant_id",signature:"app_private.current_tenant_id()",reason:"default de tenant da primeira migration"},
  {kind:"function",name:"public.municipal_governance_register_invited_user",signature:"public.municipal_governance_register_invited_user(uuid,text,text,text,text[],text[])",reason:"finalização de provisionamento e conta institucional"},
  {kind:"function",name:"public.municipal_governance_list_roles",signature:"public.municipal_governance_list_roles()",reason:"catálogo de papéis"},
  {kind:"function",name:"public.municipal_governance_list_org_units",signature:"public.municipal_governance_list_org_units()",reason:"catálogo de unidades"},
  {kind:"function",name:"public.municipal_governance_validate_assignment",signature:"public.municipal_governance_validate_assignment(text,text[])",reason:"validação de concessões"},
  {kind:"function",name:"public.municipal_governance_save_module",signature:"public.municipal_governance_save_module(text,text,text,text,text,integer,boolean)",reason:"disponibilidade de módulo"},
  {kind:"function",name:"public.municipal_role_module_compatible",signature:"public.municipal_role_module_compatible(text,text)",reason:"validação do papel por módulo"},
  {kind:"function",name:"app_private.current_municipio_id",signature:"app_private.current_municipio_id()",reason:"limites municipais"},
];
const platform=[
  {kind:"schema",name:"auth",reason:"Supabase Auth"},
  {kind:"relation",name:"auth.users",reason:"GoTrue, trigger de identidade real"},
  {kind:"relation",name:"auth.sessions",reason:"controle de sessão após primeiro acesso"},
  {kind:"function",name:"auth.uid",signature:"auth.uid()",reason:"identidade JWT"},
  {kind:"function",name:"auth.jwt",signature:"auth.jwt()",reason:"identificador de sessão"},
  {kind:"trigger",name:"auth.users/trigger_institucional_candidato",reason:"trigger original de criação de public.usuarios; resultado positivo exige revisão manual"},
];
const filesToScan=[
  "client/src/components/GovernanceModule.tsx",
  "client/src/components/GovernanceFirstAccess.tsx",
  "supabase/functions/invite-municipal-user/index.ts",
  "supabase/functions/governance-first-access/index.ts",
  ...readdirSync(resolve(root,"client/src/mia/governance")).filter(x=>/\.(tsx?|mts)$/.test(x)&&!x.includes(".test.")).map(x=>"client/src/mia/governance/"+x),
];
const calls=new Map();
for(const name of filesToScan){
  const s=readFileSync(resolve(root,name),"utf8");
  for(const m of s.matchAll(/\.rpc\(\s*["']([a-z0-9_]+)["']/gi)){
    const obj="public."+m[1],rows=calls.get(obj)??[];
    rows.push({source:name,line:s.slice(0,m.index).split("\n").length});
    calls.set(obj,rows);
  }
}
const sourceInfo=x=>({...x,definitions:defs.get(x.name)??[],status:defs.has(x.name)?"CREATE_DECLARADO":"ORIGEM_AUSENTE"});
const baselineReport=baseline.map(sourceInfo);
const platformReport=platform.map(sourceInfo);
const rpcReport=Array.from(calls.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([name,usage])=>({...sourceInfo({kind:"function",name}),usage}));
const result={mode:"static_source_inventory",migrationCount:files.length,firstMigration:files[0],lastMigration:files.at(-1),baseline:baselineReport,platform:platformReport,rpcs:rpcReport,limitations:["CREATE reconhecido lexicalmente, não comprova assinatura nem execução.","Ausência de CREATE explícito exige origem histórica ou confirmação do catálogo instalado; não fabricar função.","Chamadas dinâmicas podem não aparecer no inventário; revisão manual continua necessária."]};
const sqlValue=x=>"'"+x.replaceAll("'","''")+"'";
const registryCheck=x=>{
  if(x.kind==="trigger")return `EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=to_regclass('auth.users') AND NOT t.tgisinternal AND t.tgenabled<>'D' AND pg_get_functiondef(t.tgfoid) ~* 'usuarios')`;
  const q=sqlValue(x.signature??x.name);
  if(x.kind==="schema") return `to_regnamespace(${q}) IS NOT NULL`;
  if(x.kind==="relation") return `to_regclass(${q}) IS NOT NULL`;
  if(x.signature)return `to_regprocedure(${q}) IS NOT NULL`;
  const [schema,name]=x.name.split(".");
  return `EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=${sqlValue(schema)} AND p.proname=${sqlValue(name)})`;
};
const inventory=[...baseline,...platform,...rpcReport.filter(x=>!baseline.some(b=>b.name===x.name))];
const sql="BEGIN READ ONLY;\n"+inventory.map(x=>`SELECT ${sqlValue(x.name)}, ${registryCheck(x)};`).join("\n")+"\nROLLBACK;\n";
if(process.argv.includes("--sql")){process.stdout.write(sql);process.exit(0);}
function localCatalog(cfg) {
  const connection=psqlSpec(cfg.db);
  const read=input=>spawnSync("psql",connection.args,{input,env:connection.env,encoding:"utf8",timeout:15000});
  const pre=read("BEGIN READ ONLY; SELECT current_setting('server_version_num')||'|'||coalesce(obj_description(oid,'pg_database'),'') FROM pg_database WHERE datname=current_database(); ROLLBACK;\n");
  if(pre.error||pre.status!==0)throw Error("psql local indisponível ou banco não acessível.");
  const [version,marker]=pre.stdout.trim().split("|");
  if(!(Number(version)>=170000&&Number(version)<180000)||marker!==`G02-SYNTHETIC-${cfg.marker}`)throw Error("Versão ou marcador local descartável inválido.");
  return read(sql);
}
if(process.argv.includes("--installed")){
  // The G02 preflight enforces loopback, PG17, disposable marker; still READ ONLY.
  try{
    const cfg=isolatedConfig();const p=localCatalog(cfg);
    if(p.error||p.status!==0)throw Error("Consulta local de catálogo não concluída.");
    const checks=p.stdout.trim().split("\n").map(s=>{const [name,value]=s.split("|");return {name,present:value==="t"}});
    if(checks.length!==inventory.length)throw Error("Catálogo retornou resultado incompleto.");
    console.log(JSON.stringify({...result,mode:"installed_local_catalog_read_only",checks},null,2));
    if(checks.some(x=>!x.present))process.exitCode=2;
  }catch(e){console.error("BLOQUEADO:",e.message);process.exitCode=2;}
}else{
  console.log(JSON.stringify(result,null,2));
  if(baselineReport.some(x=>x.status==="ORIGEM_AUSENTE"))process.exitCode=2;
}
