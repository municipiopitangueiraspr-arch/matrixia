// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {prefillComplement} from "@/lib/acsEsusBase";
import {EsusComplementEntry} from "./AcsEsusComplement";
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
it("confirms server persistence only after the RPC succeeds and no e-SUS transmission",async()=>{
 Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 const el=document.createElement("div");document.body.appendChild(el);const root=createRoot(el);
 let resolveSave:(v:unknown)=>void=()=>{};rpc.mockImplementation((name:string)=>name==="health_acs_esus_read"?Promise.resolve({data:{questions:[{subject_type:"PESSOA",block:"SOCIAL",revision:2,step:1,key:"fixture",prompt:"Pergunta sintética",kind:"TEXT",options:null,parent_key:null,parent_value:null}],blocks:[]},error:null}):new Promise(r=>{resolveSave=r}));
 const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent===s)!;
 try{await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.esus.complementar"]}><EsusComplementEntry kind="PESSOA" id="p"/></AcsGovernanceProvider>));await act(async()=>btn("Completar dados do cadastro").click());await act(async()=>btn("Condições sociais · iniciar").click());await act(async()=>btn("Não informado / prefere não responder").click());await act(async()=>btn("Continuar").click());
 const ta=el.querySelector("textarea")!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(ta,"Fixture justificativa");ta.dispatchEvent(new Event("input",{bubbles:true}))});
 expect(btn("Confirmar complemento").disabled).toBe(false);await act(async()=>btn("Confirmar complemento").click());expect(el.textContent).not.toContain("Complemento salvo no servidor");
 await act(async()=>resolveSave({data:{id:"c",version:1},error:null}));expect(el.textContent).toContain("Complemento salvo no servidor da MatrixIA. Não enviado ao e-SUS.");expect(rpc.mock.calls[1][0]).toBe("health_acs_esus_save");
 }finally{await act(async()=>root.unmount());el.remove()}
});
it("revises a single existing family condition without asking valid answers again",async()=>{
 const el=document.createElement("div");document.body.appendChild(el);const root=createRoot(el);rpc.mockReset();
 const questions=["renda","ocupacao"].map((key,step)=>({subject_type:"FAMILIA",block:"FAMILIA",revision:2,step:step+1,key,prompt:key==="renda"?"Como está a renda familiar?":"Qual a ocupação?",kind:"TEXT",options:null,parent_key:null,parent_value:null}));
 rpc.mockResolvedValueOnce({data:{questions,blocks:[{block:"FAMILIA",version:2,revision:1,answers:{renda:"Sem renda",ocupacao:"Agricultura"}}]},error:null});
 const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent===s)!;
 function fill(node:HTMLInputElement|HTMLTextAreaElement,value:string){Object.getOwnPropertyDescriptor(node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value")!.set!.call(node,value);node.dispatchEvent(new Event("input",{bubbles:true}))}
 try{await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.esus.complementar"]}><EsusComplementEntry kind="FAMILIA" id="f"/></AcsGovernanceProvider>));await act(async()=>btn("Completar dados do cadastro").click());await act(async()=>btn("Informações da família · revisar").click());
 expect(el.textContent).toContain("Agricultura");await act(async()=>btn("Como está a renda familiar?").click());
 await act(async()=>fill(el.querySelector("input")!,"Renda atualizada"));await act(async()=>btn("Continuar").click());expect(el.textContent).toContain("Revise as respostas antes de confirmar");expect(el.textContent).toContain("Agricultura");
 await act(async()=>fill(el.querySelector("textarea")!,"Alteração informada pela família"));
 rpc.mockResolvedValueOnce({data:{id:"c",version:3},error:null});await act(async()=>btn("Confirmar complemento").click());
 expect(rpc).toHaveBeenLastCalledWith("health_acs_esus_save",expect.objectContaining({p_revision:2,p_expected:2,p_answers:{renda:"Renda atualizada",ocupacao:"Agricultura"}}));
 }finally{await act(async()=>root.unmount());el.remove()}
});

it("does not re-use values removed from revised select domain",()=>{const q={subject_type:"DOMICILIO" as const,block:"MORADIA",revision:2,step:1,key:"tipo",prompt:"Tipo",kind:"SELECT" as const,options:["CASA"],parent_key:null,parent_value:null};expect(prefillComplement([q],{tipo:"IMPROVISADO"})).toEqual({});expect(prefillComplement([q],{tipo:"CASA"})).toEqual({tipo:"CASA"});});
