// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {ScopedTaskGrantPanel} from "./ScopedTaskGrantPanel";
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:Root;
const ctx={module_id:"census",module_ready:false,catalog:[{id:"old",label:"Concedida",description:"Existente",surface:"JORNADA",group:null,active:true},{id:"new",label:"Nova",description:"Nova",surface:"JORNADA",group:null,active:true}],assignments:[{id:"assignment",user_id:1,name:"Pessoa teste",email:"synthetic@example.invalid",unit:"Unidade",role:"ACS",pending_first_access:false,task_ids:["old"]}]};
beforeEach(()=>{rpc.mockReset();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("module unavailable preserves existing grants or permits removal but blocks offering new grants",async()=>{
 rpc.mockResolvedValueOnce({data:ctx,error:null});
 await act(async()=>root.render(<ScopedTaskGrantPanel/>));
 const [oldTask,newTask]=Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
 expect(oldTask.checked).toBe(true);expect(oldTask.disabled).toBe(false);expect(newTask.disabled).toBe(true);
 expect(el.textContent).toContain("não conceder novas");
 await act(async()=>oldTask.click());expect(oldTask.checked).toBe(false);
 const textarea=el.querySelector("textarea")!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(textarea,"Revogação");textarea.dispatchEvent(new Event("input",{bubbles:true}))});
 const button=Array.from(el.querySelectorAll("button")).find(x=>x.textContent==="Revisar concessões")!;
 expect(button.disabled).toBe(false);await act(async()=>button.click());
 rpc.mockResolvedValueOnce({data:{ok:true},error:null}).mockResolvedValueOnce({data:{...ctx,assignments:[{...ctx.assignments[0],task_ids:[]}]},error:null});
 const confirm=Array.from(el.querySelectorAll("button")).find(x=>x.textContent==="Confirmar concessões")!;
 await act(async()=>confirm.click());expect(rpc).toHaveBeenCalledWith("municipal_governance_save_scoped_tasks",{p_assignment_id:"assignment",p_module_id:"census",p_task_ids:[],p_justification:"Revogação"});
});
