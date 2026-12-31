// Controlled provider double only. No SDK network, credentials or actual users.
import assert from "node:assert/strict";
import {build} from "esbuild";
const js=(await build({entryPoints:["backend/functions/pu-governanca/enrollment-provider.ts"],bundle:true,format:"cjs",platform:"node",write:false})).outputFiles[0].text;
const mod={exports:{}};new Function("module","exports",js)(mod,mod.exports);
const {ensureEnrollmentIdentity}=mod.exports;
const r={login:"fixture",name:"Fixture",actor:crypto.randomUUID(),intent:crypto.randomUUID(),provider_subject:crypto.randomUUID(),requested_role:"servidor",requested_sec:"saude",requested_unit:null,completed_at:null};
const identity={id:r.provider_subject,email:"fixture@usuarios.matrixia.invalid",email_confirmed_at:"2026-12-30T00:00:00Z",role:"authenticated",is_anonymous:false,app_metadata:{matrixia_enrollment:r.intent}};
const missing={data:{user:null},error:{status:404,code:"user_not_found"}};
let user=null,failLookup=false,lostResponse=false,creates=0,reads=0;
const provider={getUserById:async(id)=>{assert.equal(id,r.provider_subject);reads++;return failLookup?{data:{user:null},error:{status:503}}:user?{data:{user},error:null}:missing},createUser:async(body)=>{assert.equal(body.id,r.provider_subject);assert.equal(body.app_metadata.matrixia_enrollment,r.intent);creates++;user=identity;if(lostResponse)throw Error("response lost");return {data:{user},error:null}}};
assert.deepEqual(await ensureEnrollmentIdentity(provider,r,undefined,true),{needsPassword:true});assert.equal(creates,0);
failLookup=true;await assert.rejects(ensureEnrollmentIdentity(provider,r,"FixtureOnly123456",false),/Não foi possível verificar/);assert.equal(creates,0);failLookup=false;
lostResponse=true;await assert.rejects(ensureEnrollmentIdentity(provider,r,"FixtureOnly123456",false),/response lost/);assert.equal(creates,1);
let out=await ensureEnrollmentIdentity(provider,r,undefined,true);assert.equal(out.user.id,r.provider_subject);assert.equal(out.providerCreated,false);assert.equal(creates,1);
user={...identity,app_metadata:{}};await assert.rejects(ensureEnrollmentIdentity(provider,r,"FixtureOnly123456",true),/não confirmou a identidade/);assert.equal(creates,1);
user=null;lostResponse=false;out=await ensureEnrollmentIdentity(provider,r,"FixtureOnly123456",true);assert(out.providerCreated);assert.equal(creates,2);
console.log("PASS D3 provedor simulado: ausência confirmada exige senha; erro incerto não cria; perda de resposta recupera por UUID e marca; identidade discordante rejeitada; leitura posterior obrigatória.");
