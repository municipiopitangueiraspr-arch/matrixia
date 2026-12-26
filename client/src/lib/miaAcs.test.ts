import {describe,it,expect,vi,beforeEach} from "vitest";
const m=vi.hoisted(()=>({calls:[] as string[],uid:"u",ctx:{assignment_id:"a",microarea_id:"m",municipality_id:"t",municipio_id:"c"},tasks:["acs.cadastro.familia_pessoa","acs.visita.agendar","fake"] as unknown,error:false}));
vi.mock("@/lib/supabase",()=>({supabase:{auth:{getUser:async()=>({data:{user:{id:m.uid}},error:null})},rpc:async(n:string)=>{m.calls.push(n);return ({data:n==="health_acs_field_context"?m.ctx:m.tasks,error:m.error?{}:null})}}}));
import {acsIntents,loadAcsCapabilities,resolveAcsMiaRoute,acsAddressSearch} from "../mia/space/domains/acs";
const input={context:{assignments:[{role_id:"ACS"}],acs:{active:true}},userId:"u",online:true};
beforeEach(()=>{m.calls.length=0;m.uid="u";m.ctx={assignment_id:"a",microarea_id:"m",municipality_id:"t",municipio_id:"c"};m.tasks=["acs.cadastro.familia_pessoa","acs.visita.agendar","fake"];m.error=false});
describe("intents ACS MIA",()=>{
 it("skips field RPCs for administrators without an ACS assignment and for inactive profiles",async()=>{
 for(const context of [{},{assignments:[{role_id:"ADMIN"}],acs:null},{assignments:[{role_id:"ACS"}],acs:{active:false}}]){
   expect(await loadAcsCapabilities({...input,context})).toEqual([]);
 }
 expect(m.calls).toEqual([]);
 });
 it("returns only real granted tasks with verified field scope",async()=>expect(await loadAcsCapabilities(input)).toEqual(["acs.cadastro.familia_pessoa","acs.visita.agendar","acs.offline.prepare"]));
 it("denies missing assignment, different identity, RPC failure, offline and empty task set",async()=>{
 expect(await loadAcsCapabilities({...input,online:false})).toEqual([]);m.uid="other";expect(await loadAcsCapabilities(input)).toEqual([]);m.uid="u";m.ctx.assignment_id="";expect(await loadAcsCapabilities(input)).toEqual([]);m.ctx.assignment_id="a";m.error=true;expect(await loadAcsCapabilities(input)).toEqual([]);m.error=false;m.tasks=[];expect(await loadAcsCapabilities(input)).toEqual([]);
 });
 it("routes exact granted journey without widening, denies fabricated destinations and revoked intent",()=>{
 expect(resolveAcsMiaRoute({kind:"acs",journey:"acs.cadastro.familia_pessoa"},["acs.cadastro.familia_pessoa"])).toEqual({kind:"acs",journey:"acs.cadastro.familia_pessoa"});
 expect(resolveAcsMiaRoute({kind:"acs",journey:"acs.cadastro.obito"},["acs.cadastro.familia_pessoa"])).toBeNull();
 expect(resolveAcsMiaRoute({kind:"acs",screen:"reports"},["acs.relatorio.consultar"],"acs.relatorio.exportar")).toBeNull();
 expect(resolveAcsMiaRoute({kind:"acs",screen:"sync"},[])).toBeNull();
 expect(resolveAcsMiaRoute({kind:"acs",screen:"audit"},["acs.cadastro.familia_pessoa"])).toBeNull();
 });
 it("catalogue entries are unique, navigate only and never claim offline MIA authorization",()=>{
 expect(new Set(acsIntents.map(x=>x.id)).size).toBe(acsIntents.length);expect(acsIntents.every(x=>x.destination.kind==="acs"&&x.confirmation==="navigation"&&!x.offline)).toBe(true);
 expect(acsAddressSearch({logradouro:" Rua das Palmeiras ",numero:"125"})).toBe("Rua das Palmeiras 125");
 });
});
