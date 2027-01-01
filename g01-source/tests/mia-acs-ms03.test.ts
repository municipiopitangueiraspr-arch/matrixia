import {test} from "node:test";
import assert from "node:assert/strict";
import {miaAcsMissed} from "../backend/functions/pu-governanca/mia-acs.ts";
test("specific missed consultations are pending canonical ACS active searches, not all absences",async()=>{
 const calls=[];
 const result=await miaAcsMissed(async(op,fields)=>{
  calls.push(op);
  if(op==="acs_care_context")return {scopes:[{assignment:"a",posting:"p",area_name:"A",unit_name:"UBS"}]};
  assert.deepEqual(fields,{assignment:"a",posting:"p",offset:0});
  return {searches:[{id:"a1",source_kind:"missed_appointment",full_name:"Pessoa fictícia A",due_on:"2027-01-05",status:"attempted",person_id:"not returned"},{id:"a2",source_kind:"vaccination_followup",full_name:"Outra"},{id:"a3",source_kind:"missed_appointment",full_name:"Encerrada",status:"resolved"},{id:"a1",source_kind:"missed_appointment",full_name:"Duplicada"}],more_searches:false};
 });
 assert.deepEqual(result,{available:true,groups:[{context:"A · UBS",items:[{name:"Pessoa fictícia A",due:"2027-01-05",status:"Tentativa registrada"}],partial:false}]});
 assert(!JSON.stringify(result).includes("person_id"));
 assert.deepEqual(calls,["acs_care_context","acs_care_list"]);
});
test("empty competence does not become an empty list of patients; unavailable is explicit",async()=>{
 const r=await miaAcsMissed(async()=>({scopes:[]}));
 assert.deepEqual(r,{groups:[],available:false});
});
test("paging keeps incomplete state explicit",async()=>{
 let pages=0;
 const result=await miaAcsMissed(async(op,f)=>{
  if(op==="acs_care_context")return {scopes:[{assignment:"a",posting:"p"}]};
  assert.equal(f?.offset,pages++*120);return {searches:[],more_searches:true};
 });
 assert.equal(pages,5);assert.equal(result.groups[0].partial,true);
});
import {validateMiaIntent} from "../backend/functions/pu-governanca/mia-intent.ts";
test("historical question never becomes current missed search even if model mislabeled kind",()=>{
 assert.deepEqual(validateMiaIntent({kind:"acs_missed",roles:["acs_care"],time_scope:"historical"},["acs_care"]),{kind:"unsupported",roles:[],time_scope:"historical"});
 assert.equal(validateMiaIntent({kind:"acs_missed",roles:["acs_care"],time_scope:"current"},["acs_care"]).kind,"acs_missed");
 assert.deepEqual(validateMiaIntent({kind:"acs_missed",roles:["acs_care"],time_scope:"current"},["reception"]),{kind:"unsupported",roles:[],time_scope:"current"});
});
test("homonymous preferred names retain full names and authorized residence reference",async()=>{
 const r=await miaAcsMissed(async(op)=>op==="acs_care_context"?{scopes:[{assignment:"a",posting:"p"}]}:{searches:[{id:"1",source_kind:"missed_appointment",full_name:"Mateus Fictício Um",preferred_name:"Mateus",unit_reference:"Domicílio A"},{id:"2",source_kind:"missed_appointment",full_name:"Mateus Fictício Dois",preferred_name:"Mateus",unit_reference:"Domicílio B"}],more_searches:false});
 assert.deepEqual(r.groups[0].items.map(x=>[x.name,x.preferred,x.reference]),[["Mateus Fictício Um","Mateus","Domicílio A"],["Mateus Fictício Dois","Mateus","Domicílio B"]]);
});
