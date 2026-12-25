// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {AcsFieldDraftRunner} from "./AcsFieldDraftRunner";
import type {FieldDraft} from "@/lib/acsFieldDrafts";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
const draft:FieldDraft={id:"draft",flow:"DOMICILIO",revision:1,version:1,status:"RASCUNHO",lot_id:"lot",building_id:"building",expires_at:"2027-01-01",ready:false,answers:{},questions:[
 {key:"moradia",prompt:"A casa é própria?",kind:"SELECT",required:true,options:["PROPRIA","ALUGADA"]},
 {key:"complemento",prompt:"Tem complemento?",kind:"TEXT",required:false,options:null}
]};
let container:HTMLDivElement,root:Root;
const button=(label:string)=>Array.from(container.querySelectorAll("button")).find(b=>b.textContent===label)!;
const online=(v:boolean)=>Object.defineProperty(navigator,"onLine",{configurable:true,value:v});
beforeEach(()=>{online(true);rpc.mockReset();localStorage.clear();sessionStorage.clear();container=document.createElement("div");document.body.appendChild(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();online(true)});
describe("Entrevista ACS",()=>{
 it("salva uma resposta, oferece pergunta seguinte e não escreve armazenamento pessoal",async()=>{
  await act(async()=>root.render(<AcsFieldDraftRunner initial={draft} onClose={vi.fn()}/>));
  expect(container.textContent).toContain("A casa é própria?");
  rpc.mockResolvedValueOnce({data:{...draft,version:2,answers:{moradia:"PROPRIA"},ready:true},error:null});
  const select=container.querySelector("select")!;await act(async()=>{select.value="PROPRIA";select.dispatchEvent(new Event("change",{bubbles:true}));});
  await act(async()=>button("Salvar e continuar").click());
  expect(container.textContent).toContain("Tem complemento?");expect(rpc.mock.calls[0][1]).toMatchObject({p_id:"draft",p_expected:1,p_key:"moradia",p_answer:"PROPRIA"});
  expect(localStorage.length).toBe(0);expect(sessionStorage.length).toBe(0);
 });
 it("não chama gravação quando offline",async()=>{
  await act(async()=>root.render(<AcsFieldDraftRunner initial={draft} onClose={vi.fn()}/>));
  const select=container.querySelector("select")!;await act(async()=>{select.value="PROPRIA";select.dispatchEvent(new Event("change",{bubbles:true}));});online(false);
  await act(async()=>button("Salvar e continuar").click());expect(rpc).not.toHaveBeenCalled();expect(container.textContent).toContain("ainda não foi salva");
 });
 it("retomada pula respostas salvas e negação fecha visualização",async()=>{
  await act(async()=>root.render(<AcsFieldDraftRunner initial={{...draft,version:2,answers:{moradia:"PROPRIA"}}} onClose={vi.fn()}/>));
  expect(container.textContent).toContain("Tem complemento?");
  rpc.mockResolvedValueOnce({data:null,error:{code:"42501",message:"negado"}});
  await act(async()=>button("Pular esta pergunta").click());expect(container.textContent).toContain("acesso ao rascunho foi revogado");expect(container.textContent).not.toContain("Tem complemento?");
 });
 it("confirms a revision 2 household and displays the result only after RPC success",async()=>{
  await act(async()=>root.render(<AcsFieldDraftRunner initial={{...draft,revision:2,version:3,ready:true,answers:{moradia:"PROPRIA",complemento:null}}} onClose={vi.fn()}/>));
  await act(async()=>button("Confirmar domicílio").click());expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({data:{id:"household",version:1,status:"EFETIVADO"},error:null});
  await act(async()=>button("Sim, gravar domicílio").click());expect(container.textContent).toContain("Domicílio registrado");
  expect(rpc.mock.calls[0]).toEqual(["health_acs_commit_household",expect.objectContaining({p_id:"draft",p_expected:3,p_operation:expect.any(String)})]);
 });

 it("does not confuse a pending identity review with an effective registration",async()=>{
  await act(async()=>root.render(<AcsFieldDraftRunner initial={{...draft,flow:"PESSOA",revision:2,version:3,ready:true,answers:{moradia:"PROPRIA",complemento:null}}} onClose={vi.fn()}/>));
  await act(async()=>button("Confirmar pessoa").click());
  rpc.mockResolvedValueOnce({data:{id:"review",version:1,status:"REVISAO_PENDENTE"},error:null});
  await act(async()=>button("Sim, gravar pessoa").click());expect(container.textContent).toContain("Revisão de identidade solicitada");expect(container.textContent).not.toContain("Cadastro confirmado");
  expect(rpc.mock.calls[0][0]).toBe("health_acs_commit_family_person");
 });


 it("updates one existing response and returns directly to review without repeating valid fields",async()=>{
  const initial={...draft,revision:2,version:3,ready:true,answers:{moradia:"PROPRIA",complemento:"Casa da frente"}};
  await act(async()=>root.render(<AcsFieldDraftRunner initial={initial} onClose={vi.fn()}/>));
  await act(async()=>button("A casa é própria? · Própria").click());
  const select=container.querySelector("select")!;await act(async()=>{select.value="ALUGADA";select.dispatchEvent(new Event("change",{bubbles:true}))});
  rpc.mockResolvedValueOnce({data:{...initial,version:4,answers:{...initial.answers,moradia:"ALUGADA"}},error:null});
  await act(async()=>button("Salvar alteração").click());
  expect(container.textContent).toContain("Revise as respostas antes de confirmar");
  expect(container.textContent).toContain("Casa da frente");expect(rpc.mock.calls).toHaveLength(1);
  expect(rpc.mock.calls[0][1]).toMatchObject({p_key:"moradia",p_answer:"ALUGADA"});
 });
});
