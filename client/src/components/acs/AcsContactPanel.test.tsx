// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {AcsContactRunner,AcsPlanContact,isScheduleValid} from "./AcsContactPanel";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
const subject={kind:"FAMILIA" as const,id:"family",label:"Família sintética"};
let container:HTMLDivElement,root:Root;
const button=(label:string)=>Array.from(container.querySelectorAll("button")).find(b=>b.textContent===label)!;
function input(el:HTMLInputElement|HTMLTextAreaElement,value:string){const setter=Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")!.set!;setter.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));}
beforeEach(()=>{Object.defineProperty(navigator,"onLine",{configurable:true,value:true});rpc.mockReset();container=document.createElement("div");document.body.appendChild(container);root=createRoot(container)});
afterEach(async()=>{await act(async()=>root.unmount());container.remove()});
describe("ACS contact journey",()=>{
 it("validates interval without coercing empty input to zero",()=>{expect(isScheduleValid("DIAS","","")).toBe(false);expect(isScheduleValid("DIAS","","7")).toBe(true);expect(isScheduleValid("DIAS","","366")).toBe(false);});
 it("record actual telephone contact, no presencial claim and no RPC before confirmation",async()=>{
  rpc.mockResolvedValueOnce({data:[{code:"ROTINA",label:"Rotina"}],error:null});
  await act(async()=>root.render(<AcsContactRunner subject={subject} onClose={vi.fn()}/>));
  const select=container.querySelector("select")!;await act(async()=>{select.value="TELEFONE";select.dispatchEvent(new Event("change",{bubbles:true}));});
  await act(async()=>button("Continuar").click());await act(async()=>button("Continuar").click());
  await act(async()=>container.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());await act(async()=>button("Continuar").click());
  await act(async()=>button("Continuar").click());await act(async()=>button("Continuar").click());await act(async()=>button("Continuar").click());await act(async()=>button("Continuar").click());
  expect(container.textContent).toContain("Revise antes de gravar");expect(rpc.mock.calls.length).toBe(1);
  rpc.mockResolvedValueOnce({data:{id:"event",version:1,export_status:"SOMENTE_LOCAL"},error:null});
  await act(async()=>button("Confirmar registro").click());expect(rpc.mock.calls[1][1]).toMatchObject({p_kind:"FAMILIA",p_subject:"family",p_mode:"TELEFONE",p_outcome:"REALIZADA",p_reasons:["ROTINA"]});expect(container.textContent).toContain("não registrado como visita presencial");
 });
 it("records structured presence only after user confirms in a presencial contact",async()=>{
  rpc.mockResolvedValueOnce({data:[{code:"ROTINA",label:"Rotina"}],error:null});
  await act(async()=>root.render(<AcsContactRunner subject={subject} onClose={vi.fn()}/>));
  await act(async()=>button("Continuar").click());await act(async()=>button("Continuar").click());
  await act(async()=>container.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
  rpc.mockResolvedValueOnce({data:[{id:"person",label:"Morador sintético"}],error:null});
  await act(async()=>button("Continuar").click());
  expect(rpc.mock.calls[1]).toEqual(["health_acs_visit_participants",{p_kind:"FAMILIA",p_subject:"family"}]);
  await act(async()=>container.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
  await act(async()=>container.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[1].click());
  for(let i=0;i<5;i++)await act(async()=>button("Continuar").click());
  expect(container.textContent).toContain("Moradores presentes: 1");expect(rpc.mock.calls.length).toBe(2);
  rpc.mockResolvedValueOnce({data:{id:"event",version:1,export_status:"NAO_HOMOLOGADO"},error:null});
  await act(async()=>button("Confirmar registro").click());
  expect(rpc.mock.calls[2][0]).toBe("health_acs_record_contact_v2");expect(rpc.mock.calls[2][1]).toMatchObject({p_present:["person"]});
 });
 it("plan by number of days through actual RPC",async()=>{
  await act(async()=>root.render(<AcsPlanContact subject={subject} onClose={vi.fn()}/>));
  await act(async()=>input(container.querySelector("textarea")!,"Motivo sintético"));rpc.mockResolvedValueOnce({data:{id:"task",version:1,status:"ABERTA",due_date:"2027-01-01"},error:null});
  await act(async()=>button("Confirmar agendamento").click());expect(rpc.mock.calls[0][1]).toMatchObject({p_days:1,p_date:null,p_reason:"Motivo sintético"});expect(container.textContent).toContain("Visita planejada");
 });
});
