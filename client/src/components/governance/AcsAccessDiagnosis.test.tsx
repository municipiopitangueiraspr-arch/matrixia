// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsAccessDiagnosis} from "./AcsAccessDiagnosis";
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:Root;
beforeEach(()=>{rpc.mockReset();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("checks the selected attribution on demand, explaining missing lotação",async()=>{
 rpc.mockResolvedValue({data:{reason:"MICROAREA_NAO_VINCULADA",task_ids:[]},error:null});
 await act(async()=>root.render(<AcsAccessDiagnosis assignmentId="assignment-a"/>));
 expect(rpc).not.toHaveBeenCalled();
 await act(async()=>el.querySelector("button")!.click());
 expect(rpc).toHaveBeenCalledWith("municipal_governance_acs_diagnose",{p_assignment_id:"assignment-a"});
 expect(el.textContent).toContain("Vincule uma microárea");expect(el.textContent).toContain("0 jornada(s)");
});
it("shows names, distinct grant count and unpublished map warning",async()=>{
 rpc.mockResolvedValue({data:{reason:"OPERACIONAL",task_ids:["x"],team:"Equipe A",microarea_code:"03",microarea:"Centro",establishment:"UBS A",map_available:false},error:null});
 await act(async()=>root.render(<AcsAccessDiagnosis assignmentId="assignment-b"/>));
 await act(async()=>el.querySelector("button")!.click());
 expect(el.textContent).toContain("UBS A · Equipe: Equipe A · Microárea: 03 Centro");
 expect(el.textContent).toContain("1 jornada(s)");expect(el.textContent).toContain("Mapa operacional ainda não publicado");
});
it("does not show sensitive diagnosis when server denies access",async()=>{
 rpc.mockResolvedValue({data:null,error:{code:"42501"}});
 await act(async()=>root.render(<AcsAccessDiagnosis assignmentId="assignment-c"/>));
 await act(async()=>el.querySelector("button")!.click());
 expect(el.textContent).toContain("Não foi possível confirmar");
});
