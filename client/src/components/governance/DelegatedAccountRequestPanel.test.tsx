// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {DelegatedAccountRequestPanel} from "./DelegatedAccountRequestPanel";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());const invoke=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc,functions:{invoke}}}));
let el:HTMLDivElement,root:Root;
const opts={units:[{id:"ubs",name:"UBS"}],roles:[{id:"ACS",label:"ACS"}],requests:[]};
const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent===s)!;
function change(node:HTMLInputElement|HTMLSelectElement,value:string){const prototype=node instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,"value")!.set!.call(node,value);node.dispatchEvent(new Event(node instanceof HTMLSelectElement?"change":"input",{bubbles:true}));}
beforeEach(()=>{rpc.mockReset();invoke.mockReset();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("secretary sends only a reviewed request and never invokes Auth",async()=>{
 rpc.mockResolvedValueOnce({data:opts,error:null});
 await act(async()=>root.render(<DelegatedAccountRequestPanel/>));
 const inputs=el.querySelectorAll("input"),selects=el.querySelectorAll("select");
 await act(async()=>{change(inputs[0],"Pessoa teste");change(inputs[1],"Teste@example.invalid");change(selects[0],"ubs");change(selects[1],"ACS")});
 await act(async()=>btn("Revisar pedido").click());
 expect(rpc).toHaveBeenCalledTimes(1);
 rpc.mockResolvedValueOnce({data:"request",error:null}).mockResolvedValueOnce({data:opts,error:null});
 await act(async()=>btn("Confirmar solicitação").click());
 expect(rpc.mock.calls[1]).toEqual(["municipal_module_invite_request_prepare",{p_name:"Pessoa teste",p_email:"teste@example.invalid",p_role_id:"ACS",p_org_unit_id:"ubs",p_module_ids:["census"],p_task_ids:[]}]);
 expect(invoke).not.toHaveBeenCalled();expect(el.textContent).toContain("Nenhum usuário ou convite foi criado");
});
it("unauthorized caller does not receive the request form",async()=>{
 rpc.mockResolvedValue({data:null,error:{code:"42501"}});
 await act(async()=>root.render(<DelegatedAccountRequestPanel/>));
 expect(el.textContent).toBe("");expect(invoke).not.toHaveBeenCalled();
});
