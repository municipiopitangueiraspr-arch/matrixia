// Disposable fixture; no remote access, accounts or credentials.
import assert from "node:assert/strict";
import fs from "node:fs";
import {pathToFileURL} from "node:url";
import {build} from "esbuild";
const {PGlite}=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const js=(await build({entryPoints:["backend/functions/pu-governanca/service.ts"],bundle:true,format:"cjs",platform:"node",write:false})).outputFiles[0].text;
const m={exports:{}};new Function("module","exports",js)(m,m.exports);
const {execute}=m.exports;
const db=new PGlite(),q=async(sql,parameters=[]) => (await db.query(sql,parameters)).rows;
const actor="00000000-0000-4000-8000-000000000001";
try{
 await db.exec(`create schema pu_entry;
 create table pu_entry.account(subject uuid primary key,name text,active boolean,provisional boolean,login text);
 create table pu_entry.placement(id uuid primary key,subject uuid,role text,sec text,unit_id uuid);
 create table pu_entry.event(actor uuid,action text,info jsonb);
 create table pu_entry.enrollment(login text,name text,created_at timestamptz);
 create table public.municipal_secretariats(code text primary key check(code~'^[a-z][a-z0-9_]*$'),display_name text unique not null);
 create table public.municipal_departments(secretariat_code text references municipal_secretariats(code),code text check(code~'^[a-z][a-z0-9_]*$'),display_name text not null,primary key(secretariat_code,code),unique(secretariat_code,display_name));
 create table public.municipal_service_units(id uuid primary key default gen_random_uuid(),secretariat_code text references municipal_secretariats(code),department_code text,code text check(code~'^[a-z][a-z0-9_]*$'),display_name text not null,unique(secretariat_code,code),foreign key(secretariat_code,department_code) references municipal_departments(secretariat_code,code));
 alter table municipal_secretariats enable row level security;
 alter table municipal_departments enable row level security;
 alter table municipal_service_units enable row level security;
 insert into municipal_secretariats values('saude','Saúde existente');
 insert into municipal_departments values('saude','old_dept','Departamento existente');
 insert into municipal_service_units(secretariat_code,department_code,code,display_name) values('saude','old_dept','old_ubs','Unidade existente');
 insert into pu_entry.account values('${actor}','Admin de teste',true,false,'fixture');
 insert into pu_entry.placement values('00000000-0000-4000-8000-000000000002','${actor}','admin',null,null);
 `);
 const migration=fs.readFileSync(new URL("../migrations/20261230202946_g01_estrutura_siglas.sql",import.meta.url),"utf8");
 await db.exec(migration);
 assert.equal((await q("select code,acronym from municipal_secretariats where code='saude'"))[0].acronym,null);
 assert.equal((await q("select department_code from municipal_service_units where code='old_ubs'"))[0].department_code,"old_dept");
 await execute(q,actor,"section",{name:"Administração de teste",acronym:"adm"});
 const s=(await q("select code,acronym from municipal_secretariats where acronym='ADM'"))[0];assert.match(s.code,/^sec_[a-f0-9]{32}$/);
 await execute(q,actor,"department",{name:"Tecnologia de teste",acronym:"ti",sec:s.code});
 const d=(await q("select code,acronym from municipal_departments where secretariat_code=$1 and acronym='TI'",[s.code]))[0];assert.match(d.code,/^dep_[a-f0-9]{32}$/);
 await execute(q,actor,"unit",{name:"Unidade de teste",acronym:"ubs",sec:s.code,dept:d.code});
 const u=(await q("select code,acronym,department_code from municipal_service_units where acronym='UBS'"))[0];assert.match(u.code,/^uni_[a-f0-9]{32}$/);assert.equal(u.department_code,d.code);
 // Same department acronym may exist in a different secretary; same parent must reject duplicate.
 await execute(q,actor,"department",{name:"TI de Saúde de teste",acronym:"TI",sec:"saude"});
 await assert.rejects(execute(q,actor,"department",{name:"Duplicado de teste",acronym:"TI",sec:s.code}),{code:"23505"});
 const dir=await execute(q,actor,"directory",{});assert(dir.sections.some(row=>row.code===s.code&&row.acronym==="ADM"));assert(dir.departments.some(row=>row.code===d.code&&row.acronym==="TI"));assert(dir.units.some(row=>row.code===u.code&&row.acronym==="UBS"));
 const audit=await q("select action,info from pu_entry.event order by action");assert(audit.some(row=>row.info.code===d.code&&row.info.acronym==="TI"));
 const guards=await q("select relrowsecurity from pg_class where relname in ('municipal_secretariats','municipal_departments','municipal_service_units')");assert(guards.every(r=>r.relrowsecurity));
 console.log("PASS criação de secretaria, departamento e unidade com código gerado pelo banco, siglas, duplicidade por escopo, auditoria e vínculos existentes.");
}finally{await db.close()}
