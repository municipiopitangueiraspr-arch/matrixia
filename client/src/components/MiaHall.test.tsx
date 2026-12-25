// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import Home from "../pages/Home";
import {DialogProvider} from "../contexts/DialogContext";
import "../mia/space/MiaSpace";
import "../mia/space/access";

const fake=vi.hoisted(()=>({rpc:vi.fn(),signIn:vi.fn(),listen:vi.fn(),session:vi.fn(),grants:vi.fn()}));
vi.mock("@/lib/supabase",()=>({isSupabaseConfigured:true,supabase:{
 auth:{getSession:fake.session,onAuthStateChange:fake.listen,signInWithPassword:fake.signIn,getUser:async()=>({data:{user:{id:"teste"}}}),signOut:async()=>({error:null})},
 rpc:fake.rpc,storage:{from:()=>({getPublicUrl:(path:string)=>({data:{publicUrl:"https://fixture.invalid/"+path}})})}
}}));
vi.mock("@/mia/space/domains/admin",async importOriginal=>({...await importOriginal<typeof import("@/mia/space/domains/admin")>(),loadAdminCapabilities:fake.grants}));
vi.mock("@/mia/space/domains/operations",async importOriginal=>({...await importOriginal<typeof import("@/mia/space/domains/operations")>(),loadOperationsCapabilities:async()=>[]}));
vi.mock("@/mia/space/domains/acs",async importOriginal=>({...await importOriginal<typeof import("@/mia/space/domains/acs")>(),loadAcsCapabilities:async()=>[]}));
vi.mock("@/mia/space/MiaDestinationView",()=>({MiaDestinationView:({intent,onBack}:any)=><section data-fixture-destination={intent.id}><h1>{intent.label}</h1><input aria-label="Rascunho local"/><button onClick={onBack}>Voltar da atividade</button></section>}));
type Resolver=(x:any)=>void;
const user={id:"teste",email:"teste@example.invalid",user_metadata:{name:"Usuário sintético"}};
const municipalKey="00000000-0000-4000-8000-000000000001";
const goodContext={status:"ready",is_administrator:true,user:{id:10,auth_user_id:"teste",first_access_pending:false},assignments:[{role_id:"SYSTEM_ADMIN",module_ids:[]}],module_ids:[]};
const items=[1,2].map(n=>({id:String(n),title:"Cartaz "+n,image_path:"notices/cartaz"+n+".png",image_alt:"Informativo "+n,body:"Comunicado sintético",sort_order:n,valid_from:"2026-01-01T00:00:00Z",valid_until:null}));
let el:HTMLDivElement,root:ReturnType<typeof createRoot>,notify:(event:string,session:any)=>void;
let modules:Resolver,notices:Resolver; let firstContext:boolean;
const tick=async(ms:number)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)});};
const flush=async()=>{for(let i=0;i<4;i++)await tick(25)};
const waiting=()=>expect(el.querySelector(".mia-wait")).toBeTruthy();
const revealed=()=>expect(el.querySelector(".mia-wait")).toBeNull();
const space=()=>el.querySelector(".mia-space");
const waitModules=()=>act(async()=>modules({data:goodContext}));
const waitNotices=(data:any=items)=>act(async()=>notices({data}));
async function mount(){await act(async()=>root.render(<DialogProvider><Home/></DialogProvider>))}
async function signIn(){await act(async()=>el.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));await flush()}
function button(label:string){return Array.from(el.querySelectorAll<HTMLButtonElement>("button")).find(b=>b.getAttribute("aria-label")===label||b.textContent?.trim()===label)!}
async function openCommunication(){await act(async()=>button("Comunicados institucionais").click());}
async function awaitSpace(){await act(async()=>{await import("../mia/space/MiaSpace");await import("../mia/space/access")});await flush();expect(space()).toBeTruthy();}
async function finishEntry(data:any=items){await waitModules();await awaitSpace();await waitNotices(data);await tick(2500);await flush();revealed();}
beforeEach(()=>{
 vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
 vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance","requestAnimationFrame","cancelAnimationFrame"]});
 Object.defineProperty(HTMLDialogElement.prototype,"showModal",{configurable:true,value:function(){this.open=true}});
 Object.defineProperty(HTMLDialogElement.prototype,"close",{configurable:true,value:function(){this.open=false}});
 sessionStorage.clear();
 fake.session.mockResolvedValue({data:{session:null}});fake.listen.mockImplementation(cb=>{notify=cb;return {data:{subscription:{unsubscribe(){}}}}});
 fake.signIn.mockImplementation(async()=>{notify("SIGNED_IN",{user});return {error:null}});
 fake.grants.mockResolvedValue(["mia.admin.governance","mia.legacy"]);
 firstContext=true;
 fake.rpc.mockImplementation(async(name:string)=>{
   if(name==="municipal_governance_first_access_status")return {data:{status:"LIBERADO"}};
   if(name==="municipal_governance_get_my_context"){if(firstContext){firstContext=false;return new Promise(r=>{modules=r})}return {data:goodContext};}
   if(name==="health_current_municipality_id")return {data:municipalKey};
   if(name==="municipal_governance_list_active_internal_notices")return new Promise(r=>{notices=r});
   return {data:false};
 });
 el=document.createElement("div");document.body.append(el);root=createRoot(el);
});
afterEach(()=>{act(()=>root.unmount());el.remove();vi.useRealTimers();vi.unstubAllGlobals();vi.resetAllMocks()});
it("uma única MIA prepara autenticação, módulos e metadados; cartazes fechados não bloqueiam",async()=>{
 await mount();let auth!:Resolver;fake.signIn.mockImplementationOnce(()=>new Promise(r=>{auth=r}));
 await signIn();await tick(4100);waiting();expect(space()).toBeNull();
 await act(async()=>{notify("SIGNED_IN",{user});auth({error:null})});await tick(3500);waiting();expect(space()).toBeNull();
 await waitModules();await awaitSpace();waiting();expect(space()?.closest("[inert]")).toBeTruthy();expect(el.querySelector(".dashboard-shell")).toBeNull();
 expect(el.querySelectorAll(".mia-communication img")).toHaveLength(0);
 await waitNotices();await flush();revealed();expect(space()?.closest("[inert]")).toBeNull();
 expect(el.querySelectorAll(".mia-communication img")).toHaveLength(0);
 await openCommunication();expect(el.querySelectorAll(".mia-communication img")).toHaveLength(2);
 expect(el.textContent).toContain("Cartaz 1");
});
it("entrada rápida sem comunicados mantém mínimo de 2,4 s",async()=>{
 await mount();await signIn();await waitModules();await awaitSpace();await waitNotices([]);
 await tick(1800);waiting();
 await tick(600);await flush();revealed();
 await openCommunication();expect(el.textContent).toContain("Nenhum comunicado vigente");
});
it("erro de comunicação opcional libera Espaço com aviso e nova tentativa",async()=>{
 await mount();await signIn();await waitModules();await awaitSpace();await act(async()=>notices({error:{message:"falha sintética"}}));await tick(2500);await flush();revealed();
 await openCommunication();expect(el.textContent).toContain("Não foi possível consultar os comunicados");
 await act(async()=>button("Atualizar comunicados").click());await waitNotices([]);expect(el.textContent).toContain("Nenhum comunicado vigente");
});
it("listagem lenta expira sem reaparecer atrasada",async()=>{
 await mount();await signIn();await waitModules();await awaitSpace();const late=notices;
 await tick(3600);await flush();revealed();await openCommunication();expect(el.textContent).toContain("Não foi possível consultar");
 await act(async()=>late({data:items}));expect(el.querySelectorAll(".mia-communication img")).toHaveLength(0);
});
it("credencial incorreta remove MIA e não expõe o Espaço",async()=>{
 fake.signIn.mockResolvedValueOnce({error:{message:"invalid"}});await mount();await signIn();revealed();expect(space()).toBeNull();expect(el.querySelector("[role=alert]")?.textContent).toContain("Confira o e-mail e a senha");
});
it("permissão pendente jamais é liberada por tempo; erro de contexto permanece bloqueado",async()=>{
 await mount();await signIn();await tick(18000);waiting();expect(space()).toBeNull();expect(el.textContent).toContain("A conexão está demorando");
 await act(async()=>modules({error:{message:"sem acesso"}}));await flush();revealed();expect(space()).toBeNull();expect(el.textContent).toContain("Não foi possível confirmar os módulos liberados");
});
it("logout durante a entrada cancela a MIA e ignora contexto atrasado",async()=>{
 await mount();await signIn();const late=modules;await act(async()=>notify("SIGNED_OUT",null));revealed();
 await act(async()=>late({data:goodContext}));await tick(3000);expect(space()).toBeNull();expect(el.querySelector(".mia-access")).toBeTruthy();
});
it("getSession inicial atrasado não desfaz login já confirmado",async()=>{
 let late!:Resolver;fake.session.mockImplementationOnce(()=>new Promise(r=>{late=r}));await mount();await signIn();await waitModules();await awaitSpace();await waitNotices([]);
 await act(async()=>late({data:{session:null}}));await tick(2500);await flush();revealed();expect(space()).toBeTruthy();
});
it("abrir uma área, voltar ao Espaço e retomar a mesma instância preserva campos locais",async()=>{
 await mount();await signIn();await finishEntry([]);
 await act(async()=>button("Minhas atividades").click());
 const activity=Array.from(el.querySelectorAll<HTMLButtonElement>(".mia-activity-item")).find(b=>b.textContent?.includes("Governança"))!;
 expect(activity).toBeTruthy();await act(async()=>activity.click());await flush();
 const area=el.querySelector("[data-fixture-destination]");expect(area).toBeTruthy();
 const draft=el.querySelector<HTMLInputElement>('[aria-label="Rascunho local"]')!;draft.value="não descartar";
 await act(async()=>button("Voltar da atividade").click());await awaitSpace();const resume=el.querySelector<HTMLButtonElement>(".mia-resume")!;expect(resume).toBeTruthy();
 await act(async()=>resume.click());await flush();
 expect(el.querySelector("[data-fixture-destination]")).toBe(area);expect(draft.value).toBe("não descartar");
});
it("revogação no servidor entre escolha e abertura impede navegação",async()=>{
 await mount();await signIn();await finishEntry([]);fake.grants.mockResolvedValue([]);
 await act(async()=>button("Minhas atividades").click());
 const activity=el.querySelector<HTMLButtonElement>(".mia-activity-item")!;expect(activity).toBeTruthy();
 await act(async()=>activity.click());await flush();
 expect(el.querySelector("[data-fixture-destination]")).toBeNull();expect(space()).toBeTruthy();
 expect(el.textContent).toContain("Não consegui abrir");
});
