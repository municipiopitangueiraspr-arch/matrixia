#!/usr/bin/env node
// Native PG17 probe, deliberately not full Supabase/Auth homologation.
// Requires local PostgreSQL 17.6 binaries and pg driver (external lab only).
// Creates a fresh disposable cluster, listens on a private Unix socket only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
const root=fileURLToPath(new URL("../../",import.meta.url));
const bin=resolve(process.env.G03_NATIVE_PG_BIN??"/nonexistent");
const driver=resolve(process.env.G03_NATIVE_PG_DRIVER??"/nonexistent");
if(process.env.G03_NATIVE_CONFIRM!=="DISPOSABLE_NATIVE_FIXTURE"){console.error("G03_NATIVE_CONFIRM obrigatório; use somente cluster novo descartável.");process.exit(2);}
const env={...process.env,LD_LIBRARY_PATH:join(dirname(bin),"lib"),PGPASSFILE:"/dev/null"};
// Never inherit a libpq database target; this runner creates and addresses its own socket.
for(const key of Object.keys(env))if(key.startsWith("PG")&&!["PGPASSFILE"].includes(key))delete env[key];
const cmd=(name,args,allowFail=false)=>{
 const r=spawnSync(join(bin,name),args,{env,encoding:"utf8",timeout:25000});
 if(!allowFail&&(r.error||r.status!==0))throw Error(`${name} falhou (${r.status??r.error?.code??"?"}): ${(r.stderr||r.stdout||"").trim().slice(-500)}`);
 return r;
};
const version=cmd("postgres",["--version"]).stdout.trim();
assert.match(version,/^postgres \(PostgreSQL\) 17\./);
const {default:pg}=await import(pathToFileURL(driver));
const {Client}=pg;
const working=mkdtempSync(join(tmpdir(),"mia-g03-native-"));
const data=join(working,"data"),socket=join(working,"sock"),log=join(working,"server.log");
mkdirSync(socket,{mode:0o700});
const port=55473; // unique socket path prevents overlap; TCP listening is disabled.
const results={mode:"PostgreSQL17-nativo-fixture",version,fullSupabaseAuth:false,checks:[],limitations:["Banco descartável nativo; sem GoTrue, PostgREST, Edge server ou Mailpit.","Fixture G01 substitui identidade legada e tabelas Auth; não é homologação municipal nem solução de baseline."]};
const check=(id,actual,expected)=>{assert.deepEqual(actual,expected,id);results.checks.push({id,status:"PASS",actual});};
let started=false,clients=[];
async function connect(){
  const client=new Client({host:socket,port,user:"mia_lab",database:"postgres",connectionTimeoutMillis:5000,statement_timeout:8000});
  await client.connect();clients.push(client);return client;
}
async function scalar(c,statement,args=[]){return Object.values((await c.query(statement,args)).rows[0])[0]}
async function errorCode(c,statement,args=[]){try{await c.query(statement,args);return "NO_ERROR"}catch(e){return e.code||"UNKNOWN"}}
const migration=name=>readFileSync(join(root,"supabase","migrations",name),"utf8");
const bridge=(sql,name)=>{const block=sql.split(`-- bridge:${name}\n`)[1]?.split("-- endbridge")[0];assert(block,`bridge ausente ${name}`);return block};
try{
 cmd("initdb",["-D",data,"--no-locale","--encoding=UTF8","--auth-local=trust","--auth-host=reject","-U","mia_lab"]);
 cmd("pg_ctl",["-D",data,"-l",log,"-o",`-c listen_addresses='' -c unix_socket_directories='${socket}' -c port=${port} -c unix_socket_permissions=0700 -c shared_buffers=16MB`,"-w","start"]);started=true;
 const c=await connect(),a=await connect(),b=await connect();
 check("PG17_NO_TCP",await scalar(c,"SHOW listen_addresses"),"");
 check("PG17_VERSION",Math.floor(Number(await scalar(c,"SHOW server_version_num"))/10000),17);
 check("EMPTY_APP_PRIVATE",await scalar(c,"SELECT to_regnamespace('app_private') IS NULL"),true);
 check("EMPTY_LEGACY_USER_RPC",await scalar(c,"SELECT to_regprocedure('public.municipal_governance_register_invited_user(uuid,text,text,text,text[],text[])') IS NULL"),true);
 const first=migration("20261125004000-biblioteca-saas-operacao-legado.sql").replace(/^\s*--.*$/gm,"").split(";")[0];
 check("EMPTY_FIRST_MIGRATION_FAILS",await errorCode(c,first), "3F000");
 // The official Auth schemas would still not provide MatrixIA's private
 // application objects. Fixture below is explicitly for the G20 SQL probe.
 await c.query(readFileSync(join(root,"scripts","g01","fixture.sql"),"utf8"));
 await c.query(migration("20261225113735_governanca_primeiro_acesso.sql"));
 await c.query(migration("20261225113739_governanca_provisionamento_atomico.sql"));
 await c.query(bridge(migration("20261225122259_governanca_service_rpc_bindings.sql"),"municipal_governance_prepare_provision_service"));
 // The role has EXECUTE on helper, but deliberately no USAGE on app_private.
 check("PREPARE_SERVICE_NO_PRIVATE_USAGE",await scalar(c,"SELECT has_schema_privilege('service_role','app_private','USAGE')"),false);
 const actor="00000000-0000-4000-8000-000000000001",municipio="00000000-0000-4000-8000-000000000050";
 const actor2="00000000-0000-4000-8000-000000000002";
 // A second synthetic administrator is required to avoid a same-session serialization artifact.
 await c.query("INSERT INTO municipal_user_assignments(user_id,org_unit_id,role_id,active,valid_from) VALUES(2,'root','SYSTEM_ADMIN',true,current_date)");
 const p1=randomUUID(),p2=randomUUID(),email="g20.native@example.invalid";
 const args=(req,uid)=>[req,uid,municipio,email,"CONVITE","G20 Pessoa Teste","ADMINISTRATIVO",[],["census"],"ubs-centro","ACS",["acs.visita.agendar"]];
 const q="SELECT municipal_governance_prepare_provision_service($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::text[],$9::text[],$10::text,$11::text,$12::text[])";
 check("G20_INITIAL_RESERVATIONS",await scalar(c,"SELECT count(*)::int FROM app_private.governance_provision_requests WHERE email=$1",[email]),0);
 await a.query("SET ROLE authenticated");check("G20_CLIENT_BEFORE_SERVICE_DENIED",await errorCode(a,q,args(p1,actor)),"42501");
 await a.query("RESET ROLE");await a.query("BEGIN");await b.query("BEGIN");
 await a.query("SET LOCAL ROLE service_role");await b.query("SET LOCAL ROLE service_role");
 const pida=await scalar(a,"SELECT pg_backend_pid()"),pidb=await scalar(b,"SELECT pg_backend_pid()");
 check("G20_TWO_ACTUAL_BACKENDS",pida!==pidb,true);
 await a.query(q,args(p1,actor));
 let finished=false;
 const concurrent=b.query(q,args(p2,actor2)).then(()=>({code:"NO_ERROR"}),e=>({code:e.code})).finally(()=>{finished=true});
 try{
   let blocked=false;
   for(let i=0;i<40;i++){
     if(await scalar(c,"SELECT $1=ANY(pg_blocking_pids($2))",[pida,pidb])){blocked=true;break;}
     if(finished)break;
     await new Promise(r=>setTimeout(r,50));
   }
   check("G20_REAL_LOCK_WAIT",blocked,true);
 }finally{await a.query("COMMIT")}
 const loser=await concurrent;
 check("G20_UNIQUE_REJECTION",loser.code,"23505");await b.query("ROLLBACK");
 check("G20_ONE_RESERVATION",await scalar(c,"SELECT count(*)::int FROM app_private.governance_provision_requests WHERE email=$1",[email]),1);
 check("G20_WINNER_RESERVED",await scalar(c,"SELECT id::text FROM app_private.governance_provision_requests WHERE email=$1",[email]),p1);
 check("G20_NO_AUTH_OR_PROFILE_CREATED",await scalar(c,"SELECT ((SELECT count(*) FROM auth.users WHERE email=$1)+(SELECT count(*) FROM public.usuarios WHERE email=$1))::int",[email]),0);
 check("G20_NO_PROVISION_AUDIT",await scalar(c,"SELECT count(*)::int FROM public.municipal_access_audit WHERE action='USER_PROVISIONED'"),0);
 results.status="PASS_NATIVE_ONLY";
}catch(e){results.status="FAIL_NATIVE";results.error=e.message;try{results.serverLogTail=readFileSync(log,"utf8").replaceAll(working,"<CLUSTER>").trim().slice(-1800)}catch{}process.exitCode=1;}
finally{
 for(const c of clients.reverse()){try{await c.end()}catch{}}
 if(started||cmd("pg_ctl",["-D",data,"status"],true).status===0){const stop=cmd("pg_ctl",["-D",data,"-m","immediate","-w","stop"],true);if(stop.status!==0){results.stop="failed";process.exitCode=1;}else results.stop="verified";}
 if(results.stop!=="failed")rmSync(working,{recursive:true,force:true});
 console.log(JSON.stringify(results,null,2));
}
