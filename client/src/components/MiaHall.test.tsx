// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import Home from "../pages/Home";
import { DialogProvider } from "../contexts/DialogContext";
import { HALL_MEDIA_TIMEOUT_MS } from "../mia/prepareHall";

const fake = vi.hoisted(() => ({
  rpc: vi.fn(), signIn: vi.fn(), listen: vi.fn(), session: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: fake.session,
      onAuthStateChange: fake.listen,
      signInWithPassword: fake.signIn,
    },
    rpc: fake.rpc,
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: path } }) }) },
  },
}));

type Resolver = (value: any) => void;
const user = { id: "teste", email: "teste@example.invalid" };
const items = [1, 2].map(n => ({
  id: String(n), title: "Cartaz " + n, image_path: "/cartaz" + n, image_alt: "Informativo " + n,
}));
let el: HTMLDivElement, root: ReturnType<typeof createRoot>;
let notify: (event: string, session: any) => void;
let modules: Resolver, notices: Resolver;
const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const waiting = () => expect(el.querySelector(".mia-wait")).toBeTruthy();
const revealed = () => expect(el.querySelector(".mia-wait")).toBeNull();
const shell = () => el.querySelector(".dashboard-shell");
const waitModules = () => act(async () => modules({ data: { status: "ready", is_administrator: true, assignments: [] } }));
const waitNotices = (data: any = items) => act(async () => notices({ data }));
async function mount() {
  await act(async () => root.render(<DialogProvider><Home /></DialogProvider>));
}
async function signIn() {
  await act(async () => el.querySelector("form")!.dispatchEvent(new Event("submit",{ bubbles: true, cancelable: true })));
}
function loadImage(image: HTMLImageElement, decode = async () => {}) {
  Object.defineProperty(image, "naturalWidth", { value: 800, configurable: true });
  Object.defineProperty(image, "complete", { value: true, configurable: true });
  image.decode = decode;
  image.dispatchEvent(new Event("load"));
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({toFake: ["setTimeout","clearTimeout","performance","requestAnimationFrame","cancelAnimationFrame"]});
  fake.session.mockResolvedValue({ data: { session: null } });
  fake.listen.mockImplementation(cb => { notify=cb; return {data:{subscription:{unsubscribe(){}}}}; });
  fake.signIn.mockImplementation(async () => { notify("SIGNED_IN",{user}); return {error:null}; });
  fake.rpc.mockImplementation(async name => {
    if(name==="municipal_governance_first_access_status") return {data:{status:"LIBERADO"}};
    if(name==="municipal_governance_get_my_context") return new Promise(r=>{modules=r});
    if(name==="municipal_governance_list_active_internal_notices") return new Promise(r=>{notices=r});
    return {data:false};
  });
  el=document.createElement("div"); document.body.append(el); root=createRoot(el);
});
afterEach(() => {
  act(()=>root.unmount()); el.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks();
});
it("mantém a MIA durante autenticação, módulos e decodificação do último cartaz, sem alterar o primeiro cartaz", async () => {
  await mount();
  let auth!: Resolver;
  fake.signIn.mockImplementationOnce(()=>new Promise(r=>{auth=r}));
  await signIn();
  await tick(4100); waiting(); expect(shell()).toBeNull();
  await act(async()=>{notify("SIGNED_IN",{user});auth({error:null});});
  await tick(3500); waiting(); expect(shell()).toBeNull();
  await waitModules(); await tick(300); waiting();
  expect(shell()?.closest("[inert]")).toBeTruthy();
  await waitNotices();
  const imgs=Array.from(el.querySelectorAll<HTMLImageElement>(".institutional-carousel img"));
  expect(imgs.length).toBe(2);
  let release!: () => void;
  await act(async()=>loadImage(imgs[0]));
  await act(async()=>loadImage(imgs[1], ()=>new Promise(r=>{release=r})));
  await tick(5300); waiting();
  await act(async()=>release());
  await tick(50); await tick(2);
  revealed(); expect(shell()?.closest("[inert]")).toBeNull();
  expect(el.querySelector(".institutional-carousel h1")?.textContent).toBe("Cartaz 1");
  expect(el.querySelectorAll(".institutional-carousel img")).toHaveLength(2);
});
it("mantém pelo menos 2,4 segundos mesmo com Hall sem cartazes", async () => {
  await mount(); await signIn(); await waitModules(); await waitNotices([]);
  await tick(2399); waiting();
  await tick(2); revealed();
  expect(el.textContent).toContain("Nenhum informativo está vigente");
  expect(document.activeElement).toBe(el.querySelector(".dashboard-main"));
});
it("falha de listagem mostra o Hall com aviso e opção de tentar novamente", async () => {
  await mount(); await signIn(); await waitModules();
  await act(async()=>notices({error:{message:"falha sintética"}}));
  await tick(2500); await tick(50); await tick(2); revealed();
  expect(el.textContent).toContain("Informativos indisponíveis");
  await act(async()=>el.querySelector<HTMLButtonElement>(".institutional-carousel-retry")!.click());
  await waitNotices([]);
  expect(el.textContent).toContain("Nenhum informativo está vigente");
  revealed();
});
it("listagem sem resposta tem limite e não aceita resultado atrasado", async () => {
  await mount(); await signIn(); await waitModules();
  const late=notices;
  await tick(HALL_MEDIA_TIMEOUT_MS+100); await tick(50); await tick(2); revealed();
  expect(el.textContent).toContain("Informativos indisponíveis");
  await act(async()=>late({data:items}));
  expect(el.querySelectorAll(".institutional-carousel img")).toHaveLength(0);
  expect(el.textContent).toContain("Informativos indisponíveis");
});
it("cartaz lento e avatar quebrado recebem fallback antes de liberar o primeiro cartaz válido", async () => {
  fake.signIn.mockImplementationOnce(async()=>{notify("SIGNED_IN",{user:{...user,user_metadata:{avatar_url:"/avatar"}}});return {error:null}});
  await mount(); await signIn(); await waitModules(); await waitNotices();
  const imgs=Array.from(el.querySelectorAll<HTMLImageElement>(".institutional-carousel img"));
  const avatar=el.querySelector<HTMLImageElement>("[data-mia-avatar]")!;
  await act(async()=>{loadImage(imgs[0]);avatar.dispatchEvent(new Event("error"));});
  await tick(3000); waiting();
  await tick(HALL_MEDIA_TIMEOUT_MS-3000+100); await tick(50); await tick(2); revealed();
  expect(el.querySelector(".user-avatar--initials")).toBeTruthy();
  expect(el.querySelectorAll(".institutional-carousel img")).toHaveLength(1);
  await act(async()=>el.querySelector<HTMLButtonElement>(".institutional-carousel-arrow--next")!.click());
  expect(el.textContent).toContain("Imagem indisponível. Informativo 2");
});
it("credencial incorreta remove a MIA e permite corrigir os campos", async () => {
  fake.signIn.mockResolvedValueOnce({error:{message:"invalid"}});
  await mount(); await signIn(); revealed();
  expect(shell()).toBeNull();
  expect(el.querySelector("[role=alert]")?.textContent).toContain("Confira o e-mail e a senha");
  expect(el.querySelector("form input")?.closest("[inert]")).toBeNull();
});
it("permissões ainda não respondidas nunca liberam o Hall pelo tempo de espera", async () => {
  await mount(); await signIn();
  await tick(HALL_MEDIA_TIMEOUT_MS+3000); waiting(); expect(shell()).toBeNull();
  expect(el.textContent).toContain("A conexão está demorando");
  await act(async()=>modules({error:{message:"sem acesso"}}));
  await tick(50); revealed(); expect(shell()).toBeNull();
  expect(el.textContent).toContain("Não foi possível confirmar os módulos liberados");
});
it("sessão revogada durante a entrada cancela a MIA e ignora a consulta atrasada", async () => {
  await mount(); await signIn(); waiting();
  const late=modules;
  await act(async()=>notify("SIGNED_OUT",null)); revealed(); expect(shell()).toBeNull();
  await act(async()=>late({data:{status:"ready",is_administrator:true,assignments:[]}}));
  await tick(3000); expect(shell()).toBeNull();
  expect(el.querySelector(".mia-access")).toBeTruthy();
});
it("getSession inicial atrasado não desfaz um login que já foi validado", async () => {
  let late!:Resolver;
  fake.session.mockImplementationOnce(()=>new Promise(r=>{late=r}));
  await mount(); await signIn();
  await waitModules(); await waitNotices([]);
  await act(async()=>late({data:{session:null}}));
  await tick(2500); await tick(50); await tick(2); revealed(); expect(shell()).toBeTruthy();
});
