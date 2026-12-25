import {beforeEach,describe,expect,it,vi} from "vitest";
import {loadOperationsCapabilities,operationsIntents} from "@/mia/space/domains/operations";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
const context=(modules:string[],more:Record<string,unknown>={})=>({status:"ready",user:{auth_user_id:"u1",id:10},module_ids:modules,assignments:[{role_id:"OPERATOR",module_ids:modules}],is_administrator:false,...more});
const yes=(data:unknown)=>({data,error:null});
describe("MIA operational catalogue",()=>{
 beforeEach(()=>rpc.mockReset());
 it("does not probe offline, stale identity or unavailable context",async()=>{
  for(const input of [{context:context(["compras"]),userId:"u2",online:true},{context:context(["compras"]),userId:"u1",online:false},{context:{status:"pending-assignment"},userId:"u1",online:true}])expect(await loadOperationsCapabilities(input)).toEqual([]);
  expect(rpc).not.toHaveBeenCalled()
 });
 it("only accepts explicit ready modules paired with real RPC read response",async()=>{
  rpc.mockImplementation(async(name:string,args:Record<string,unknown>)=>{
   if(name==="compras_mesa_resumo")return yes({drafts:0});
   if(name==="compras_onda3_pagina")return args.p_recurso==="atas"?yes({rows:[],total:0}):{data:null,error:{code:"42501"}};
   if(name==="compras_recebimento_fila_pagina")return yes({rows:[],total:0});
   if(name==="bib_pode_acessar")return yes(false);
   if(name==="saude_obrigacoes_contexto")return yes([{usuario_id:10,municipio_id:"m",pode_gerir:true}]);
   if(name==="saude_questionarios_contexto")return yes([{usuario_id:11,municipio_id:"m",pode_acessar:true}]);
   return yes(false)
  });
  expect(await loadOperationsCapabilities({context:context(["compras","biblioteca"]),userId:"u1",online:true})).toEqual(["ops.compras.mesa","ops.compras.atas","ops.recebimentos","ops.saude.obrigacoes"]);
  expect(rpc.mock.calls.filter(([name])=>name==="compras_onda3_pagina").every(([,args])=>args.p_page===1&&args.p_page_size===1)).toBe(true);
 });
 it("fails closed for missing assignments, malformed payloads and RPC rejection",async()=>{
  rpc.mockImplementation(async(name:string)=>name==="bib_pode_acessar"?yes("true"):{data:null,error:{code:"42501"}});
  expect(await loadOperationsCapabilities({context:context(["compras","biblioteca"],{assignments:[{role_id:"OPERATOR",module_ids:["biblioteca"]}]}),userId:"u1",online:true})).toEqual([]);
  expect(rpc.mock.calls.some(([name])=>name.startsWith("compras_"))).toBe(false);
 });
 it("exposes only operational destinations and read-only navigation",()=>{
  expect(new Set(operationsIntents.map(i=>i.id)).size).toBe(operationsIntents.length);
  expect(operationsIntents.every(i=>i.availability==="operational"&&i.requiredCapabilities.length>0&&i.confirmation==="navigation"&&i.offline===false&&!i.destination.journey)).toBe(true);
  expect(operationsIntents.map(i=>i.destination.kind)).not.toContain("administration");
  expect(operationsIntents.find(i=>i.id==="compras.pedidos")?.parameters).toEqual(["pedido","fornecedor"]);
 });
});
