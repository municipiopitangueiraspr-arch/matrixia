// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsMovementPanel} from "./AcsMovementPanel";
import {AcsFamilyMovePanel} from "./AcsFamilyMovePanel";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
let el:HTMLDivElement,root:Root;
const button=(v:string)=>Array.from(el.querySelectorAll("button")).find(x=>x.textContent===v)!;
function change(node:HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement,v:string){const proto=node instanceof HTMLSelectElement?HTMLSelectElement.prototype:node instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value")!.set!.call(node,v);node.dispatchEvent(new Event(node instanceof HTMLSelectElement?"change":"input",{bubbles:true}));}
const member={id:"member",person_id:"person",name:"Pessoa sintética",relationship:"MEMBER",responsible:false};
beforeEach(()=>{rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("guides death report without exposing movement and uses pending decision",async()=>{
 await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.cadastro.obito"]}><AcsMovementPanel member={member} members={[member]} onDone={()=>{}} onCancel={()=>{}}/></AcsGovernanceProvider>));
 expect(el.textContent).not.toContain("Mudou para outra família");
 await act(async()=>button("Continuar").click());expect(el.textContent).toContain("Data relatada");
 await act(async()=>button("Continuar").click());await act(async()=>change(el.querySelector("textarea")!,"Falecimento relatado"));
 await act(async()=>button("Continuar").click());expect(el.textContent).toContain("Confira a movimentação");expect(rpc).not.toHaveBeenCalled();
 rpc.mockResolvedValue({data:{status:"PENDENTE"},error:null});
 await act(async()=>button("Revisar e confirmar").click());await act(async()=>button("Confirmar registro").click());
 expect(rpc.mock.calls[0][0]).toBe("health_acs_record_movement");expect(rpc.mock.calls[0][1]).toMatchObject({p_member:"member",p_kind:"OBITO",p_target:null});
 expect(el.textContent).toContain("permanece ativo até decisão");
});
it("guides cross-area family move and never accepts a destination ID from field",async()=>{
 rpc.mockResolvedValueOnce({data:[],error:null});
 await act(async()=>root.render(<AcsFamilyMovePanel family="f" onDone={()=>{}} onCancel={()=>{}}/>));
 await act(async()=>change(el.querySelector("select")!,"GESTAO"));
 await act(async()=>button("Continuar").click());expect(el.textContent).toContain("Informe à gestão");
 await act(async()=>change(el.querySelector("textarea")!,"Mudança relatada para outra região"));
 await act(async()=>button("Continuar").click());expect(rpc).toHaveBeenCalledTimes(1);
 rpc.mockResolvedValueOnce({data:{status:"PENDENTE"},error:null});
 await act(async()=>button("Revisar mudança").click());await act(async()=>button("Confirmar mudança").click());
 expect(rpc.mock.calls[1][0]).toBe("health_acs_record_family_move");expect(rpc.mock.calls[1][1]).toMatchObject({p_family:"f",p_kind:"GESTAO",p_target:null});
 expect(el.textContent).toContain("continua vinculada à origem");
});
