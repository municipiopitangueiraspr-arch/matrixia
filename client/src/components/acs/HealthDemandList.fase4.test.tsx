// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {DemandCreatorNotices,DemandManagerSummary,DemandAuditList} from "./HealthDemandPanel";
import {pendingFromDemands,canQueryDemandPending} from "@/mia/space/contextualData";
import {acsIntents} from "@/mia/space/domains/acs";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
vi.mock("./AcsSearchPanel",()=>({ProfessionalNeedEntry:()=>null}));
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const notice={notification_id:"n1",event_id:"n1",demand_id:"d1",action:"DEVOLVER",status:"DEVOLVIDA",version:4,appointment:null,justification:"Corrigir telefone",created_at:"2026-12-25T12:00:00Z",read_at:null,service:"Odontologia"};
function button(name:string){return Array.from(el.querySelectorAll("button")).find(b=>b.textContent===name)!;}
beforeEach(()=>{
 rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 rpc.mockImplementation(async(name:string)=>{
  if(name==="health_demand_my_notices")return{data:[notice],error:null};
  if(name==="health_demand_pending_counts")return{data:{active:2,awaiting_action:1,finalized:1,unread:1},error:null};
  if(name==="health_demand_mark_read")return{data:{id:"n1",read_at:new Date().toISOString()},error:null};
  if(name==="health_demand_manager_summary")return{data:{total:3,by_status:{ENVIADA:1,CONCLUIDA:1,AGENDADA:1},completed_in_period:1,overdue:0,due_soon:1,avg_wait_days:0.5,by_sector:[{sector:"Triagem administrativa",unit_name:"",total:1,active:0,overdue:0}],by_service:[{service:"Interno",total:1,active:0,overdue:0}],definitions:{period:"teste"}},error:null};
  return{data:null,error:null};
 });
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});

it("F4.1 avisos do criador mostram contagens e marcam como lido via RPC",async()=>{
 await act(async()=>root.render(<DemandCreatorNotices/>));
 expect(el.textContent).toContain("Aguardando sua ação: 1");
 expect(el.textContent).toContain("Corrigir telefone");
 await act(async()=>button("Marcar como lido").click());
 expect(rpc).toHaveBeenCalledWith("health_demand_mark_read",expect.objectContaining({p_notification:"n1"}));
 expect(el.textContent).toContain("Não lidas: 0");
});
it("F4.1 erro de permissão não vaza avisos",async()=>{
 rpc.mockImplementation(async()=>({data:null,error:{message:"Jornada ou retaguarda não autorizada.",code:"42501"}}));
 await act(async()=>root.render(<DemandCreatorNotices/>));
 expect(el.textContent).not.toContain("Corrigir telefone");
 expect(el.textContent).toContain("Jornada ou retaguarda não autorizada.");
});
it("F4.2 resumo gerencial mostra totais, setor e serviço do escopo autorizado",async()=>{
 await act(async()=>root.render(<DemandManagerSummary/>));
 expect(el.textContent).toContain("Total no escopo: 3");
 expect(el.textContent).toContain("Triagem administrativa");
 expect(el.textContent).toContain("Interno");
});
it("F4.2 sem autorização o painel gerencial não é exibido",async()=>{
 rpc.mockImplementation(async()=>({data:null,error:{message:"Visão gerencial não autorizada.",code:"42501"}}));
 await act(async()=>root.render(<DemandManagerSummary/>));
 expect(el.textContent).not.toContain("Total no escopo");
});
it("F4.1 pendências do Espaço MIA usam só contagens próprias, sem dados sensíveis",()=>{
 const access={online:true,capabilities:new Set(["acs.demanda.consultar"])};
 expect(canQueryDemandPending(acsIntents,access)).toBe(true);
 const rows=pendingFromDemands({active:2,awaiting_action:1,finalized:3,unread:4},acsIntents,access);
 expect(rows.map(r=>r.id)).toEqual(["demandas.awaiting_action","demandas.unread","demandas.active"]);
 expect(JSON.stringify(rows)).not.toContain("Odontologia");
 expect(JSON.stringify(rows)).not.toContain("Corrigir");
 expect(()=>pendingFromDemands({active:"x"},acsIntents,access)).toThrow();
});
it("F4.3 auditoria de demandas só aparece para gestor autorizado",async()=>{
 rpc.mockImplementation(async(name:string)=>{
  if(name==="health_demand_audit_list")return{data:[{id:9,created_at:"2026-12-25T12:00:00Z",action:"UPDATE",entity_id:"f8bb33d3-c07c-4ed4-af66-c2c114ec5b46",before_data:{version:6},after_data:{action:"ACEITAR",status:"ACEITA_AGUARDANDO",version:7},reason:null}],error:null};
  return{data:null,error:null};
 });
 await act(async()=>root.render(<DemandAuditList/>));
 expect(el.textContent).toContain("Auditoria de solicitações de Saúde");
 expect(el.textContent).toContain("ACEITAR");
 expect(el.textContent).toContain("versão 7");
 rpc.mockImplementation(async()=>({data:null,error:{message:"Auditoria não autorizada.",code:"42501"}}));
 await act(async()=>root.unmount());
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
 await act(async()=>root.render(<DemandAuditList/>));
 expect(el.textContent).not.toContain("ACEITAR");
});
it("F4.3/F4.1 após logout simulado os avisos somem e nova permissão negada não vaza",async()=>{
 await act(async()=>root.render(<DemandCreatorNotices/>));
 expect(el.textContent).toContain("Corrigir telefone");
 await act(async()=>root.unmount());
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
 rpc.mockImplementation(async()=>({data:null,error:{message:"Contexto inválido.",code:"42501"}}));
 await act(async()=>root.render(<DemandCreatorNotices/>));
 expect(el.textContent).not.toContain("Corrigir telefone");
 expect(el.textContent).toContain("Contexto inválido.");
});
