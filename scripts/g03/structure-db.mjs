import {setup,uid} from "../g01/db.mjs";
import {applyStructureFixture,structureRpc} from "./structure-fixture.mjs";
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
const logs=[];const {db,sessions}=await setup();
let n=0;
const execute=async(actor,fn,args={})=>{
 await db.exec("RESET ROLE;");await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claim.session_id',$2,false)",[uid(actor),sessions.get(actor)||""]);
 await db.exec("SET ROLE authenticated");
 try{
  const [,params]=structureRpc[fn];
  const values=params.map(([k,t])=>t==="jsonb"?JSON.stringify(args[k]):args[k]);
  const sql="SELECT public."+fn+"("+params.map(([,t],i)=>"$"+(i+1)+"::"+t).join(",")+") AS value";
  return {data:(await db.query(sql,values)).rows[0].value,error:null};
 }catch(e){return {data:null,error:e.code||"unknown",message:e.message};}
 finally{await db.exec("RESET ROLE;");}
};
const ctx=()=>execute(1,"municipal_governance_mia_structure_context");
const save=(kind,draft,v,reason="Mudança de laboratório")=>execute(1,kind==="unit"?"municipal_governance_mia_save_org_unit":"municipal_governance_mia_save_module",{p_draft:draft,p_expected_version:v,p_reason:reason});
const success=async(id,fn)=>{try{await fn();n++;logs.push({id,status:"PASSOU"});console.log("PASS",id);}catch(e){logs.push({id,status:"FALHOU",error:String(e)});console.log("FAIL",id,String(e));}};
const noError=r=>assert.equal(r.error,null,JSON.stringify(r));
const getUnit=(s,id)=>s.units.find(u=>u.id===id);
const change=(s,id,patch)=>({...getUnit(s,id),...patch,is_new:false});
const error=(r,code)=>assert.equal(r.error,code,JSON.stringify(r));
const create={id:"unidade-sintetica",name:"Unidade sintética",code:"SIN",parent_id:"outra",unit_type:"DEPARTAMENTO",is_active:true,description:"Teste local",sort_order:0,is_new:true};
try{
 if((await db.query("SELECT to_regprocedure('public.municipal_governance_mia_structure_context()') AS p")).rows[0].p===null)await applyStructureFixture(db);
 await success("L06-01 consulta/impacto sem dados pessoais",async()=>{const r=await ctx();noError(r);assert.equal(getUnit(r.data,"ubs-centro").team_count,1);assert.equal(getUnit(r.data,"ssvs").assignment_count,2);assert.equal(getUnit(r.data,"root").child_count,2);assert.ok(!JSON.stringify(r.data).includes("@example.invalid"))});
 await success("L06-02 criar unidade vinculada sem concessão",async()=>{const s=(await ctx()).data;const r=await save("unit",create,s.version);noError(r);assert.equal(getUnit(r.data,create.id).parent_id,"outra");assert.equal(getUnit(r.data,create.id).assignment_count,0);assert.equal(getUnit(r.data,create.id).effective_count,0)});
 await success("L06-03 código duplicado",async()=>{const s=(await ctx()).data;error(await save("unit",{...create,id:"duplicada",name:"Outro nome"},s.version),"23505")});
 await success("L06-04 ciclo",async()=>{const s=(await ctx()).data;error(await save("unit",change(s,"outra",{parent_id:create.id}),s.version),"23514")});
 await success("L06-05 operador proibido",async()=>{let r=await execute(7,"municipal_governance_mia_structure_context");error(r,"42501");const s=(await ctx()).data;r=await execute(7,"municipal_governance_mia_save_org_unit",{p_draft:change(s,create.id,{name:"proibido"}),p_expected_version:s.version,p_reason:"teste"});error(r,"42501")});
 await success("L06-06 inativação de unidade com filha ativa",async()=>{const s=(await ctx()).data;error(await save("unit",change(s,"outra",{is_active:false}),s.version),"23514")});
 await success("L06-07 equipe/estabelecimento ativos",async()=>{const s=(await ctx()).data;error(await save("unit",change(s,"ubs-centro",{is_active:false}),s.version),"23514")});
 await success("L06-08 inativar folha e reativar sem vínculo",async()=>{let s=(await ctx()).data;let r=await save("unit",change(s,create.id,{is_active:false}),s.version);noError(r);assert.equal(getUnit(r.data,create.id).is_active,false);s=r.data;r=await save("unit",change(s,create.id,{is_active:true}),s.version);noError(r);assert.equal(getUnit(r.data,create.id).is_active,true)});
 await success("L06-09 repetição/revisão desatualizada",async()=>{const s=(await ctx()).data;const r=await save("unit",change(s,create.id,{name:"Nome revisado"}),s.version);noError(r);error(await save("unit",change(s,create.id,{name:"Nome anterior"}),s.version),"40001");assert.equal(getUnit((await ctx()).data,create.id).name,"Nome revisado")});
 await success("L06-10 recuperação admin e hierarquia delegada",async()=>{const s=(await ctx()).data;error(await save("unit",change(s,"root",{is_active:false}),s.version),"42501");error(await save("unit",change(s,"ssvs",{parent_id:"outra"}),s.version),"23514")});
 await success("L06-11 inválido unidade pai inexistente",async()=>{const s=(await ctx()).data;const r=await save("unit",{...create,id:"orfa",code:"ORFA",name:"Órfã",parent_id:"não existe"},s.version);assert.ok(r.error);assert.ok(!getUnit((await ctx()).data,"orfa"))});
 await success("L06-12 cancelamento/sem chamada",async()=>{const s=(await ctx()).data;assert.ok(!getUnit(s,"cancelada"));const before=(await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n;await ctx();const after=(await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n;assert.equal(before,after)});
 await success("L07-01 consulta implantação e impacto",async()=>{const s=(await ctx()).data;assert.equal(s.modules.find(m=>m.id==="futuro").technical_ready,false);assert.ok(s.modules.find(m=>m.id==="compras").assignment_count>=1)});
 await success("L07-02 indisponibilização conserva concessões",async()=>{const s=(await ctx()).data;const before=(await db.query("SELECT count(*)::int n FROM municipal_assignment_modules WHERE module_id='compras'")).rows[0].n;const r=await save("module",{id:"compras",is_ready:false},s.version);noError(r);assert.equal(r.data.modules.find(m=>m.id==="compras").effective_count,0);assert.equal((await db.query("SELECT count(*)::int n FROM municipal_assignment_modules WHERE module_id='compras'")).rows[0].n,before)});
 await success("L07-03 restaura implantação conhecida",async()=>{const s=(await ctx()).data;const r=await save("module",{id:"compras",is_ready:true},s.version);noError(r);assert.equal(r.data.modules.find(m=>m.id==="compras").is_ready,true);assert.ok(r.data.modules.find(m=>m.id==="compras").effective_count>=1)});
 await success("L07-04 módulo futuro não se torna operacional",async()=>{const s=(await ctx()).data;error(await save("module",{id:"futuro",is_ready:true},s.version),"23514")});
 await success("L07-05 protege recuperação",async()=>{const s=(await ctx()).data;error(await save("module",{id:"governance",is_ready:false},s.version),"42501")});
 await success("L07-06 secretário proibido",async()=>{const s=(await ctx()).data;error(await execute(6,"municipal_governance_mia_save_module",{p_draft:{id:"compras",is_ready:false},p_expected_version:s.version,p_reason:"teste"}),"42501")});
 await success("L07-07 repetição/versão concorrente",async()=>{const s=(await ctx()).data;noError(await save("module",{id:"compras",is_ready:false},s.version));error(await save("module",{id:"compras",is_ready:true},s.version),"40001");const fresh=(await ctx()).data;const before=(await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n;noError(await save("module",{id:"compras",is_ready:false},fresh.version));assert.equal((await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n,before)});
 await success("L07-08 motivo inválido falha sem efeito",async()=>{const s=(await ctx()).data;error(await save("module",{id:"compras",is_ready:true},s.version,""),"22023");assert.equal((await ctx()).data.modules.find(m=>m.id==="compras").is_ready,false)});
 await success("L07-09 fora do município",async()=>{await db.query("INSERT INTO municipal_user_assignments(id,user_id,org_unit_id,role_id,active,valid_from) VALUES('10000000-0000-4000-8000-000000000008',8,'outra','OPERATOR',true,current_date)");await db.exec("INSERT INTO municipal_assignment_modules VALUES('10000000-0000-4000-8000-000000000008','compras')");const s=(await ctx()).data;error(await save("module",{id:"compras",is_ready:true},s.version),"42501");error(await save("unit",change(s,"outra",{name:"Não permitido"}),s.version),"42501")});
 await success("L07-10 cancelamento/consulta sem gravação",async()=>{const before=(await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n;await ctx();assert.equal((await db.query("SELECT count(*)::int n FROM municipal_access_audit")).rows[0].n,before)});
 await success("L07-11 acesso anônimo negado",async()=>{const grants=await db.query("SELECT has_function_privilege('anon','public.municipal_governance_mia_save_org_unit(jsonb,text,text)','EXECUTE') AS unit,has_function_privilege('anon','public.municipal_governance_mia_save_module(jsonb,text,text)','EXECUTE') AS module");assert.deepEqual(grants.rows[0],{unit:false,module:false})});
 await success("L07-12 trilha com motivo e diferença",async()=>{const {rows}=await db.query("SELECT details FROM municipal_access_audit WHERE details->>'source'='MIA_G03'");assert.ok(rows.some(x=>x.details.justification==="Mudança de laboratório"&&x.details.before&&x.details.after));assert.ok(rows.every(x=>x.details.municipality_id&&x.details.id))});
}finally{await db.close();if(process.env.G03_STRUCTURE_DB_RESULT)await writeFile(process.env.G03_STRUCTURE_DB_RESULT,JSON.stringify(logs,null,2));console.log("PASS_TOTAL",n,"/",logs.length);if(n!==logs.length)process.exitCode=1;}
