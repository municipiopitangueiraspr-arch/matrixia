// Disposable synthetic SQL fixture with actual historical RPC and candidate definition.
import assert from "node:assert/strict";
import fs from "node:fs";
import {pathToFileURL} from "node:url";
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db=new PGlite();
const admin="00000000-0000-4000-8000-000000000001",person="00000000-0000-4000-8000-000000000002",placement="00000000-0000-4000-8000-000000000003";
const q=async(sql,params=[]) => (await db.query(sql,params)).rows;
async function rpc(actor,target,edit){return db.transaction(async t=>{
 await t.query("select set_config('fixture.subject',$1,true)",[actor]);
 await t.exec("set local role authenticated");
 return (await t.query("select public.mia_profile_g01($1,$2::jsonb) result",[target,edit===null?null:JSON.stringify(edit)])).rows[0].result;
})}
try{
 await db.exec(`create schema auth; create schema pu_entry; create role anon; create role authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('fixture.subject',true)::uuid $$;
 create table pu_entry.account(subject uuid primary key,name text,active boolean,provisional boolean);
 create table pu_entry.placement(id uuid primary key,subject uuid references pu_entry.account,role text,sec text,unit_id uuid);
 create table pu_entry.event(actor uuid,action text,info jsonb);
 create table municipal_secretariats(code text primary key,display_name text);
 create table municipal_departments(secretariat_code text,code text,display_name text);
 create table municipal_service_units(id uuid primary key,department_code text,display_name text);
 insert into pu_entry.account values('${admin}','Administrador',true,false),('${person}','Pessoa',true,false);
 insert into pu_entry.placement values('00000000-0000-4000-8000-000000000004','${admin}','admin',null,null),('${placement}','${person}','servidor','saude',null);
 insert into municipal_secretariats values('saude','Saúde');
 insert into municipal_departments values('saude','dep1','Equipe 1'),('saude','dep2','Equipe 2');
 `);
 await db.exec(fs.readFileSync(new URL("../migrations/20261230195825_g01_mia_profile_and_contexts.sql",import.meta.url),"utf8"));
 const privilege=()=>q("select p.prosecdef,p.proconfig,has_function_privilege('anon',p.oid,'EXECUTE') anon,has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated from pg_proc p where p.oid='public.mia_profile_g01(uuid,jsonb)'::regprocedure");
 const baseline=await privilege();
 await q("insert into pu_entry.mia_scope values($1,'dep1',array['atribuicao_existente'])",[placement]);
 await db.exec(fs.readFileSync(new URL("../pending/03_g01_preserve_scope.sql",import.meta.url),"utf8"));
 assert.deepEqual(await privilege(),baseline);assert.equal(baseline[0].anon,false);assert.equal(baseline[0].authenticated,true);
 await rpc(admin,person,{placement,dept:"dep1",journeys:[]});
 assert.deepEqual((await q("select journeys from pu_entry.mia_scope where placement=$1 and dept='dep1'",[placement]))[0].journeys,["atribuicao_existente"]);
 await assert.rejects(rpc(admin,person,{placement,dept:"dep1",remove:"yes"}),/atribuições anteriores/);
 await assert.rejects(rpc(admin,person,{placement,dept:"dep2",journeys:["sem_contrato"]}),/contrato próprio/);
 assert.equal((await q("select count(*)::int n from pu_entry.mia_scope where placement=$1",[placement]))[0].n,1);
 await rpc(admin,person,{placement,dept:"dep2",journeys:[]});assert.equal((await q("select count(*)::int n from pu_entry.mia_scope where placement=$1",[placement]))[0].n,2);
 await rpc(admin,person,{placement,dept:"dep2",remove:"yes"});assert.equal((await q("select count(*)::int n from pu_entry.mia_scope where placement=$1",[placement]))[0].n,1);
 await assert.rejects(rpc(person,admin,{job:"indevido"}),{code:"42501"});
 const own=await rpc(person,null,{preferred:"Preferência",phone:null,photo:null});assert.equal(own.preferred,"Preferência");
 const other=await rpc(admin,person,null);assert.equal(other.preferred,null);
 await q("update pu_entry.account set active=false where subject=$1",[person]);await assert.rejects(rpc(person,null,null),{code:"42501"});
 console.log("PASS E4 RPC real em PGlite: privilégios e search_path preservados, jornada anterior não sobrescrita nem removida, lotações vazias permitidas, autorização administrativa e perfil próprio preservados.");
}finally{await db.close()}
