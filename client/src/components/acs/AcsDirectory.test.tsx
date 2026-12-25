// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsGovernanceProvider} from "./AcsGovernanceContext";
import {acsGovernanceCatalog} from "@/lib/acsGovernanceCatalog";
import {AcsDirectory} from "./AcsReportsPanel";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
vi.mock("./AcsHouseholdPanel",()=>({AcsHouseholdPanel:({lot,building}:any)=><div>household:{lot}:{building}</div>}));
vi.mock("./AcsFamilyPanel",()=>({AcsFamilyPanel:({household,onlyFamily}:any)=><div>family:{household}:{onlyFamily}</div>}));
vi.mock("./AcsEsusComplement",()=>({EsusComplementEntry:({id,kind}:any)=><div>esus:{kind}:{id}</div>}));
vi.mock("./AcsContactPanel",()=>({AcsContactHub:({subject}:any)=><div>contact:{subject.kind}:{subject.id}</div>}));
vi.mock("./HealthDemandPanel",()=>({DemandEntry:({person}:any)=><div>demand:{person}</div>}));
vi.mock("./AcsFollowupPanel",()=>({AcsFollowupPanel:({person}:any)=><div>follow:{person}</div>}));
vi.mock("./AcsSearchPanel",()=>({AcsSearchPanel:({person}:any)=><div>search:{person}</div>}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:ReturnType<typeof createRoot>;
const person={id:"p",household_id:"h",lot_id:"l",building_id:"b",family_id:"f",member_id:"m",registry_code:"L1",label:"Pessoa sintética",context:"F1"};
function response(item:unknown){rpc.mockResolvedValue({data:{items:[item],total:1,offset:0,limit:25,map_version_id:"map"},error:null})}
const button=(text:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent===text)!;
async function mount(kind:"PESSOA"|"FAMILIA"|"DOMICILIO",item:unknown){response(item);const onFamilyJourney=vi.fn();await act(async()=>root.render(<AcsGovernanceProvider tasks={acsGovernanceCatalog.map(t=>t.id)}><AcsDirectory kind={kind} onFamilyJourney={onFamilyJourney} onNew={vi.fn()} onUpdate={vi.fn()} onMap={vi.fn()}/></AcsGovernanceProvider>));await act(async()=>button("Abrir cadastro vinculado").click());return onFamilyJourney}
beforeEach(()=>{rpc.mockReset();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("opens the individual selected, not the household or another family, and updates exact member",async()=>{const journey=await mount("PESSOA",person);expect(el.textContent).toContain("Cadastro individual · Pessoa sintética");expect(el.textContent).toContain("esus:PESSOA:p");expect(el.textContent).toContain("contact:PESSOA:p");expect(el.textContent).toContain("demand:p");expect(el.textContent).not.toContain("family:h");await act(async()=>button("Atualizar pessoa").click());expect(journey).toHaveBeenCalledWith({household:"h",family:"f",member:"m",flow:"PESSOA",map:"map"});await act(async()=>button("Abrir família vinculada (movimentações)").click());expect(el.textContent).toContain("family:h:f")});
it("missing linkage fails closed instead of opening family using an absent household",async()=>{await mount("PESSOA",{...person,household_id:null,family_id:null,member_id:null});expect(el.textContent).toContain("Vínculo cadastral indisponível");expect(button("Atualizar pessoa")).toBeUndefined();expect(el.textContent).not.toContain("family:");expect(el.textContent).not.toContain("demand:")});
it("routes family and household to their own panels only",async()=>{await mount("FAMILIA",{...person,id:"f"});expect(el.textContent).toContain("family:h:f");expect(el.textContent).not.toContain("Cadastro individual");await act(async()=>root.render(<AcsGovernanceProvider tasks={acsGovernanceCatalog.map(t=>t.id)}><AcsDirectory kind="DOMICILIO" onFamilyJourney={vi.fn()} onNew={vi.fn()} onUpdate={vi.fn()} onMap={vi.fn()}/></AcsGovernanceProvider>));await act(async()=>button("Abrir cadastro vinculado").click());expect(el.textContent).toContain("household:l:b")});
