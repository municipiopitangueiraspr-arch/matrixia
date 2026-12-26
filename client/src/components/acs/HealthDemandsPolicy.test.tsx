// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {HealthServiceManager,HealthDemandList} from "./HealthDemandPanel";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
vi.mock("./AcsSearchPanel",()=>({ProfessionalNeedEntry:()=>null}));
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const service={id:"s1",code:"ODONTO",revision:2,label:"Odontologia",description:"Avaliação de atendimento",team_id:"t1",recipient_role:"NURSE",active:true,priority:2,acceptance_mode:"AVALIACAO"};
const demand={id:"d1",status:"ENVIADA",version:1,appointment:null,updated_at:"2026-12-24T12:00:00Z",service:"Odontologia",person_name:"Pessoa sintética",reason:"Orientação",unread:false,awaiting_route:false,acceptance_mode:"AUTOMATICO"};
function button(name:string){return Array.from(el.querySelectorAll("button")).find(b=>b.textContent===name)!;}
async function choose(sel:HTMLSelectElement,value:string){await act(async()=>{sel.value=value;sel.dispatchEvent(new Event("change",{bubbles:true}))});}
beforeEach(()=>{
 rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 rpc.mockImplementation(async(name:string)=>({data:name==="health_services"?[service]:name==="health_demand_triage_list"?[]:name==="health_demands_worklist"?{items:[demand],total:1,counts:{total:1,by_status:{ENVIADA:1},overdue:0,unassigned:1}}:name==="health_demands_list"?[demand]:name==="health_demand_history"?[]:{id:"s1",revision:3},error:null}));
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("configures acceptance via the actual catalogue form and sends revision policy",async()=>{
 await act(async()=>root.render(<HealthServiceManager teams={[{id:"t1",label:"Equipe"}]} roles={[{id:"NURSE",label:"Enfermagem"}]}/>));
 await act(async()=>button("Editar serviço").click());
 const selector=Array.from(el.querySelectorAll("select")).find(s=>s.options[0]?.value==="AVALIACAO")!;
 expect(selector.value).toBe("AVALIACAO");
 await choose(selector,"AUTOMATICO");
 await act(async()=>button("Salvar nova versão").click());
 expect(rpc).toHaveBeenCalledWith("health_service_save_v4",expect.objectContaining({p_id:"s1",p_expected:2,p_acceptance:"AUTOMATICO",p_nature:"ASSISTENCIAL",p_origins:["ACS"]}));
});
it("automatic intake shows explicit reception action, not direct standalone acceptance",async()=>{
 await act(async()=>root.render(<HealthDemandList inbox/>));
 await act(async()=>button("Ver histórico").click());
 const selector=Array.from(el.querySelectorAll("select")).find(s=>Array.from(s.options).some(o=>o.value==="RECEBER"))!;
 expect(selector.textContent).toContain("Receber e aceitar automaticamente");
 expect(Array.from(selector.options).some(o=>o.value==="ACEITAR")).toBe(false);
 await choose(selector,"RECEBER");
 await act(async()=>button("Confirmar devolutiva").click());
 expect(rpc).toHaveBeenCalledWith("health_demand_transition",expect.objectContaining({p_id:"d1",p_expected:1,p_action:"RECEBER"}));
});
