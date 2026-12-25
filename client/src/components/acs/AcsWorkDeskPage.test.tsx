// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AcsWorkDeskPage} from "./AcsWorkDeskPage";
const rpc=vi.hoisted(()=>vi.fn());vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let el:HTMLDivElement,root:Root;
const base={context:{microarea_name:"Área sintética",microarea_code:"01",map_version_id:"map"},online:true,busy:false,summaries:[],movements:[],familyMoves:[],notices:[],onNavigate:vi.fn(),onStartJourney:vi.fn(),onResume:vi.fn()};
beforeEach(()=>{rpc.mockReset();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)});
afterEach(async()=>{await act(async()=>root.unmount());el.remove()});
it("não consulta agenda, pessoas ou relatório quando só há permissão de agendar",async()=>{
 await act(async()=>root.render(<AcsWorkDeskPage {...base} tasks={["acs.visita.agendar"]}/>));
 expect(rpc).not.toHaveBeenCalled();expect(el.textContent).toContain("Agendar visita");expect(el.textContent).not.toContain("Resumo da produção");
});
it("exibe primeira página com sinal de mais registros e não apresenta erro como zero",async()=>{
 rpc.mockImplementation(async(_name:string,args:any)=>args.p_filter==="ATRASADO"?{error:{code:"network"}}:{data:Array.from({length:101},(_,i)=>({id:String(i),kind:"VISITA",label:"Sintética",due_date:"2026-01-01"})),error:null});
 await act(async()=>root.render(<AcsWorkDeskPage {...base} tasks={["acs.visita.consultar"]}/>));
 expect(el.textContent).toContain("100+");expect(el.textContent).toContain("Indisponível");expect(el.textContent).toContain("Algumas consultas não foram confirmadas");
 expect(rpc.mock.calls.map(c=>c[0])).toEqual(["health_acs_agenda","health_acs_agenda","health_acs_agenda"]);
});
it("consulta produção apenas com autorização e preserva zero legítimo",async()=>{
 rpc.mockResolvedValue({data:{visits_realized:0,contacts:0,households:2},error:null});
 await act(async()=>root.render(<AcsWorkDeskPage {...base} tasks={["acs.relatorio.consultar"]}/>));
 expect(rpc).toHaveBeenCalledWith("health_acs_reports",expect.objectContaining({p_manage:false}));
 expect(el.textContent).toContain("Visitas presenciais realizadas");expect(el.textContent).toContain("Domicílios canônicos (posição atual)");expect(el.textContent).toContain("não são produção oficial");
});
