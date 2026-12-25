// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot,type Root} from "react-dom/client";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {User} from "@supabase/supabase-js";
import {DialogProvider} from "@/contexts/DialogContext";
const {verify,rpc,from}=vi.hoisted(()=>({verify:vi.fn(),rpc:vi.fn(),from:vi.fn()}));
vi.mock("@/mia/space/domains/admin",()=>({verifyAdminDestination:verify}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc,from}}));
vi.mock("./CartographyAdminWorkspace",()=>({CartographyAdminWorkspace:()=> <p>Fixture: cartografia PostGIS</p>}));
import {GovernanceModule} from "./GovernanceModule";
import {IntegratedTerritoryModule} from "./IntegratedTerritoryModule";
import {TerritoryModule} from "./HealthTerritoryModule";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
let root:Root,box:HTMLDivElement;
const user:User={id:"fixture-admin",email:"admin@example.invalid",user_metadata:{name:"Fixture"},app_metadata:{},aud:"authenticated",created_at:"2026-12-25T00:00:00Z"};
const props={user,onBack:()=>{},onLogout:()=>{}};
beforeEach(()=>{
 verify.mockReset();rpc.mockReset();from.mockReset();verify.mockResolvedValue(true);
 from.mockImplementation(()=>{const q:Record<string,any>={};for(const k of ["select","order","limit","eq","is","range","in","filter"])q[k]=()=>q;q.then=(fn:(r:unknown)=>unknown)=>Promise.resolve({data:[],error:null}).then(fn);return q;});
 rpc.mockImplementation(async(name:string)=>({data:name==="health_current_municipality_id"?"fixture-health":name==="health_governance_can_manage_clinical"?false:name==="municipal_governance_get_my_context"?{status:"ready",user:{auth_user_id:user.id,first_access_pending:false},is_administrator:true,assignments:[],module_ids:[]}:[],error:null}));
 box=document.createElement("div");document.body.append(box);root=createRoot(box);
});
afterEach(async()=>{await act(async()=>root.unmount());box.remove();sessionStorage.clear();});
const render=async(component:React.ReactNode)=>{await act(async()=>root.render(<DialogProvider>{component}</DialogProvider>));for(let i=0;i<3;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))});};
it("Governança inicia convite vazio somente após verificação, sem executar gravação",async()=>{
 let finish!:(allow:boolean)=>void;verify.mockReturnValue(new Promise(r=>finish=r));
 await render(<GovernanceModule {...props} initialScreen="mesa" initialJourney="invite-user"/>);
 expect(box.textContent).toContain("Confirmando acesso administrativo");expect(rpc).not.toHaveBeenCalled();expect(from).not.toHaveBeenCalled();
 expect(verify).toHaveBeenCalledWith(user.id,{kind:"governance",screen:"mesa",journey:"invite-user"});
 await act(async()=>finish(true));for(let i=0;i<5;i++)await act(async()=>{await new Promise(r=>setTimeout(r,0))});
 expect(box.textContent).toContain("Jornada conduzida");expect(box.textContent).toMatch(/Convidar usuário/i);
 expect(rpc.mock.calls.every(c=>typeof c[0]==="string"&&(/get_my_context|list_/.test(c[0])))).toBe(true);
});
it("Território abre aba PostGIS após autorização, sem importar ou publicar",async()=>{
 await render(<IntegratedTerritoryModule {...props} initialScreen="postgis-review"/>);
 expect(verify).toHaveBeenCalledWith(user.id,{kind:"territory",screen:"postgis-review"});
 expect(box.textContent).toContain("Fixture: cartografia PostGIS");
 expect(rpc.mock.calls.every(c=>!/importar|publicar|comando/.test(String(c[0])))).toBe(true);
});
it("Saúde abre equipes após verificar acesso de gestão",async()=>{
 await render(<TerritoryModule {...props} initialScreen="teams"/>);
 expect(verify).toHaveBeenCalledWith(user.id,{kind:"health-territory",screen:"teams"});
 expect(box.querySelector('button[aria-current="page"]')?.textContent).toContain("Equipe");
});
it("as três portas recusam a navegação sem iniciar leituras administrativas",async()=>{
 verify.mockResolvedValue(false);
 for(const [key,component] of [
  ["gov",<GovernanceModule {...props} initialScreen="usuarios"/>],
  ["territory",<IntegratedTerritoryModule {...props} initialScreen="postgis-review"/>],
  ["health",<TerritoryModule {...props} initialScreen="reports"/>],
 ] as const){await render(<React.Fragment key={key}>{component}</React.Fragment>);expect(box.textContent).toContain("não está disponível");}
 expect(rpc).not.toHaveBeenCalled();expect(from).not.toHaveBeenCalled();
});
