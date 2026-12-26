import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const loopback=(name,value,protocols)=>{
 if(!value)throw Error(name+" ausente");
 const u=new URL(value);
 // G03: use numeric loopback exclusively (avoid DNS/hosts-file indirection).
 if(!["127.0.0.1","[::1]"].includes(u.hostname)||!protocols.includes(u.protocol)||!u.port)throw Error(name+": somente IP local explícito");
 if(u.protocol==="http:"&&(u.username||u.password||u.hash))throw Error(name+": credenciais/fragmentos HTTP não permitidos");
 return u;
};
export function psqlSpec(value,env=process.env){
 const u=loopback("G02_DB_URL",value,["postgres:","postgresql:"]);
 // libpq interprets connection parameters in URI query, even host/hostaddr;
 // psql -d also interprets connection strings. Never pass unchecked URI.
 if(u.search||u.hash||!/^\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}$/.test(u.pathname)||!(/^[A-Za-z0-9_][A-Za-z0-9_-]{0,62}$/.test(decodeURIComponent(u.username))))
  throw Error("G02_DB_URL: usuário/banco simples e nenhum parâmetro ou fragmento");
 const childEnv=Object.fromEntries(Object.entries(env).filter(([k])=>!k.startsWith("PG")&&k!=="PSQLRC"));
 childEnv.PGPASSWORD=decodeURIComponent(u.password);
 childEnv.PGPASSFILE="/dev/null";childEnv.PGCONNECT_TIMEOUT="8";
 childEnv.PGSSLMODE="disable";childEnv.PGOPTIONS="-c statement_timeout=20000 -c standard_conforming_strings=on";
 const args=["-X","-w","-qAt","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose",
  "-h",u.hostname.replace(/^\[|\]$/g,""),"-p",u.port,"-U",decodeURIComponent(u.username),"-d",u.pathname.slice(1)];
 return {args,env:childEnv};
}
function originOnly(name,value){
 const u=loopback(name,value,["http:"]);
 if(u.pathname!=="/"||u.search)throw Error(name+": informe somente a origem local");
 return u.origin;
}
export function apiRequestUrl(value,origin){
 const u=loopback("requisição API",value,["http:"]);
 if(u.origin!==origin)throw Error("requisição API: origem diferente da stack confirmada");
 return u;
}
export function isolatedConfig(env=process.env,execArgv=process.execArgv){
 if(env.G02_ISOLATED!=="I_CONFIRM_DISPOSABLE_SYNTHETIC")throw Error("G02_ISOLATED deve confirmar ambiente descartável e sintético");
 // Prevent an inherited environment proxy from redirecting even local HTTP.
 if(env.NODE_USE_ENV_PROXY==="1"||/--use-env-proxy\b/.test(env.NODE_OPTIONS||"")||execArgv.some(x=>/^--use-env-proxy(?:=|$)/.test(x)))
  throw Error("Desative proxy de ambiente Node para o laboratório");
 const api=originOnly("G02_API_URL",env.G02_API_URL),mail=originOnly("G02_MAILPIT_URL",env.G02_MAILPIT_URL);
 const db=loopback("G02_DB_URL",env.G02_DB_URL,["postgres:","postgresql:"]);
 psqlSpec(db.toString(),env);
 const marker=env.G02_MARKER;
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(marker||""))throw Error("G02_MARKER ausente/inválido");
 if(!env.G02_ANON_KEY)throw Error("G02_ANON_KEY ausente");
 return {api,db:db.toString(),mail,marker,anon:env.G02_ANON_KEY};
}
export function preflight(c){
 const connection=psqlSpec(c.db);
 const p=spawnSync("psql",connection.args,{env:connection.env,input:"BEGIN READ ONLY; SELECT current_setting('server_version_num')||'|'||coalesce(obj_description(oid,'pg_database'),'') FROM pg_database WHERE datname=current_database(); ROLLBACK;\n",encoding:"utf8",timeout:10000});
 if(p.error||p.status!==0)throw Error("psql local indisponível ou banco não acessível");
 const [v,marker]=p.stdout.trim().split("|");
 if(!(Number(v)>=170000&&Number(v)<180000))throw Error("PostgreSQL não é da família 17");
 if(marker!=="G02-SYNTHETIC-"+c.marker)throw Error("Marcador do banco descartável não corresponde; abortado sem escrita");
 return {version:Number(v),markerVerified:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const tools=Object.fromEntries(["docker","podman","psql","supabase"].map(n=>[n,spawnSync("which",[n],{encoding:"utf8"}).status===0]));
 console.log(JSON.stringify({tools,dockerSocket:existsSync("/var/run/docker.sock")}));
 try{console.log(JSON.stringify(preflight(isolatedConfig())))}catch(e){console.error("BLOQUEADO:",e.message);process.exitCode=2;}
}
