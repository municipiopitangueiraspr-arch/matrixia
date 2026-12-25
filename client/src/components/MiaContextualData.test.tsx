// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {beforeEach,afterEach,it,expect,vi} from "vitest";
import type {MiaIntent,MiaAccess} from "@/mia/space/contracts";
import {scopeHistoryKey,filterHistory,writeHistory,readHistory,normalizeNotices,pendingFromReport,clearMiaActivityHistory} from "@/mia/space/contextualData";
import {useMiaContextualData} from "@/mia/space/useMiaContextualData";
import {MiaCommunication} from "@/mia/space/MiaCommunication";
vi.mock("@/mia/space/catalogue",()=>({isIntentAvailable:(i:MiaIntent,a:MiaAccess)=>i.requiredCapabilities.length>0&&i.requiredCapabilities.every(c=>a.capabilities.has(c))&&(a.online||i.offline)}));
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc,storage:{from:()=>({getPublicUrl:(p:string)=>({data:{publicUrl:"https://example.invalid/"+p}})})}}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const intent=(id:string,screen:string):MiaIntent=>({id,label:"Acessar "+screen,domain:"Saúde",module:"ACS",description:"",keywords:[],synonyms:[],examples:[],requiredCapabilities:[id],destination:{kind:"acs",screen},availability:"operational",offline:false,confirmation:"navigation",sensitivity:"ordinary",version:1});
const intents=[intent("acs.relatorio.consultar","reports"),intent("acs.visita.consultar","missions")];
const access:MiaAccess={online:true,capabilities:new Set(intents.map(i=>i.id))};
const fixture={id:"1",title:"Comunicado de teste",body:"Texto de teste",image_path:"notices/fixture.webp",image_alt:"Imagem de teste",sort_order:1,valid_from:"2026-01-01T00:00:00Z",valid_until:null};
const report={scope:"ACS",agenda_overdue:2,returns_open:0,search_open:0,demands_open:0};
let root:ReturnType<typeof createRoot>,el:HTMLDivElement;
beforeEach(()=>{sessionStorage.clear();rpc.mockReset();el=document.createElement("div");document.body.append(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove();vi.useRealTimers()});
it("keeps actual server order and rejects unsafe or malformed object keys",()=>{expect(normalizeNotices([{...fixture,id:"2",sort_order:2},fixture]).map(n=>n.id)).toEqual(["1","2"]);expect(()=>normalizeNotices([{...fixture,image_path:"https://example.invalid/secret"}])).toThrow();expect(()=>normalizeNotices([{...fixture,image_path:"notices/../fixture.webp"}])).toThrow()});
it("stores references only, revalidates authorization and isolates session scope",()=>{const key=scopeHistoryKey("user","mun")!;writeHistory(key,[{intentId:intents[0].id,label:"SENSITIVE TEST",visitedAt:Date.now()}]);expect(sessionStorage.getItem(key)).not.toContain("SENSITIVE TEST");expect(filterHistory(readHistory(key),intents,access)[0].label).toBe(intents[0].label);expect(filterHistory(readHistory(key),intents,{...access,capabilities:new Set()})).toEqual([]);expect(scopeHistoryKey("user",null)).toBeNull();clearMiaActivityHistory(scopeHistoryKey("other","mun"));expect(readHistory(key)).toEqual([])});
it("shows only actual positive aggregate counts and a valid navigation target",()=>{const rows=pendingFromReport(report,intents,access);expect(rows.length).toBe(1);expect(rows[0].intentId).toBe("acs.visita.consultar");expect(rows[0].detail).toContain("2");expect(()=>pendingFromReport({...report,scope:"GESTAO"},intents,access)).toThrow();expect(()=>pendingFromReport({...report,agenda_overdue:null},intents,access)).toThrow()});
it("never invokes pending source without explicit report grant; terminal notice timeout",async()=>{
 vi.useFakeTimers();rpc.mockImplementation(()=>new Promise(()=>{}));function Test(){const x=useMiaContextualData({userId:"u",municipalityKey:"m",access:{online:true,capabilities:new Set()},intents});return <>{x.notices.status}/{x.pending.status}</>}
 await act(async()=>root.render(<Test/>));expect(el.textContent).toContain("loading/unsupported");expect(rpc.mock.calls.map(x=>x[0])).toEqual(["municipal_governance_list_active_internal_notices"]);
 await act(async()=>vi.advanceTimersByTime(4000));expect(el.textContent).toBe("unavailable/unsupported");
});
it("uses real RPCs, renders notices without waiting on image, and never fabricates read states",async()=>{
 rpc.mockImplementation((name:string)=>Promise.resolve({data:name==="health_acs_reports"?report:[fixture],error:null}));
 function Test(){const d=useMiaContextualData({userId:"u",municipalityKey:"m",access,intents});return <><MiaCommunication notices={d.notices} onRefresh={d.refresh}/><p>{d.pending.rows[0]?.label}</p></>}
 await act(async()=>root.render(<Test/>));expect(el.textContent).toContain("Comunicado de teste");expect(el.textContent).toContain("Visitas e retornos em atraso");expect(el.querySelector("img")?.getAttribute("loading")).toBe("lazy");expect(el.textContent).not.toContain("Leitura obrigatória");expect(rpc.mock.calls.map(x=>x[0])).toContain("health_acs_reports");
});
it("ignores late notices after switching the authenticated scope and hides stored history",async()=>{
 let resolveOld:(value:unknown)=>void=()=>{};
 rpc.mockImplementationOnce(()=>new Promise(r=>{resolveOld=r})).mockResolvedValue({data:[],error:null});
 function Test({user}:{user:string}){
  const data=useMiaContextualData({userId:user,municipalityKey:"m",access:{...access,capabilities:new Set()},intents});
  return <><MiaCommunication notices={data.notices} onRefresh={data.refresh}/><p>Histórico: {data.history.length}</p></>
 }
 await act(async()=>root.render(<Test user="old"/>));expect(el.textContent).toContain("Consultando");
 await act(async()=>root.render(<Test user="new"/>));expect(el.textContent).toContain("Nenhum comunicado vigente");
 await act(async()=>resolveOld({data:[fixture],error:null}));expect(el.textContent).not.toContain("Comunicado de teste");expect(el.textContent).toContain("Histórico: 0");
});
