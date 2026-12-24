// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {EsusComplementEntry} from "./AcsEsusComplement";
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
it("confirms server persistence only after the RPC succeeds and no e-SUS transmission",async()=>{
 Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 const el=document.createElement("div");document.body.appendChild(el);const root=createRoot(el);
 let resolveSave:(v:unknown)=>void=()=>{};rpc.mockImplementation((name:string)=>name==="health_acs_esus_read"?Promise.resolve({data:{questions:[{subject_type:"PESSOA",block:"SOCIAL",revision:1,step:1,key:"fixture",prompt:"Pergunta sintética",kind:"TEXT",options:null,parent_key:null,parent_value:null}],blocks:[]},error:null}):new Promise(r=>{resolveSave=r}));
 const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent===s)!;
 try{await act(async()=>root.render(<EsusComplementEntry kind="PESSOA" id="p"/>));await act(async()=>btn("Complementar cadastro para futura integração e-SUS").click());await act(async()=>btn("Condições sociais · iniciar").click());await act(async()=>btn("Não informado / prefere não responder").click());await act(async()=>btn("Continuar").click());
 const ta=el.querySelector("textarea")!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(ta,"Fixture justificativa");ta.dispatchEvent(new Event("input",{bubbles:true}))});
 expect(btn("Confirmar complemento").disabled).toBe(false);await act(async()=>btn("Confirmar complemento").click());expect(el.textContent).not.toContain("Complemento salvo no servidor");
 await act(async()=>resolveSave({data:{id:"c",version:1},error:null}));expect(el.textContent).toContain("Complemento salvo no servidor da MatrixIA. Não enviado ao e-SUS.");expect(rpc.mock.calls[1][0]).toBe("health_acs_esus_save");
 }finally{await act(async()=>root.unmount());el.remove()}
});
