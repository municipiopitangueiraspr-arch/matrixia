// Execute repository Edge handlers in a VM, replacing ONLY their external
// Auth/HTTP clients with local fixtures. SQL calls execute actual functions
// in PGlite with the respective roles; legacy register_invited_user contract,
// auth trigger and email collector are explicit synthetic boundaries.
import vm from "node:vm";
import ts from "typescript";
import {readFile} from "node:fs/promises";
import {uid} from "./db.mjs";
const origin="http://127.0.0.1:4211";
const transpile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const ok=data=>({data,error:null});
export async function handleEdge(fixture,actor,name,body){
 if(!["invite-municipal-user","governance-first-access"].includes(name))return {data:null,error:{code:"fixture"}};
 const token="fixture."+Buffer.from(JSON.stringify({session_id:fixture.sessions.get(actor)})).toString("base64url")+".local";
 const user={auth:{getUser:async()=>ok({user:{id:uid(actor)}}),resetPasswordForEmail:async(email)=>fixture.deliverExisting(email,"RECOVERY")},rpc:(fn,args)=>fixture.run(actor,fn,args)};
 const service={rpc:(fn,args)=>fixture.asService(fn,args),
  auth:{admin:{
    inviteUserByEmail:async(email)=>{if(fixture.g03Identity){const existing=await fixture.serial(async()=>{return (await fixture.db.query("SELECT 1 FROM auth.users WHERE email=$1",[email])).rows.length});if(existing)return fixture.deliverExisting(email,"RESEND");}return fixture.createAuth(email,false,{})},
    createUser:async(args)=>fixture.createAuth(args.email,true,args.app_metadata),
    updateUserById:async(id,attrs)=>{fixture.passwords.set(id,attrs.password);return ok({});},
    signOut:async()=>ok({})}},
  from(table){let filter={};const allowed=["municipal_secretariats","municipal_org_units","municipal_roles","municipal_modules"];if(!allowed.includes(table))throw Error("unsupported fixture table");const x={select:()=>x,eq:(k,v)=>{filter[k]=v;return x},in:async(k,ids)=>{const rows=await fixture.serial(async()=>{await fixture.db.exec("RESET ROLE");return (await fixture.db.query("SELECT id FROM public."+table+" WHERE id=ANY($1::text[])",[ids])).rows;});return ok(rows)},maybeSingle:async()=>{const rows=await fixture.serial(async()=>{await fixture.db.exec("RESET ROLE");return (await fixture.db.query("SELECT id FROM public."+table+" WHERE id=$1 AND is_active=true",[filter.id])).rows;});return ok(rows[0]||null)}};return x;}
 };
 let handler;
 const env={SUPABASE_URL:"https://fixture.invalid",SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",MUNICIPAL_PORTAL_URL:origin+"/matrixia/"};
 const ctx=vm.createContext({Request,Response,Headers,URL,TextEncoder,atob,btoa,crypto,console:{warn:()=>{}},Deno:{env:{get:k=>env[k]},serve:h=>handler=h}});
 const shared={exports:{}};vm.runInContext("(function(require,module,exports){"+transpile(await readFile(new URL("../../supabase/functions/_shared/governance-errors.ts",import.meta.url),"utf8"))+"})",ctx)(()=>{throw Error("unexpected")},shared,shared.exports);
 const mod={exports:{}};vm.runInContext("(function(require,module,exports){"+transpile(await readFile(new URL("../../supabase/functions/"+name+"/index.ts",import.meta.url),"utf8"))+"})",ctx)(n=>n.startsWith("jsr:")?{}:n==="npm:@supabase/supabase-js@2"?{createClient:(_,key)=>key==="fixture-service"?service:user}:n.endsWith("governance-errors.ts")?shared.exports:(()=>{throw Error(n)})(),mod,mod.exports);
 const res=await handler(new Request(origin+"/g01-edge",{method:"POST",headers:{Authorization:"Bearer "+token,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)}));
 const data=await res.json();
 return {data,error:res.ok?null:{code:data.code||String(res.status),message:data.error||"fixture error"},status:res.status};
}
