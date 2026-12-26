// Test-only guard. Fail if Node tries to use a non-loopback network host.
// Playwright browser contexts also block external requests in their fixtures.
import net from "node:net";
import http from "node:http";
import https from "node:https";
const isLocal=h=>h===undefined||h===null||["localhost","127.0.0.1","::1","[::1]"].includes(String(h).toLowerCase());
const requireLocal=(h)=>{if(!isLocal(h))throw new Error("G02: teste local bloqueou host externo");};
const origConnect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 const a=Array.isArray(args[0])?args[0][0]:args[0];
 if(typeof a==="object"&&a!==null)requireLocal(a.host||a.hostname);
 else if(typeof a==="number"&&typeof args[1]==="string")requireLocal(args[1]);
 return origConnect.apply(this,args);
};
for(const mod of [http,https])for(const key of ["request","get"]){
 const old=mod[key];mod[key]=function(...args){const a=args[0];if(typeof a==="string"||a instanceof URL)requireLocal(new URL(a).hostname);else requireLocal(a?.hostname||a?.host);return old.apply(this,args);};
}
const realFetch=globalThis.fetch;
globalThis.fetch=(resource,init)=>{const uri=resource instanceof Request?resource.url:resource;const parsed=new URL(uri);requireLocal(parsed.hostname);return realFetch(resource,init);};
if(!process.env.VITE_SUPABASE_URL||!isLocal(new URL(process.env.VITE_SUPABASE_URL).hostname))throw new Error("G02: VITE_SUPABASE_URL deve ser loopback para iniciar os testes");
if(!process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("synthetic-"))throw new Error("G02: chave exclusivamente sintética obrigatória");
