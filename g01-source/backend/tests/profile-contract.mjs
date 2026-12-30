// Disposable database only: no network, credentials or real people.
// Uses repository-local PGlite dependency passed by the caller.
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db=new PGlite();
const admin="00000000-0000-4000-8000-000000000001",user="00000000-0000-4000-8000-000000000002",placement="00000000-0000-4000-8000-000000000003";
try {
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema pu_entry;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.fixture_actor',true),'')::uuid$$;
 create table pu_entry.account(subject uuid primary key,name text,active boolean,provisional boolean);
 create table pu_entry.placement(id uuid primary key,subject uuid references pu_entry.account,role text,sec text,unit_id uuid);
 create table pu_entry.event(actor uuid,action text,info jsonb);
 create table public.municipal_secretariats(code text primary key,display_name text);
 create table public.municipal_departments(secretariat_code text,code text,display_name text,primary key(secretariat_code,code));
 create table public.municipal_service_units(id uuid primary key,display_name text,department_code text);
 insert into pu_entry.account values ('${admin}','Admin exemplo',true,false),('${user}','Servidor exemplo',true,false);
 insert into public.municipal_secretariats values ('saude','Saúde');
 insert into public.municipal_departments values ('saude','ubs','Atenção básica'),('saude','odonto','Odontologia');
 insert into pu_entry.placement values ('00000000-0000-4000-8000-000000000004','${admin}','admin',null,null),('${placement}','${user}','operacional','saude',null);
 `);
 await db.exec(fs.readFileSync(new URL("../migrations/20261230195825_g01_mia_profile_and_contexts.sql",import.meta.url),"utf8"));
 await db.exec("set role authenticated");
 const call=async(target,edit)=>(await db.query("select public.mia_profile_g01($1::uuid,$2::jsonb) as p",[target,edit?JSON.stringify(edit):null])).rows[0].p;
 await db.query("select set_config('app.fixture_actor',$1,false)",[admin]);
 const j=await call(user,{job:"Servidor de teste"});assert.equal(j.job,"Servidor de teste");assert.equal(j.phone,null);
 let p=await call(user,{placement,dept:"ubs",journeys:[]});assert.equal(p.contexts[0].department,"Atenção básica");
 p=await call(user,{placement,dept:"odonto",journeys:[]});assert.equal(p.contexts.length,2);
 await db.query("select set_config('app.fixture_actor',$1,false)",[user]);
 p=await call(null,null);assert.equal(p.name,"Servidor exemplo");assert.equal(p.contexts.length,2);assert.equal(p.job,"Servidor de teste");
 p=await call(null,{preferred:"Nome de teste",phone:"41999990000",photo:null});assert.equal(p.preferred,"Nome de teste");assert.equal(p.phone,"41999990000");assert.equal(p.job,"Servidor de teste");
 p=await call(null,{preferred:"Nome de teste",phone:"41999990000",photo:"data:image/jpeg;base64,/9j/2Q=="});assert.equal(p.photo,"data:image/jpeg;base64,/9j/2Q==");
 p=await call(null,{preferred:"Nome de teste",phone:"41999990000",photo:null});assert.equal(p.photo,null);
 const acl=(await db.query("select has_function_privilege('anon','public.mia_profile_g01(uuid,jsonb)','EXECUTE') as anon,has_function_privilege('authenticated','public.mia_profile_g01(uuid,jsonb)','EXECUTE') as authenticated")).rows[0];assert.equal(acl.anon,false);assert.equal(acl.authenticated,true);
 console.log("PASS contrato de perfil, cargo, duas lotações, telefone, foto e remoção; ACL verificada no laboratório.");
} finally {await db.close()}
