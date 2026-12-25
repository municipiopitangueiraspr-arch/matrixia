import {describe,it,expect} from "vitest";
import {acsEntryPolicy} from "./acsEntryPolicy";
describe("ACS entry policy",()=>{
 it("routes exclusively field ACS to their work desk even when no tasks were given",()=>{
  expect(acsEntryPolicy({status:"ready",assignments:[{role_id:"ACS",module_ids:["census"]}],is_administrator:false})).toEqual({fieldOnly:true,acsModule:true,contextValid:true});
 });
 it("does not use a module from another assignment or administrator bypass",()=>{
  expect(acsEntryPolicy({status:"ready",assignments:[{role_id:"ACS",module_ids:[]},{role_id:"OPERATOR",module_ids:["census"]}]}).acsModule).toBe(false);
  expect(acsEntryPolicy({status:"ready",is_administrator:true,module_ids:["census"],assignments:[{role_id:"SYSTEM_ADMIN",module_ids:["census"]}]}).acsModule).toBe(false);
 });
 it("field-only account missing module stays in configuration landing, not broad dashboard",()=>{
  expect(acsEntryPolicy({status:"ready",assignments:[{role_id:"ACS",module_ids:[]}]})).toEqual({fieldOnly:true,acsModule:false,contextValid:true});
 });
 it("a known field user whose last role ended remains in a no-access landing",()=>{
  expect(acsEntryPolicy({status:"pending-assignment",assignments:[]},true)).toEqual({fieldOnly:true,acsModule:false,contextValid:true});
  expect(acsEntryPolicy({status:"ready",assignments:[{role_id:"OPERATOR",module_ids:["compras"]}]},true).fieldOnly).toBe(false);
 });
 it("malformed or inactive context cannot authorize ACS entry",()=>{
  expect(acsEntryPolicy(null).contextValid).toBe(false);
  expect(acsEntryPolicy({status:"inactive",assignments:[{role_id:"ACS",module_ids:["census"]}]}).acsModule).toBe(false);
 });
});
