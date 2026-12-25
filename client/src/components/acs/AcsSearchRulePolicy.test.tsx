// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {SearchRuleManager} from "./AcsSearchPanel";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
vi.mock("./AcsJourneySubject",()=>({AcsJourneySubject:()=>null}));
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const service={id:"s1",code:"ODONTO",revision:2,label:"Odontologia",description:"Avaliação de atendimento",team_id:"t1",recipient_role:"NURSE",active:true,priority:2,has_destination:true};
const rule={id:"r1",code:"FALTA_ODONTO",revision:1,service_id:"s1",category:"FALTA",source_contract:"matrixia.demanda.falta.v1",return_days:2,active:true,service_current:false};
const categories=[{code:"FALTA",label:"Não comparecimento",question:"Compareceu?"},{code:"DIABETES",label:"Diabetes",question:"Acompanhamento relatado?"}];
function button(name:string){return Array.from(el.querySelectorAll("button")).find(b=>b.textContent===name)!;}
async function choose(sel:HTMLSelectElement,value:string){await act(async()=>{sel.value=value;sel.dispatchEvent(new Event("change",{bubbles:true}))});}
beforeEach(()=>{
 rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});
 rpc.mockImplementation(async(name:string)=>({data:name==="health_services"?[service]:name==="health_search_catalog"?{categories,rules:[rule],automation:{GERADA:1,SEM_REGRA:2,REGRA_DESATUALIZADA:1}}:{id:"r1",revision:2},error:null}));
 el=document.createElement("div");document.body.appendChild(el);root=createRoot(el);
});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("shows actual automation results and edits a versioned rule from catalogue",async()=>{
 await act(async()=>root.render(<SearchRuleManager/>));
 expect(el.textContent).toContain("1 geraram busca nova");
 expect(el.textContent).toContain("2 sem regra");
 expect(el.textContent).toContain("Revisar após alteração do serviço");
 await act(async()=>button("Editar").click());
 const source=Array.from(el.querySelectorAll("select")).find(s=>Array.from(s.options).some(o=>o.value==="matrixia.demanda.falta.v1"))!;
 const category=Array.from(el.querySelectorAll("select")).find(s=>Array.from(s.options).some(o=>o.value==="DIABETES"))!;
 expect(source.value).toBe("matrixia.demanda.falta.v1");expect(category.disabled).toBe(true);
 await choose(source,"matrixia.diabetes.pendencia.v1");
 expect(category.value).toBe("DIABETES");
 expect(el.textContent).toContain("módulo futuro");
 await act(async()=>button("Salvar versão").click());
 expect(rpc).toHaveBeenCalledWith("health_search_rule_save",expect.objectContaining({p_id:"r1",p_expected:1,p_category:"DIABETES",p_contract:"matrixia.diabetes.pendencia.v1"}));
});
