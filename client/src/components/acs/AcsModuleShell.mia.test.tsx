/** @vitest-environment jsdom */
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {beforeEach,afterEach,it,expect,vi} from "vitest";
import type {User} from "@supabase/supabase-js";
const m=vi.hoisted(()=>({tasks:["acs.visita.agendar"],calls:[] as string[]}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc:async(n:string)=>{m.calls.push(n);if(n==="health_acs_field_context")return {data:[{assignment_id:"a",microarea_id:"m",municipality_id:"t",municipio_id:"c",map_version_id:"v"}],error:null};if(n==="municipal_governance_acs_effective_tasks")return {data:m.tasks,error:null};return {data:[],error:null}}}}));
vi.mock("./AcsWorkDeskPage",()=>({AcsWorkDeskPage:()=> <p>Mesa direta fixture</p>}));
vi.mock("./AcsGuidedVisit",()=>({AcsGuidedVisit:({mode}:{mode:string})=><p>Jornada visita fixture {mode}</p>}));
vi.mock("./AcsRecognitionMap",()=>({AcsRecognitionMap:({initialSearch}:{initialSearch:string})=><p>Mapa fixture {initialSearch}</p>}));
vi.mock("./AcsSyncStatus",()=>({AcsSyncStatus:()=> <p>Cofre fixture</p>}));
vi.mock("@/components/procurement/central/CentralHeader",()=>({CentralHeader:()=>null}));
import {AcsModuleShell} from "./AcsModuleShell";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const user={id:"u"} as User;let box:HTMLDivElement,root:Root;
beforeEach(()=>{m.tasks=["acs.visita.agendar"];m.calls=[];Object.defineProperty(navigator,"onLine",{configurable:true,value:true});box=document.createElement("div");document.body.append(box);root=createRoot(box)});
afterEach(async()=>{await act(async()=>root.unmount());box.remove()});
const render=async(props:Partial<React.ComponentProps<typeof AcsModuleShell>>={})=>{
 await act(async()=>root.render(<AcsModuleShell user={user} onBack={()=>{}} onLogout={()=>{}} {...props}/>));
 for(let i=0;i<8;i++)await act(async()=>{await new Promise(r=>setTimeout(r,15))});
};
it("abre jornada exata após autorização sem chamar RPC de gravação",async()=>{
 await render({initialIntentId:"acs.visita.agendar",initialDestination:{kind:"acs",journey:"acs.visita.agendar"}});
 expect(box.textContent).toContain("Jornada visita fixture plan");expect(m.calls).toEqual(["health_acs_field_context","municipal_governance_acs_effective_tasks"]);
});
it("nega jornada revogada e preserva mesa direta",async()=>{
 await render({initialIntentId:"acs.visita.registrar",initialDestination:{kind:"acs",journey:"acs.visita.registrar"}});
 expect(box.textContent).toContain("Esta atividade não está disponível");expect(box.textContent).toContain("Mesa direta fixture");
});
it("encaminha endereço como filtro editável sem cadastro automático",async()=>{
 m.tasks=["acs.cadastro.familia_pessoa"];await render({initialIntentId:"acs.cadastro.familia_pessoa",initialDestination:{kind:"acs",journey:"acs.cadastro.familia_pessoa"},initialParameters:{logradouro:"Rua das Palmeiras",numero:"125"}});
 expect(box.textContent).toContain("Mapa fixture Rua das Palmeiras 125");expect(m.calls).not.toContain("health_acs_open_family_person");
});
it("sem destino MIA continua mesa de campo",async()=>{await render();expect(box.textContent).toContain("Mesa direta fixture");});
