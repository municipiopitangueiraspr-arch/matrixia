import {beforeEach,describe,expect,it,vi} from "vitest";
import {fetchFieldTerritory,type FieldLot} from "./acsFieldTerritory";
import {reportMap,type ReportFilters} from "./acsReports";
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
const context={municipality_id:"m",municipio_id:"t",microarea_id:"a",assignment_id:"assign",map_version_id:"map"};
const lot=(i:number):FieldLot=>({id:"l"+i,registry_code:null,geometria:null,tipo:"DOMICILIO",elegibilidade:"RESIDENCIAL_POTENCIAL",vinculo_version:1,edificacoes:[],etapa1:"NAO_AVALIADO",etapa2:"NAO_AVALIADO"});
const page=(offset:number,limit:number,total=250,revision="r1")=>({data:{items:Array.from({length:Math.min(limit,Math.max(0,total-offset))},(_,i)=>lot(i+offset)),microarea_id:"a",map_version_id:"map",offset,limit,total,scope_revision:revision},error:null});
beforeEach(()=>{rpc.mockReset()});
describe("mapa paginado, consistente e abortável",()=>{
 it("carrega páginas de 100 com concorrência máxima 2 e preserva a ordem",async()=>{
  let inflight=0,max=0;const completed:number[]=[];
  rpc.mockImplementation(async(name:string,args:{p_offset:number;p_limit:number})=>{
    if(name==="health_acs_field_context")return {data:[context],error:null};
    inflight++;max=Math.max(max,inflight);await new Promise(r=>setTimeout(r,args.p_offset===100?10:1));inflight--;completed.push(args.p_offset);
    return page(args.p_offset,args.p_limit);
  });
  const s=await fetchFieldTerritory();expect(s.lots.map(l=>l.id)).toEqual(Array.from({length:250},(_,i)=>"l"+i));expect(max).toBe(2);expect(completed).toEqual([0,200,100]);expect(rpc.mock.calls.filter(c=>c[0]==="health_acs_field_map").map(c=>c[1].p_limit)).toEqual([100,100,100]);
 });
 it("rejeita mudança de escopo com mesma quantidade e sem duplicatas",async()=>{
  rpc.mockImplementation(async(name:string,args:{p_offset:number;p_limit:number})=>name==="health_acs_field_context"?{data:[context],error:null}:page(args.p_offset,args.p_limit,250,args.p_offset?"r2":"r1"));
  await expect(fetchFieldTerritory()).rejects.toThrow("mudou");
 });
 it("sinal de cancelamento propagado ao builder e impede publicar resultado atrasado",async()=>{
   const controller=new AbortController();let resolve!:(value:ReturnType<typeof page>)=>void;
   const abortSignal=vi.fn((_signal:AbortSignal)=>new Promise<ReturnType<typeof page>>(r=>{resolve=r}));
   rpc.mockImplementation((name:string)=>name==="health_acs_field_context"?Promise.resolve({data:[context],error:null}):{abortSignal});
   const pending=fetchFieldTerritory(controller.signal);await vi.waitFor(()=>expect(abortSignal).toHaveBeenCalledWith(controller.signal));
   controller.abort();resolve(page(0,100));
   await expect(pending).rejects.toThrow("cancelada");expect(rpc.mock.calls.filter(c=>c[0]==="health_acs_field_map")).toHaveLength(1);
 });
 it("rejeita IDs repetidos mesmo em páginas com revisão idêntica",async()=>{
   rpc.mockImplementation(async(name:string,args:{p_offset:number;p_limit:number})=>{
      if(name==="health_acs_field_context")return {data:[context],error:null};
      const r=page(args.p_offset,args.p_limit);if(args.p_offset===100)r.data.items[0]=lot(0);return r;
   });
   await expect(fetchFieldTerritory()).rejects.toThrow("mudou");
 });
 it("relatório geográfico também rejeita mudança de escopo durante páginas concorrentes",async()=>{
   const filters:ReportFilters={unit:null,team:null,professional:null,mode:null,outcome:null};
   rpc.mockImplementation(async(_name:string,args:{p_offset:number;p_limit:number})=>page(args.p_offset,args.p_limit,250,args.p_offset?"other":"same"));
   await expect(reportMap(false,null,filters)).rejects.toThrow("mudou");
 });
});
