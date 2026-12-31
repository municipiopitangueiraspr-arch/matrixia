// Synthetic provider double. No actual Supabase call or credential.
import assert from "node:assert/strict";import {build} from "esbuild";
const js=(await build({entryPoints:["backend/functions/pu-governanca/reset-provider.ts"],bundle:true,format:"cjs",platform:"node",write:false})).outputFiles[0].text;
const mod={exports:{}};new Function("module","exports",js)(mod,mod.exports);const {resetProviderPassword}=mod.exports;
const subject=crypto.randomUUID(),fixturePassword="FixtureOnly123456";
const user={id:subject,role:"authenticated",is_anonymous:false};
let look={data:{user},error:null},result={data:{user},error:null},writes=0;
const provider={getUserById:async id=>{assert.equal(id,subject);return look},updateUserById:async(id,body)=>{assert.equal(id,subject);assert.deepEqual(Object.keys(body),["password"]);assert.equal(body.password,fixturePassword);writes++;return result}};
look={data:{user:{...user,id:crypto.randomUUID()}},error:null};
await assert.rejects(resetProviderPassword(provider,subject,fixturePassword),/não confirmou a identidade/);assert.equal(writes,0);
look={data:{user},error:null};result={data:{user:null},error:{status:503}};
await assert.rejects(resetProviderPassword(provider,subject,fixturePassword),/não foi confirmada/);assert.equal(writes,1);
result={data:{user},error:null};await resetProviderPassword(provider,subject,fixturePassword);assert.equal(writes,2);
console.log("PASS E2 provedor simulado: identidade exata exigida, somente senha atualizada, falta de confirmação não libera conta.");
