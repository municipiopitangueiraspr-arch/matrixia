// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {AcsSearchPanel} from "./AcsSearchPanel";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
it("presents next automatically, other task is history only, and records justified non-contact deferral",async()=>{
 const a={task_id:"a",need_id:"n1",person_id:"p1",person_name:"Pessoa A",label:"Consulta",question:"Qual orientação?",origin:"ACS",reason:"Motivo",need_status:"PENDENTE",service_id:"s",service:"UBS",task_status:"ABERTA",version:1,due_date:"2026-12-25",closed_reason:null};
 const b={...a,task_id:"b",need_id:"n2",person_name:"Pessoa B"};
 let next=a;
 rpc.mockImplementation(async(name:string)=>({error:null,data:name==="health_acs_search_next"?next:name==="health_acs_search_list"?[a,b]:name==="health_search_attempt_history"?[]:name==="health_acs_search_attempt"?(next=b,{status:"ABERTA"}):[]}));
 const el=document.createElement("div");document.body.appendChild(el);const root=createRoot(el);const btn=(s:string,parent:ParentNode=el)=>Array.from(parent.querySelectorAll("button")).find(x=>x.textContent===s);
 try{
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.busca.registrar"]}><AcsSearchPanel/></AcsGovernanceProvider>));
  expect(el.textContent).toContain("Próxima busca obrigatória: Pessoa A");
  const cards=el.querySelectorAll("article");expect(btn("Registrar tentativa",cards[0])).toBeDefined();
  await act(async()=>btn("Histórico e providências",cards[1])!.click());expect(btn("Registrar tentativa",cards[1])).toBeUndefined();
  await act(async()=>btn("Histórico e providências",cards[0])!.click());
  const action=Array.from(cards[0].querySelectorAll("select")).find(s=>Array.from(s.options).some(o=>o.value==="ADIAR_SEM_CONTATO"))!;
  await act(async()=>{action.value="ADIAR_SEM_CONTATO";action.dispatchEvent(new Event("change",{bubbles:true}))});
  expect(cards[0].textContent).not.toContain("Como foi a abordagem?");
  const note=cards[0].querySelector("textarea")!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(note,"Imprevisto no território");note.dispatchEvent(new Event("input",{bubbles:true}))});
  await act(async()=>btn("Confirmar adiamento",cards[0])!.click());
  expect(rpc).toHaveBeenCalledWith("health_acs_search_attempt",expect.objectContaining({p_task:"a",p_mode:null,p_action:"ADIAR_SEM_CONTATO",p_reason:"Imprevisto no território"}));
  expect(el.textContent).toContain("Próxima busca obrigatória: Pessoa B");
 }finally{await act(async()=>root.unmount());el.remove()}
});
