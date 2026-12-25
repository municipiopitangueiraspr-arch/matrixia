// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsReportMap} from "./AcsReportMap";
import {AcsAuditTarget} from "./AcsAuditTarget";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const button=(value:string)=>Array.from(el.querySelectorAll("button")).find(x=>x.textContent===value)!;
const filters={unit:null,team:null,professional:null,mode:null,outcome:null};
const fixture=[{id:"1",registry_code:"A1",microarea:"01",eligibility:"RESIDENCIAL_POTENCIAL",etapa1:"PARCIAL",etapa2:"NAO_AVALIADO",geometry:{type:"Polygon",coordinates:[[[0,0],[0,1],[1,1],[0,0]]]}},{id:"2",registry_code:"A2",microarea:"01",eligibility:"NAO_RESIDENCIAL",etapa1:"NAO_RESIDENCIAL",etapa2:"NAO_RESIDENCIAL",geometry:null}];
beforeEach(()=>{rpc.mockReset();el=document.createElement("div");document.body.append(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("renders both geographic map and accessible list; preserves unlocated lots",async()=>{
 rpc.mockResolvedValue({data:{map_version_id:"fixture",items:fixture,total:2,offset:0,limit:100},error:null});
 await act(async()=>root.render(<AcsReportMap manage={false} area={null} filters={filters}/>));
 expect(el.querySelectorAll("path").length).toBe(1);expect(el.textContent).toContain("1 sem geometria publicada");
 await act(async()=>button("Lista").click());expect(el.textContent).toContain("A2");expect(el.textContent).toContain("Não publicada");expect(el.textContent).not.toContain("fixture");
 expect(rpc).toHaveBeenCalledWith("health_acs_report_map",expect.objectContaining({p_manage:false,p_map:null,p_offset:0}));
});
it("shows a failed geographic query without an invented map",async()=>{
 rpc.mockResolvedValue({data:null,error:{message:"permission denied",code:"42501"}});
 await act(async()=>root.render(<AcsReportMap manage={false} area={null} filters={filters}/>));
 expect(el.querySelector("[role=alert]")?.textContent).toContain("Não foi possível");expect(el.querySelector("svg")).toBeNull();
});
it("selects a named audit target without displaying its identifier",async()=>{
 const onSelect=vi.fn();rpc.mockResolvedValue({data:[{id:"synthetic-id",label:"Pessoa sintética",context:"Família A"}],error:null});
 await act(async()=>root.render(<AcsAuditTarget onSelect={onSelect} onClear={vi.fn()}/>));
 const input=el.querySelector("input")!;
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,"Pessoa");input.dispatchEvent(new Event("input",{bubbles:true}));});
 await act(async()=>el.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
 await act(async()=>button("Pessoa sintética · Família A").click());
 expect(onSelect).toHaveBeenCalledWith("PESSOA",{id:"synthetic-id",label:"Pessoa sintética",context:"Família A"});
 expect(el.textContent).not.toContain("synthetic-id");
});
