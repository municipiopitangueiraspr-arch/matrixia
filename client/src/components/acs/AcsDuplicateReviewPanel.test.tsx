// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {AcsDuplicateReviewPanel} from "./AcsDuplicateReviewPanel";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
it("diagnoses historical identity, guides non-destructive resolution, and only confirms after compatible diagnosis",async()=>{
 const el=document.createElement("div");document.body.append(el);const root=createRoot(el);const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(x=>x.textContent===s)!;
 const candidate={id:"p1",other_id:"p2",name:"Pessoa",other_name:"Pessoa",birth:"1990-01-01",other_birth:"1990-01-01",sex:"F",other_sex:"F",version:1,other_version:2,has_history:true,other_has_history:true,document_types:["CPF"],other_document_types:["CNS"]};
 function fill(node:HTMLInputElement|HTMLTextAreaElement,value:string){Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")!.set!.call(node,value);node.dispatchEvent(new Event("input",{bubbles:true}))}
 try{
  await act(async()=>root.render(<AcsDuplicateReviewPanel/>));await act(async()=>fill(el.querySelector("input")!,"Pessoa"));
  rpc.mockResolvedValueOnce({data:[candidate],error:null});await act(async()=>btn("Consultar possíveis duplicidades").click());
  rpc.mockResolvedValueOnce({data:{eligible:false,blockers:["VINCULO_FAMILIAR_ATIVO"],historical:true},error:null});await act(async()=>btn("Comparar cadastros").click());
  expect(btn("Consolidar identidade").disabled).toBe(true);expect(el.textContent).toContain("não simule saída ou óbito");
  rpc.mockResolvedValueOnce({data:{eligible:true,blockers:[],historical:true},error:null});await act(async()=>el.querySelectorAll<HTMLInputElement>("input[type=radio]")[1].click());
  expect(el.textContent).toContain("histórico compatível");await act(async()=>fill(el.querySelector("textarea")!,"Documentos devidamente conferidos"));
  expect(btn("Consolidar identidade").disabled).toBe(true);await act(async()=>el.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
  rpc.mockResolvedValueOnce({data:{status:"FUNDIDA",id:"p2"},error:null});await act(async()=>btn("Consolidar identidade").click());
  expect(rpc).toHaveBeenLastCalledWith("health_acs_merge_unlinked_identity",expect.objectContaining({p_kept:"p2",p_duplicate:"p1",p_kept_version:2,p_duplicate_version:1}));
  expect(el.textContent).toContain("histórico foram preservados");
 }finally{await act(async()=>root.unmount());el.remove()}
});
