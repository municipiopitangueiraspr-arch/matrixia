// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {AcsFamilyResponsibility} from "./AcsFamilyResponsibility";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
it("changes family responsible with explicit revised relationships and confirmation",async()=>{
 const el=document.createElement("div");document.body.appendChild(el);const root=createRoot(el);
 const family={id:"f",reference:"Família",version:2,declared_members:2,pending_reviews:0,members:[{id:"m1",person_id:"p1",name:"Pessoa 1",relationship:"RESPONSIBLE",responsible:true},{id:"m2",person_id:"p2",name:"Pessoa 2",relationship:"SPOUSE",responsible:false}]};
 const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(x=>x.textContent===s)!;
 async function change(v:string){const node=el.querySelector("select,textarea")!;const proto=node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLSelectElement.prototype;await act(async()=>{Object.getOwnPropertyDescriptor(proto,"value")!.set!.call(node,v);node.dispatchEvent(new Event(node instanceof HTMLTextAreaElement?"input":"change",{bubbles:true}))})}
 try{
  await act(async()=>root.render(<AcsFamilyResponsibility family={family} onClose={()=>{}} onDone={()=>{}}/>));
  expect(btn("Continuar").disabled).toBe(true);await change("m2");await act(async()=>btn("Continuar").click());
  expect(el.textContent).toContain("Qual o vínculo de Pessoa 1");await change("SPOUSE");await act(async()=>btn("Continuar").click());
  await change("Mudança informada");await act(async()=>btn("Continuar").click());expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({data:{status:"EFETIVADO"},error:null});await act(async()=>btn("Confirmar alteração").click());
  expect(rpc.mock.calls[0][0]).toBe("health_acs_change_family_responsibility");expect(rpc.mock.calls[0][1]).toMatchObject({p_family:"f",p_expected:2,p_relationships:{m1:"SPOUSE",m2:"RESPONSIBLE"}});
  expect(el.textContent).toContain("histórico preservado");
 }finally{await act(async()=>root.unmount());el.remove()}
});
