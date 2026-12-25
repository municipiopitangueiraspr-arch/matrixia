// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it} from "vitest";
import {AcsGovernanceProvider,useAcsGovernance} from "./AcsGovernanceContext";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
function Probe(){const can=useAcsGovernance();return <span>{can("acs.demanda.criar")?"pode enviar":"sem acesso"}</span>}
it("nega na ausência de contexto e nunca infere ações pelo papel ou outra tarefa", async()=>{
 const host=document.createElement("div");document.body.appendChild(host);const root=createRoot(host);
 try{
  await act(async()=>root.render(<Probe/>));expect(host.textContent).toBe("sem acesso");
  await act(async()=>root.render(<AcsGovernanceProvider tasks={[]}><Probe/></AcsGovernanceProvider>));expect(host.textContent).toBe("sem acesso");
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.demanda.consultar"]}><Probe/></AcsGovernanceProvider>));expect(host.textContent).toBe("sem acesso");
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.demanda.criar"]}><Probe/></AcsGovernanceProvider>));expect(host.textContent).toBe("pode enviar");
 }finally{await act(async()=>root.unmount());host.remove()}
});
