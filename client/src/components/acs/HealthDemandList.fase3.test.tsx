// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {HealthDemandList} from "./HealthDemandPanel";
import {demandActionsFor} from "@/lib/healthDemands";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
vi.mock("./AcsSearchPanel",()=>({ProfessionalNeedEntry:()=>null}));
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const base={version:1,appointment:null,updated_at:"2026-12-25T12:00:00Z",unread:false,awaiting_route:false,priority:1,acceptance_mode:"AVALIACAO"};
const dOdonto={...base,id:"d-odonto",status:"ENVIADA",service:"Odontologia",service_id:"s-odonto",service_revision:1,person_name:"Pessoa sintética",reason:"Dor",nature:"ASSISTENCIAL",team_name:"Equipe Sintética",unit_name:"UBS",assignee_assignment_id:null,assignee_name:null};
const dAdmin={...base,id:"d-admin",status:"ENVIADA",service:"Interno F2",service_id:"s-admin",service_revision:3,person_name:null,reason:"Material",nature:"ADMINISTRATIVA",team_name:null,unit_name:null,assignee_assignment_id:null,assignee_name:null};
const dAgendada={...base,id:"d-ag",status:"AGENDADA",service:"Odontologia",service_id:"s-odonto",service_revision:1,person_name:"Outra pessoa",reason:"Retorno",nature:"ASSISTENCIAL",appointment:new Date(Date.now()+3600e3).toISOString(),assignee_assignment_id:"a1",assignee_name:"Operador Sintético"};
function button(name:string){return Array.from(el.querySelectorAll("button")).find(b=>b.textContent===name)!;}
async function choose(sel:HTMLSelectElement,value:string){await act(async()=>{sel.value=value;sel.dispatchEvent(new Event("change",{bubbles:true}))});}
beforeEach(()=>{
 rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 rpc.mockImplementation(async(name:string)=>{
  if(name==="health_demands_worklist")return{data:{items:[dOdonto,dAdmin,dAgendada],total:3,counts:{total:3,by_status:{ENVIADA:2,AGENDADA:1},overdue:1,unassigned:2}},error:null};
  if(name==="health_demand_operators")return{data:[{assignment_id:"a1",label:"Operador Sintético",role_id:"HEALTH_PROFESSIONAL"}],error:null};
  if(name==="health_demand_history")return{data:[],error:null};
  if(name==="health_demands_list")return{data:[dOdonto],error:null};
  return{data:{id:"d-odonto",status:"RECEBIDA",version:2},error:null};
 });
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});

it("F3.1 fila mostra totais reais e filtros server-side",async()=>{
 await act(async()=>root.render(<HealthDemandList inbox/>));
 expect(el.textContent).toContain("Total na fila: 3");
 expect(el.textContent).toContain("Sem responsável: 2");
 expect(el.textContent).toContain("Prazo vencido: 1");
 expect(rpc).toHaveBeenCalledWith("health_demands_worklist",expect.objectContaining({p_offset:0,p_query:null,p_status:null}));
 const search=Array.from(el.querySelectorAll("input")).find(i=>i.placeholder?.includes("Serviço, pessoa"))!;
 await act(async()=>{search.value="Odonto";search.dispatchEvent(new Event("input",{bubbles:true}))});
 await act(async()=>{search.dispatchEvent(new Event("change",{bubbles:true}))});
 expect(el.textContent).toContain("Minha fila");
});
it("F3.1 quadro alternável agrupa por situação sem exigir arrastar",async()=>{
 await act(async()=>root.render(<HealthDemandList inbox/>));
 await act(async()=>button("Quadro").click());
 expect(el.querySelector(".acs-demand-board")).toBeTruthy();
 expect(el.textContent).toContain("Enviada (2)");
 expect(el.textContent).toContain("Agendada (1)");
 await act(async()=>button("Lista").click());
 expect(el.querySelector(".acs-demand-board")).toBeFalsy();
});
it("F3.1 assumir/atribuir chama health_demand_assign com versão esperada",async()=>{
 await act(async()=>root.render(<HealthDemandList inbox/>));
 await act(async()=>button("Ver histórico").click());
 await act(async()=>button("Assumir / atribuir").click());
 expect(el.textContent).toContain("Profissional elegível");
 const sel=el.querySelector("#demand-assign-target") as HTMLSelectElement;
 await act(async()=>{sel.value="a1";});
 await act(async()=>button("Atribuir").click());
 expect(rpc).toHaveBeenCalledWith("health_demand_assign",expect.objectContaining({p_id:"d-odonto",p_expected:1,p_assignee:"a1"}));
});
it("F3.2 conclusão administrativa aparece só para natureza administrativa ativa",async()=>{
 expect(demandActionsFor({status:"ENVIADA",nature:"ADMINISTRATIVA"})).toContain("CONCLUIR");
 expect(demandActionsFor({status:"ENVIADA",nature:"ASSISTENCIAL"})).not.toContain("CONCLUIR");
 expect(demandActionsFor({status:"REALIZADA",nature:"ADMINISTRATIVA"})).not.toContain("CONCLUIR");
 await act(async()=>root.render(<HealthDemandList inbox/>));
 const second=Array.from(el.querySelectorAll("button")).filter(b=>b.textContent==="Ver histórico")[1];
 await act(async()=>second.click());
 const sel=Array.from(el.querySelectorAll("select")).find(s=>Array.from(s.options).some(o=>o.value==="CONCLUIR"))!;
 await choose(sel,"CONCLUIR");
 expect(el.textContent).toContain("Encerramento administrativo próprio");
 await act(async()=>button("Confirmar devolutiva").click());
 expect(rpc).toHaveBeenCalledWith("health_demand_transition",expect.objectContaining({p_id:"d-admin",p_action:"CONCLUIR"}));
});
it("F3.3 arrastar só abre a decisão equivalente, sem gravar",async()=>{
 await act(async()=>root.render(<HealthDemandList inbox/>));
 await act(async()=>button("Quadro").click());
 const before=rpc.mock.calls.filter(c=>c[0]==="health_demand_transition").length;
 const card=el.querySelector('article[data-demand-id="d-odonto"]') as HTMLElement;
 const col=Array.from(el.querySelectorAll(".acs-demand-board>section")).find(s=>s.getAttribute("aria-label")==="Recebida")!;
 await act(async()=>{card.dispatchEvent(new Event("dragstart",{bubbles:true}));const dt={getData:()=>"d-odonto",setData:()=>{}};const ev=new Event("drop",{bubbles:true});Object.defineProperty(ev,"dataTransfer",{value:dt});col.dispatchEvent(ev);});
 expect(rpc.mock.calls.filter(c=>c[0]==="health_demand_transition").length).toBe(before);
 expect(el.textContent).toContain("O que o setor vai registrar?");
});
it("F3.4 Minhas solicitações destaca devolução acionável",async()=>{
 rpc.mockImplementation(async(name:string)=>name==="health_demands_list"?{data:[{...dOdonto,status:"DEVOLVIDA"}],error:null}:{data:[],error:null});
 await act(async()=>root.render(<HealthDemandList/>));
 expect(el.textContent).toContain("Devolvida para correção: leia o motivo");
 expect(el.textContent).toContain("Minhas solicitações");
});
