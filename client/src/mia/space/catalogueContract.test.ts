import {it,expect,vi} from "vitest";
import {writeFileSync} from "node:fs";
vi.mock("@/lib/supabase",()=>({supabase:{}}));
import {miaCatalogue,consolidateCatalogue,availableIntents} from "./catalogue";
import {adminIntents} from "./domains/admin";
import {operationsIntents} from "./domains/operations";
import {acsIntents} from "./domains/acs";
it("all registrations are unique navigations with a capability and a real closed target",()=>{
 const registered=[...adminIntents,...operationsIntents,...acsIntents];
 expect(miaCatalogue.length).toBe(registered.length);
 const ids=new Set<string>(),kinds=new Set(["governance","territory","health-territory","health","acs","procurement","receiving","library","health-obligations","health-questionnaires"]);
 for(const intent of miaCatalogue){
  expect(ids.has(intent.id)).toBe(false);ids.add(intent.id);
  expect(intent.requiredCapabilities.length).toBeGreaterThan(0);
  expect(kinds.has(intent.destination.kind)).toBe(true);
  expect(intent.examples.length).toBeGreaterThan(0);
 }
 expect(availableIntents({online:true,capabilities:new Set()})).toEqual([]);
 // Adding another domain entry does not require changing the UI contract.
 const example={...miaCatalogue[0],id:"future.test.only",requiredCapabilities:["future.test"]};
 expect(consolidateCatalogue(miaCatalogue,[example]).length).toBe(miaCatalogue.length+1);
 if(process.env.MIA_CATALOGUE_EXPORT)writeFileSync(process.env.MIA_CATALOGUE_EXPORT,JSON.stringify(miaCatalogue,null,2)+"\n");
});
