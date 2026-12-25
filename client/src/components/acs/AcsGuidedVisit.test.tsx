// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsGuidedVisit} from "./AcsGuidedVisit";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {AcsContactHub} from "./AcsContactPanel";
import {AcsJourneySubject} from "./AcsJourneySubject";
import {AcsSidebar} from "./AcsSidebar";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
let container:HTMLDivElement,root:Root;
const btn=(label:string)=>Array.from(container.querySelectorAll("button")).find(b=>b.textContent===label)!;
function input(el:HTMLInputElement|HTMLTextAreaElement,value:string){Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")!.set!.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));}
beforeEach(()=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:true});rpc.mockReset();container=document.createElement("div");document.body.appendChild(container);root=createRoot(container)});
afterEach(async()=>{await act(async()=>root.unmount());container.remove()});
it("guides contextual selection, date, reason, review; only saves after confirmation",async()=>{
 await act(async()=>root.render(<AcsGuidedVisit mode="plan" onClose={vi.fn()}/>));
 expect(btn("Localizar").disabled).toBe(true);
 await act(async()=>input(container.querySelector("input")!,"Casa"));
 rpc.mockResolvedValueOnce({data:[{id:"fixture",label:"Casa A",context:"Lote 1"}],error:null});
 await act(async()=>btn("Localizar").click());
 expect(rpc.mock.calls[0]).toEqual(["health_acs_visit_subjects",{p_kind:"DOMICILIO",p_query:"Casa"}]);
 await act(async()=>btn("Casa A · Lote 1").click());
 await act(async()=>btn("Continuar").click());
 await act(async()=>input(container.querySelector("textarea")!,"Visita periódica"));
 await act(async()=>btn("Continuar").click());expect(rpc).toHaveBeenCalledTimes(1);
 rpc.mockResolvedValueOnce({data:null,error:{message:"Falha",code:"500"}});
 await act(async()=>btn("Confirmar agendamento").click());expect(container.textContent).not.toContain("Visita agendada");
 rpc.mockResolvedValueOnce({data:{id:"task",version:1,status:"ABERTA",due_date:"2027-01-01"},error:null});
 await act(async()=>btn("Confirmar agendamento").click());
 expect(rpc.mock.calls[1][0]).toBe("health_acs_plan_visit");
 expect(rpc.mock.calls[2][1]).toEqual(rpc.mock.calls[1][1]);
 expect(container.textContent).toContain("Visita agendada");expect(container.textContent).toContain("ainda não foi realizada");
});
it("planning-only user does not see directory, map, report or agenda in retaguarda",async()=>{
 await act(async()=>root.render(<AcsSidebar screen="work" taskIds={["acs.visita.agendar"]} onNavigate={vi.fn()}/>));
 expect(container.textContent).toContain("Mesa de Trabalho");
 expect(container.textContent).not.toContain("Missões e agenda");
 expect(container.textContent).not.toContain("Domicílios");
 expect(container.textContent).not.toContain("Território e lotes");
 expect(container.textContent).not.toContain("Relatórios");
});

it("consult-only contact hub does not expose write actions",async()=>{
 await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.visita.consultar"]}><AcsContactHub subject={{kind:"PESSOA",id:"p",label:"Pessoa"}}/></AcsGovernanceProvider>));
 expect(btn("Histórico de contatos")).toBeDefined();
 expect(btn("Registrar visita ou contato")).toBeUndefined();expect(btn("Planejar visita")).toBeUndefined();expect(rpc).not.toHaveBeenCalled();
});
it("contextual journey selects a person through its own permission rather than directory",async()=>{
 await act(async()=>root.render(<AcsJourneySubject task="acs.demanda.criar" kinds={["PESSOA"]} onClose={vi.fn()}>{s=><p>Solicitação para {s.label}</p>}</AcsJourneySubject>));
 await act(async()=>input(container.querySelector("input")!,"Pessoa"));
 rpc.mockResolvedValueOnce({data:[{id:"p",label:"Pessoa A",context:null}],error:null});
 await act(async()=>btn("Localizar").click());
 expect(rpc.mock.calls[0]).toEqual(["health_acs_journey_subjects",{p_task:"acs.demanda.criar",p_kind:"PESSOA",p_query:"Pessoa"}]);
 await act(async()=>btn("Pessoa A").click());expect(container.textContent).toContain("Solicitação para Pessoa A");
});
