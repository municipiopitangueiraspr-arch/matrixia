// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {AcsMapVisitEntry} from "./AcsMapVisitEntry";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
it("opens map contextual plan without directory access and hides non-granted visit actions",async()=>{
 const el=document.createElement("div");document.body.append(el);const root=createRoot(el);const btn=(s:string)=>Array.from(el.querySelectorAll("button")).find(x=>x.textContent===s);
 const entry=<AcsMapVisitEntry lot="l" building="b" map="m"/>;
 try{
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.cadastro.consultar"]}>{entry}</AcsGovernanceProvider>));expect(btn("Visitas neste local")).toBeUndefined();expect(rpc).not.toHaveBeenCalled();
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.visita.agendar"]}>{entry}</AcsGovernanceProvider>));
  rpc.mockResolvedValueOnce({data:[{id:"l",label:"Lote 10",context:null}],error:null});await act(async()=>btn("Visitas neste local")!.click());
  expect(rpc).toHaveBeenLastCalledWith("health_acs_map_visit_subjects",{p_lot:"l",p_building:"b",p_map:"m",p_kind:"LOTE",p_query:"",p_offset:0});
  rpc.mockResolvedValueOnce({data:[{id:"p",label:"Pessoa sintética",context:"Família"}],error:null});
  await act(async()=>{const select=el.querySelector("select")!;select.value="PESSOA";select.dispatchEvent(new Event("change",{bubbles:true}))});
  expect(rpc).toHaveBeenLastCalledWith("health_acs_map_visit_subjects",{p_lot:"l",p_building:"b",p_map:"m",p_kind:"PESSOA",p_query:"",p_offset:0});
  await act(async()=>btn("Pessoa sintética · Família")!.click());expect(btn("Planejar visita")).toBeDefined();expect(btn("Registrar visita ou contato")).toBeUndefined();expect(btn("Histórico de contatos")).toBeUndefined();
  await act(async()=>btn("Planejar visita")!.click());expect(el.textContent).toContain("Planejar visita · Pessoa sintética");
  expect(rpc.mock.calls.every(c=>c[0]==="health_acs_map_visit_subjects")).toBe(true);
 }finally{await act(async()=>root.unmount());el.remove()}
});
