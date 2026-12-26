#!/usr/bin/env node
// Independent raw PG17 single-user probe. No socket, no TCP and no service.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
if(process.env.G03_NATIVE_CONFIRM!=="DISPOSABLE_NATIVE_FIXTURE"){console.error("Confirmação do cluster descartável obrigatória.");process.exit(2);}
const bin=resolve(process.env.G03_NATIVE_PG_BIN??"/nonexistent");
const env={...process.env,LD_LIBRARY_PATH:join(dirname(bin),"lib")};
for(const key of Object.keys(env))if(key.startsWith("PG"))delete env[key];
function cmd(name,args,input){
 const r=spawnSync(join(bin,name),args,{env,encoding:"utf8",input,timeout:30000});
 if(r.error||r.status!==0)throw Error(`${name} falhou: ${r.stderr?.trim().slice(-400)??r.error?.code??r.status}`);
 return (r.stdout??"")+"\n"+(r.stderr??"");
}
const version=cmd("postgres",["--version"]).trim();assert.match(version,/^postgres \(PostgreSQL\) 17\./);
const working=mkdtempSync(join(tmpdir(),"mia-g03-single-")),data=join(working,"data");
const results={mode:"PostgreSQL17-single-user-fixture",version,checks:[],fullSupabaseAuth:false,concurrency:false,limitations:["Executa SQL nativo PostgreSQL em cluster recém-criado; não abre servidor ou conexão de rede.","G20 com dois backends e Auth/Mailpit não executados. Duplicação sequencial não substitui concorrência.","Fixture G01 tem schema/identidade Auth sintéticos e função municipal legada simulada; não homologação do baseline."],status:"IN_PROGRESS"};
const migration=name=>readFileSync(join(root,"supabase","migrations",name),"utf8");
const bridge=(sql,name)=>{const block=sql.split(`-- bridge:${name}\n`)[1]?.split("-- endbridge")[0];assert(block,`bridge ausente ${name}`);return block};
function block(sql){
 // -j uses blank line as interactive delimiter; collapse only physically
 // empty lines (not any nonempty source line) and append delimiter once.
 return cmd("postgres",["--single","-j","-D",data,"postgres"],sql.replace(/\n[ \t]*\n+/g,"\n").trim()+"\n\n");
}
function check(id,actual,expected){assert.deepEqual(actual,expected,id);results.checks.push({id,status:"PASS",actual});}
function succeed(sql){const output=block(sql);if(/\b(?:ERROR|FATAL|PANIC):/.test(output))throw Error(output.replaceAll(working,"<CLUSTER>").match(/\b(?:ERROR|FATAL|PANIC):[^\n]*/)?.[0]??"SQL error");return output}
function value(sql){const output=succeed(sql);return output.match(/\d+: valor = "([^"]*)"/)?.[1]??null}
function failure(sql,pattern){const output=block(sql);return pattern.test(output)}
try{
 cmd("initdb",["-D",data,"--no-locale","--encoding=UTF8","--auth-local=trust","--auth-host=reject","-U","mia_lab"]);
 check("EMPTY_APP_PRIVATE",value("SELECT (to_regnamespace('app_private') IS NULL)::text AS valor;"),"true");
 check("EMPTY_LEGACY_USER_RPC",value("SELECT (to_regprocedure('public.municipal_governance_register_invited_user(uuid,text,text,text,text[],text[])') IS NULL)::text AS valor;"),"true");
 const first=migration("20261125004000-biblioteca-saas-operacao-legado.sql").replace(/^\s*--.*$/gm,"").split(";")[0]+";";
 check("EMPTY_FIRST_MIGRATION_FAILS",failure(first,/ERROR:\s+schema "app_private" does not exist/),true);
 succeed(readFileSync(join(root,"scripts","g01","fixture.sql"),"utf8"));
 succeed(migration("20261225113735_governanca_primeiro_acesso.sql"));
 succeed(migration("20261225113739_governanca_provisionamento_atomico.sql"));
 succeed(bridge(migration("20261225122259_governanca_service_rpc_bindings.sql"),"municipal_governance_prepare_provision_service"));
 check("SERVICE_NO_PRIVATE_USAGE",value("SELECT has_schema_privilege('service_role','app_private','USAGE')::text AS valor;"),"false");
 const call=(id,actor="00000000-0000-4000-8000-000000000001")=>`SELECT public.municipal_governance_prepare_provision_service('${id}','${actor}','00000000-0000-4000-8000-000000000050','g20.native@example.invalid','CONVITE','G20 Pessoa Teste','ADMINISTRATIVO','{}','{census}','ubs-centro','ACS','{acs.visita.agendar}');`;
 const firstId="90000000-0000-4000-8000-000000000001",secondId="90000000-0000-4000-8000-000000000002";
 check("CLIENT_DENIED_PREPARE",failure("SET ROLE authenticated;"+call(firstId),/ERROR:\s+permission denied for function municipal_governance_prepare_provision_service/),true);
 check("SECRETARY_DENIED_PREPARE",failure("SET ROLE service_role;"+call(firstId,"00000000-0000-4000-8000-000000000006"),/ERROR:\s+Administrador municipal vigente obrigatório/),true);
 succeed("SET ROLE service_role;"+call(firstId));
 check("SEQUENTIAL_DUPLICATE_REJECTED",failure("SET ROLE service_role;"+call(secondId),/ERROR:\s+duplicate key value violates unique constraint/),true);
 check("SEQUENTIAL_ONE_RESERVATION",value("SELECT count(*)::text AS valor FROM app_private.governance_provision_requests WHERE email='g20.native@example.invalid';"),"1");
 check("SEQUENTIAL_NO_AUTH_OR_PROFILE",value("SELECT ((SELECT count(*) FROM auth.users WHERE email='g20.native@example.invalid')+(SELECT count(*) FROM public.usuarios WHERE email='g20.native@example.invalid'))::text AS valor;"),"0");
 check("SEQUENTIAL_NO_PROVISION_AUDIT",value("SELECT count(*)::text AS valor FROM municipal_access_audit WHERE action='USER_PROVISIONED';"),"0");
 results.status="PASS_NATIVE_SEQUENTIAL_ONLY";
}catch(e){results.status="FAIL_NATIVE_SEQUENTIAL";results.error=e.message;process.exitCode=1}
finally{rmSync(working,{recursive:true,force:true});console.log(JSON.stringify(results,null,2))}
