import assert from "node:assert/strict";
import {test} from "node:test";
import {miaDeskSnapshot} from "../backend/functions/pu-governanca/mia-desk.ts";
const prep={unit:true,service:true,map_published:true,lots_shared:true,buildings_shared:true,lots_available:true,assigned_lots:true,consultation_service:true,triage_room:true,consultation_room:true,nursing_service:true,nursing_room:true,vaccination_service:true,vaccination_catalog:true,regulation_service:true,visa_authority:true};
const current={open_demands:4,open_episodes:0,acs_returns_overdue:1,acs_followups_overdue:2,search_open:0,vaccination_overdue:3,ace_returns_overdue:4,regulation_open:5,sanitary_pending:6,sanitary_overdue:7,private:"not exposed"};
const period={demands_created:8,demands_completed:3,absence_events:2,arrivals:9,triaged:5,encounters_medical:1,encounters_nursing:2,epidemiology_notifications:12};
const report={scope:"municipal",today:"2027-01-16",from:"2027-01-01",to:"2027-01-16",preparation:prep,current,period};
test("management receives only canonical aggregate facts, no individual data or suppressed indicators",async()=>{
 const result=await miaDeskSnapshot(async(op)=>op==="health_integrated_report"?report:{scopes:[]},false,true);
 assert.equal(result.sections.length,7);assert.deepEqual(result.sections[0].facts,{open_demands:4,open_episodes:0});
 assert.deepEqual(result.sections[6].facts,{demands_created:8,demands_completed:3,absence_events:2,arrivals:9,triaged:5,encounters_medical:1,encounters_nursing:2});
 assert(!JSON.stringify(result).includes("private")&&!JSON.stringify(result).includes("epidemiology_notifications"));
});
test("no manager permission means no management call, missing setup differs from a recorded zero",async()=>{
 const calls:string[]=[];
 const read=async(op:string)=>{calls.push(op);return op==="health_integrated_report"?{...report,current:{...current,vaccination_overdue:0},preparation:{...prep,vaccination_catalog:false}}:{scopes:[]}};
 const ordinary=await miaDeskSnapshot(read,false,false);assert(!ordinary.sections.length&&!calls.includes("health_integrated_report"));
 const manager=await miaDeskSnapshot(read,false,true);assert.equal(manager.sections[2].state,"not_configured");assert.deepEqual(manager.sections[2].facts,{});
});
test("canonical report failure never yields zeros",async()=>{
 const r=await miaDeskSnapshot(async(op)=>{if(op==="health_integrated_report")throw Error("Indisponível");return {scopes:[]}},false,true);
 assert.equal(r.sections[0].state,"unavailable");assert.deepEqual(r.sections[0].facts,{});
});

import {validateMiaIntent} from "../backend/functions/pu-governanca/mia-intent.ts";
test("an overview that names a narrower scope does not show unrelated authorized sections",()=>{
 assert.deepEqual(validateMiaIntent({kind:"overview",roles:["health_management"],time_scope:"current"},["health_management","governance"]),{kind:"select",roles:["health_management"],time_scope:"current"});
 assert.equal(validateMiaIntent({kind:"overview",roles:[],time_scope:"current"},["health_management","governance"]).kind,"overview");
});

test("recognition is separate from authorization: requested absent role never becomes another role",()=>{
 assert.deepEqual(validateMiaIntent({kind:"select",roles:["health_management"],time_scope:"current"},["acs_care"]),{kind:"unsupported",roles:[],time_scope:"current"});
 assert.deepEqual(validateMiaIntent({kind:"overview",roles:["health_management","acs_care"],time_scope:"current"},["acs_care"]),{kind:"unsupported",roles:[],time_scope:"current"});
});

test("same S15 readiness preserves a nonzero registered fact when the present configuration changed",async()=>{
 const result=await miaDeskSnapshot(async(op)=>op==="health_integrated_report"?{...report,preparation:{...prep,vaccination_catalog:false}}:{scopes:[]},false,true);
 assert.equal(result.sections[2].state,"ready");assert.deepEqual(result.sections[2].facts,{vaccination_overdue:3});assert.deepEqual(result.sections[2].unprepared,["vaccination_overdue"]);
});
