// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {HealthAcsTerritoryWorkspace} from "./HealthAcsTerritoryWorkspace";
(globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const {rpc,confirm}=vi.hoisted(()=>({rpc:vi.fn(),confirm:vi.fn()}));
vi.mock("@/contexts/DialogContext",()=>({useDialog:()=>({confirm})}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc,from:()=>{const q:any={};for(const k of ["select","eq","order","limit"])q[k]=()=>q;q.then=(resolve:any)=>Promise.resolve({data:[],error:null}).then(resolve);return q;}}}));
let box:HTMLDivElement;let root:Root;
const props={areas:[{id:"area-a",code:"01",name:"Centro",active:true,teamId:"team-a"}],professionals:[{id:"prof-a",fullName:"Profissional Fixture",active:true}],municipalityId:"m",today:"2026-12-23",onReload:vi.fn()};
const flush=()=>act(async()=>{await Promise.resolve();await Promise.resolve()});
async function click(el:HTMLElement){await act(async()=>el.click());await flush();}
const button=(t:string)=>Array.from(box.querySelectorAll<HTMLButtonElement>("button")).find(x=>x.textContent?.includes(t))!;
beforeEach(()=>{rpc.mockReset();confirm.mockReset();confirm.mockResolvedValue(true);rpc.mockImplementation(async(name:string)=>name==="health_acs_admin_lots"?{data:{items:[{id:"lot-a",registry_code:"LOTE-01",registration_status:"PENDENTE",microarea_id:null,version:0}],total:1,offset:0,limit:100},error:null}:name==="health_acs_admin_map_page"||name==="health_acs_admin_observations"?{data:{items:[],total:0,map_version_id:null},error:null}:{data:{ok:true},error:null});box=document.createElement("div");document.body.appendChild(box);root=createRoot(box);});
afterEach(async()=>{await act(async()=>root.unmount());box.remove()});
describe("Vínculos ACS",()=>{
 it("lista lotes e não grava antes de decisão explícita",async()=>{
 await act(async()=>root.render(<HealthAcsTerritoryWorkspace {...props}/>));await flush();
 expect(box.textContent).toContain("LOTE-01");
 expect(rpc.mock.calls.map(c=>c[0]).sort()).toEqual(["health_acs_admin_lots","health_acs_admin_map_page","health_acs_admin_observations"]);
 await click(button("LOTE-01"));
 expect(button("Registrar decisão").disabled).toBe(true);
 const review=button("Registrar decisão").closest("form")!;const select=review.querySelector<HTMLSelectElement>("select")!;
 act(()=>{select.value="area-a";select.dispatchEvent(new Event("change",{bubbles:true}))});
 const text=review.querySelector("textarea")!;
 act(()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value")!.set!.call(text,"Conferido em campo");text.dispatchEvent(new Event("input",{bubbles:true}))});
 expect(button("Registrar decisão").disabled).toBe(false);
 confirm.mockResolvedValueOnce(false);
 await click(button("Registrar decisão"));expect(rpc.mock.calls.filter(c=>c[0]==="health_review_lot_area")).toHaveLength(0);
 await click(button("Registrar decisão"));
 expect(rpc.mock.calls.find(c=>c[0]==="health_review_lot_area")?.[1]).toMatchObject({p_lote:"lot-a",p_area:"area-a",p_versao:0,p_justificativa:"Conferido em campo"});
 });
 it("atribui profissional à microárea com vigência",async()=>{
 await act(async()=>root.render(<HealthAcsTerritoryWorkspace {...props}/>));await flush();
 const [prof,area]=Array.from(button("Vincular ACS").closest("form")!.querySelectorAll("select"));
 act(()=>{prof.value="prof-a";prof.dispatchEvent(new Event("change",{bubbles:true}));area.value="area-a";area.dispatchEvent(new Event("change",{bubbles:true}))});
 await click(button("Vincular ACS"));
 expect(rpc.mock.calls.find(c=>c[0]==="health_acs_assign_area")?.[1]).toEqual({p_profissional:"prof-a",p_microarea:"area-a",p_valid_from:"2026-12-23",p_valid_until:null});
 });
});
