import {test} from "node:test";
import assert from "node:assert/strict";
import {miaAcsMissed} from "../backend/functions/pu-governanca/mia-acs.ts";
import {confirmMiaSearch} from "../web/mia-search-target.ts";
const target={assignment:"a",posting:"p",case:"c",revision:"2",today:"2027-01-01"};
const search={id:"c",revision:"2",source_kind:"missed_appointment",status:"attempted",full_name:"Pessoa sintética"};
function read(scope:boolean=true,row:any=search,today=target.today){return async(op:string,b?:Record<string,unknown>)=>{
 if(op==="acs_care_context")return {scopes:scope?[{assignment:"a",posting:"p"}]:[]};
 assert.equal(b?.assignment,"a");assert.equal(b?.posting,"p");
 if(op==="acs_care_list")return {today,searches:[search],more_searches:false};
 assert.equal(op,"acs_care_search_detail");assert.equal(b?.case,"c");return {search:row};
}}
test("locator carries canonical revision and civic day, never personal document",async()=>{
 const result=await miaAcsMissed(read());assert.deepEqual(result.groups[0].items[0].target,target);
 assert.deepEqual(await confirmMiaSearch(target,read()),{search,today:target.today});
});
test("no editor for changed competence, day, revision, or closed case",async()=>{
 await assert.rejects(confirmMiaSearch(target,read(false)));
 await assert.rejects(confirmMiaSearch(target,read(true,{...search,revision:"3"})));
 await assert.rejects(confirmMiaSearch(target,read(true,{...search,status:"resolved"})));
 await assert.rejects(confirmMiaSearch(target,read(true,search,"2027-01-02")));
});
