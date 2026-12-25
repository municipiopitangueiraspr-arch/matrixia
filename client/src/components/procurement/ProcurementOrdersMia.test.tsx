// @vitest-environment jsdom
import {act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,describe,expect,it,vi} from "vitest";
import {ProcurementOrdersPage} from "./ProcurementOrdersPage";
import type {AtasWorkspaceData} from "@/lib/atas";
const {loadScalePage}=vi.hoisted(()=>({loadScalePage:vi.fn()}));
vi.mock("@/lib/procurementScale",()=>({loadScalePage,loadApprovalQueuePage:vi.fn(),loadOrderDetail:vi.fn()}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT:boolean }).IS_REACT_ACT_ENVIRONMENT=true;
const data:AtasWorkspaceData={fornecedores:[
 {id:11,razao_social:"Papelaria Central Ltda",nome_fantasia:"Papelaria Central",cnpj:"SINTETICO"},
 {id:12,razao_social:"Papelaria Sul",nome_fantasia:null,cnpj:"SINTETICO2"}
],atas:[],orgaos:[],itens:[],pedidos:[],itensPedidos:[],atasOrgaos:[],historico:[],unidades:[],reservas:[],entregas:[],entregasItens:[],eventos:[],ocorrencias:[],consumos:[],documentos:[],importacoes:[],estornos:[]};
describe("entrada MIA na consulta de pedidos",()=>{
 let root:Root|null=null;let el:HTMLDivElement;
 afterEach(()=>{act(()=>root?.unmount());root=null;el?.remove();loadScalePage.mockReset()});
 async function mount(initialSupplier:string,initialSearch=""){
  loadScalePage.mockResolvedValue({rows:[],page:1,pageSize:25,total:0,pageCount:1,hasPrevious:false,hasNext:false});
  el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);const start=vi.fn();
  await act(async()=>root?.render(<ProcurementOrdersPage data={data} busy={false} onRefresh={vi.fn()} onFeedback={vi.fn()} initialSupplier={initialSupplier} initialSearch={initialSearch} onStartJourney={start}/>));
  expect(start).not.toHaveBeenCalled();
 }
 it("converte o fornecedor autorizado unívoco em filtro real da RPC",async()=>{
  await mount("Papelaria Central");
  expect(loadScalePage).toHaveBeenCalledWith(expect.objectContaining({resource:"pedidos",supplierId:11,search:""}));
 });
 it("não amplia consulta quando fornecedor é ambíguo",async()=>{
  await mount("Papelaria");
  expect(loadScalePage).toHaveBeenCalledWith(expect.objectContaining({supplierId:-1}));
  expect(el.textContent).toContain("Não foi possível identificar um único fornecedor");
 });
 it("aproveita número do pedido como busca textual, sem inventar ID",async()=>{
  await mount("","154");
  expect(loadScalePage).toHaveBeenCalledWith(expect.objectContaining({search:"154"}));
 });
});
