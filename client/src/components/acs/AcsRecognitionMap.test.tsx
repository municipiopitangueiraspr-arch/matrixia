// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {AcsRecognitionMap} from "./AcsRecognitionMap";
import {fetchFieldTerritory,readFieldMapCache,writeFieldMapCache,clearFieldMapCache} from "@/lib/acsFieldTerritory";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
const context={municipality_id:"hm",municipio_id:"t",microarea_id:"area",microarea_code:"01",microarea_name:"Centro",team_name:"Equipe",establishment_name:"UBS",assignment_id:"assignment",map_version_id:"map"};
const geom={type:"Polygon" as const,coordinates:[[[0,0],[0,1],[1,1],[1,0],[0,0]]]};
const lot={id:"l",registry_code:"L01",tipo:"RESIDENCIAL",elegibilidade:"RESIDENCIAL_POTENCIAL",geometria:geom,vinculo_version:1,edificacoes:[{id:"b",uso:"REVISAR",geometria:geom},{id:"b2",uso:"REVISAR",geometria:null}],etapa1:"NAO_AVALIADO",etapa2:"NAO_AVALIADO"};
let box:HTMLDivElement;let root:Root;
const online=(value:boolean)=>Object.defineProperty(navigator,"onLine",{configurable:true,value});
const flush=()=>act(async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();});
beforeEach(()=>{online(true);sessionStorage.clear();rpc.mockReset();rpc.mockImplementation(async(name:string)=>name==="health_acs_field_context"?{data:[context],error:null}:name==="health_acs_observations"?{data:[],error:null}:{data:{items:[lot],total:1,offset:0,limit:50,microarea_id:"area",map_version_id:"map"},error:null});box=document.createElement("div");document.body.appendChild(box);root=createRoot(box);});
afterEach(async()=>{await act(async()=>root.unmount());box.remove();sessionStorage.clear();online(true)});
describe("Reconhecimento ACS",()=>{
 it("carrega contexto e mapa, mostra edificações sem criar cadastros",async()=>{
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.territorio.reconhecer"]}><AcsRecognitionMap userId="acs"/></AcsGovernanceProvider>));await flush();
  expect(box.textContent).toContain("01 — Centro");
  const btn=Array.from(box.querySelectorAll("button")).find(b=>b.textContent?.includes("Lote L01"))!;
  await act(async()=>btn.click());expect(box.textContent).toContain("2 edificação(ões) vinculada(s)");
  expect(rpc.mock.calls.map(c=>c[0])).toEqual(["health_acs_field_context","health_acs_field_map","health_acs_observations"]);
  const pick=Array.from(box.querySelectorAll("button")).find(b=>b.textContent?.includes("Edificação 2"))!;
  await act(async()=>pick.click());expect(box.textContent).toContain("ainda não aferidos");
 });
 it("offline só exibe cache da sessão do mesmo ACS e dentro do prazo",async()=>{
  writeFieldMapCache("other",{context,lots:[lot],fetchedAt:Date.now()});online(false);
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.territorio.reconhecer"]}><AcsRecognitionMap userId="acs"/></AcsGovernanceProvider>));await flush();
  expect(box.textContent).toContain("sem mapa autorizado válido");expect(readFieldMapCache("other")).toBeNull();expect(rpc).not.toHaveBeenCalled();
 });
 it("online denied clears cached map and refuses stale fallback",async()=>{
  writeFieldMapCache("acs",{context,lots:[lot],fetchedAt:Date.now()});rpc.mockResolvedValueOnce({data:null,error:{message:"Atribuição revogada"}});
  await act(async()=>root.render(<AcsGovernanceProvider tasks={["acs.territorio.reconhecer"]}><AcsRecognitionMap userId="acs"/></AcsGovernanceProvider>));await flush();
  expect(box.textContent).toContain("Atribuição revogada");expect(readFieldMapCache("acs")).toBeNull();
 });
 it("não retém histórico se autorização muda; resposta concorrente anterior é descartada",async()=>{
  let pending:(value:unknown)=>void=()=>{};let indicatorCalls=0;
  rpc.mockImplementation(async(name:string)=>{
    if(name==="health_acs_field_context")return {data:[context],error:null};
    if(name==="health_acs_field_map")return {data:{items:[lot],total:1,offset:0,limit:50,microarea_id:"area",map_version_id:"map"},error:null};
    if(name==="health_acs_map_indicators"){indicatorCalls++;const response={map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:"l",visitas:indicatorCalls===1?{realized:99,planned:0}:{planned:2,overdue:1}}]};
      if(indicatorCalls===1)return new Promise(resolve=>{pending=resolve;});return {data:response,error:null};}
    return {data:[],error:null};
  });
  const render=async(tasks:string[])=>{await act(async()=>root.render(<AcsGovernanceProvider tasks={tasks}><AcsRecognitionMap userId="acs"/></AcsGovernanceProvider>));await flush();};
  await render(["acs.territorio.consultar","acs.visita.consultar"]);
  await render(["acs.territorio.consultar","acs.visita.registrar"]);
  await act(async()=>pending({data:{map_version_id:"map",microarea_id:"area",assignment_id:"assignment",items:[{lot_id:"l",visitas:{realized:99,planned:0}}]},error:null}));await flush();
  const btn=Array.from(box.querySelectorAll("button")).find(b=>b.textContent?.includes("Lote L01"))!;await act(async()=>btn.click());await flush();
  expect(box.textContent).toContain("Agendados: 2");expect(box.textContent).not.toContain("realizados: 99");
  await render(["acs.territorio.consultar"]);expect(box.textContent).not.toContain("Agendados: 2");expect(box.textContent).not.toContain("Situação do lote");
  expect(JSON.stringify(readFieldMapCache("acs"))).not.toContain("planned");
 });
 it("lista paginada mantém todos os lotes no mapa e revogação remove cache e tela imediatamente",async()=>{
  const many=Array.from({length:120},(_,i)=>({...lot,id:"l"+i,registry_code:"L"+String(i).padStart(3,"0"),edificacoes:[]}));
  rpc.mockImplementation(async(name:string,a:{p_offset:number;p_limit:number})=>name==="health_acs_field_context"?{data:[context],error:null}:name==="health_acs_field_map"?{data:{items:many.slice(a.p_offset,a.p_offset+a.p_limit),total:120,offset:a.p_offset,limit:a.p_limit,microarea_id:"area",map_version_id:"map",scope_revision:"same"},error:null}:{data:[],error:null});
  const render=async(tasks:string[])=>{await act(async()=>root.render(<AcsGovernanceProvider tasks={tasks}><AcsRecognitionMap userId="acs"/></AcsGovernanceProvider>));await flush();};
  await render(["acs.territorio.consultar"]);expect(box.querySelectorAll(".acs-recognition-lots li")).toHaveLength(50);expect(box.querySelectorAll("svg path")).toHaveLength(120);
  const next=Array.from(box.querySelectorAll("button")).find(b=>b.textContent==="Próximos lotes")!;await act(async()=>next.click());expect(box.textContent).toContain("51–100 de 120");expect(box.textContent).toContain("Lote L050");
  await render([]);expect(box.querySelector("svg")).toBeNull();expect(readFieldMapCache("acs")).toBeNull();expect(box.textContent).toContain("Mapa não autorizado");
 });
 it("rejects changed version and expired cache",async()=>{
  rpc.mockImplementationOnce(async()=>({data:[context],error:null})).mockImplementationOnce(async()=>({data:{items:[lot],total:1,offset:0,map_version_id:"changed",microarea_id:"area"},error:null}));
  await expect(fetchFieldTerritory()).rejects.toThrow("mudou");
  writeFieldMapCache("acs",{context,lots:[lot],fetchedAt:Date.now()-3600001});expect(readFieldMapCache("acs")).toBeNull();
  clearFieldMapCache();
 });
});
