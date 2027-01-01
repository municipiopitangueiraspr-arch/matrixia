import {test} from "node:test";
import assert from "node:assert/strict";
import {miaAcsMissed,miaAcsDemands} from "../backend/functions/pu-governanca/mia-acs.ts";
import {confirmMiaSearch} from "../web/mia-search-target.ts";
import {validateMiaIntent} from "../backend/functions/pu-governanca/mia-intent.ts";
test("all active searches preserve recorded source and current canonical selector",async()=>{
 const record={id:"case",revision:"1",source_kind:"vaccination_followup",status:"scheduled",full_name:"Pessoa fictícia",due_on:"2027-01-04"};
 const read=async(op:string)=>op==="acs_care_context"?{scopes:[{assignment:"a",posting:"p"}]}:op==="acs_care_search_detail"?{search:record}:{today:"2027-01-01",searches:[record,{...record,id:"closed",status:"resolved"}],more_searches:false};
 assert.equal((await miaAcsMissed(read)).groups[0].items.length,0);
 const result=await miaAcsMissed(read,true);assert.equal(result.groups[0].items.length,1);assert.equal(result.groups[0].items[0].kind,"Retorno vacinal");
 const target=result.groups[0].items[0].target!;assert.equal(target.source,"vaccination_followup");assert.equal((await confirmMiaSearch(target,read)).search.id,"case");
});
test("own demands retain factual status, return reason, calendar; closed demands and IDs excluded",async()=>{
 const response=await miaAcsDemands(async(op,b)=>{
  if(op==="acs_care_context")return {scopes:[{assignment:"a",posting:"p",area_name:"Microárea"}]};
  assert.deepEqual(b,{assignment:"a",posting:"p",paged:true,offset:0});
  return {rows:[{id:"one",full_name:"Pessoa fictícia A",service:"Odontologia",requested_on:"2027-01-01",status:"returned",last_reason:"Conferir dados",request_description:"Não retornar este campo",person_id:"privado"},{id:"two",full_name:"Pessoa fictícia B",service:"Consulta",requested_on:"2027-01-01",status:"scheduled",scheduled_label:"03/01/2027 09:00"},{id:"three",full_name:"Encerrada",service:"Consulta",requested_on:"2027-01-01",status:"completed"}],more:false};
 });
 assert.deepEqual(response.groups[0].items.map(x=>x.status),["Devolvida para revisão","Agendada"]);assert.equal(response.groups[0].items[0].reason,"Conferir dados");assert.equal(response.groups[0].items[1].schedule,"03/01/2027 09:00");assert(!JSON.stringify(response).includes("privado")&&!JSON.stringify(response).includes("request_description")&&!JSON.stringify(response).includes("Encerrada"));
});
test("model cannot initiate any action or pending detail for a role without canonical access",()=>{
 for(const kind of ["acs_search","acs_demand_list"] as const){
  assert.equal(validateMiaIntent({kind,roles:["acs_care"],time_scope:"current"},["acs_care"]).kind,kind);
  assert.equal(validateMiaIntent({kind,roles:["acs_care"],time_scope:"current"},["reception"]).kind,"unsupported");
  assert.equal(validateMiaIntent({kind,roles:["acs_care"],time_scope:"historical"},["acs_care"]).kind,"unsupported");
 }
});
