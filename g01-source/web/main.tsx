import {miaChat,miaChatStatus} from "./mia-chat-api";
import "./mia-conversation.css";
import {useUbsWorkAttention,type WorkStart} from "./useUbsWorkAttention";
import {useFieldAttention} from "./useFieldAttention";
import {TransactionNotice} from "./TransactionNotice";
import {healthSetupAction} from "./Desk";
import {healthReportAction} from "./Desk";
import type {VisaRole} from "./SanitaryWorkspace";
import {visaActions} from "./Desk";
import type {EpiRole} from "./EpiWorkspace";
import {epiActions} from "./Desk";
import {aceActions} from "./Desk";
import { PrivateG03Desk } from "./PrivateG03Desk";
import { adminJourneys, administrativeActions, AdminJourneysPanel, type JourneyId } from "./AdminJourneys";
import { MatrixHeader } from "./MatrixHeader";
import { ProfileView, contextKey, type PersonalProfile } from "./Profile";
import { profileApi } from "./profileApi";
import { Desk, deskActions, healthFoundationActions, healthRegistryActions, acsFieldActions, acsRegistryAction, acsReviewAction, acsCareActions, healthCatalogAction, ubsActions, type Destination } from "./Desk";
import { Structure, orgActive, type Org } from "./Structure";
export { Structure } from "./Structure";
import { Accounts, newAccountListMemory, type AccountRun } from "./Accounts";
export { Accounts } from "./Accounts";
import { MiaAvatar } from "./MiaAvatar";
import { useState, useEffect, useRef, useMemo, lazy, Suspense, Component, type ReactNode, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Building2,
  Users,
  Layers,
  ChevronLeft,
} from "lucide-react";
import { api, client } from "./api";
import "./style.css";
import "./status-visual.css";
import "./workspace-desk.css";

const HealthSetupWorkspace=lazy(()=>import("./HealthSetupWorkspace").then(m=>({default:m.HealthSetupWorkspace})));
const HealthReportWorkspace=lazy(()=>import("./HealthReportWorkspace").then(m=>({default:m.HealthReportWorkspace})));
const SanitaryWorkspace=lazy(()=>import("./SanitaryWorkspace").then(m=>({default:m.SanitaryWorkspace})));
const EpiWorkspace=lazy(()=>import("./EpiWorkspace").then(m=>({default:m.EpiWorkspace})));
const AceWorkspace=lazy(()=>import("./AceWorkspace").then(m=>({default:m.AceWorkspace})));
const VaccinationCatalogWorkspace=lazy(()=>import("./VaccinationCatalogWorkspace").then(m=>({default:m.VaccinationCatalogWorkspace})));
const PharmacyWorkspace=lazy(()=>import("./PharmacyWorkspace").then(m=>({default:m.PharmacyWorkspace})));
const HealthFoundation=lazy(()=>import("./HealthFoundation").then(m=>({default:m.HealthFoundation})));
const TransportWorkspace=lazy(()=>import("./TransportWorkspace").then(m=>({default:m.TransportWorkspace})));
const RegulationWorkspace=lazy(()=>import("./RegulationWorkspace").then(m=>({default:m.RegulationWorkspace})));
const UbsWorkspace=lazy(()=>import("./UbsWorkspace").then(m=>({default:m.UbsWorkspace})));
const UbsPanel=lazy(()=>import("./UbsPanel").then(m=>({default:m.UbsPanel})));
const MiaSearchReschedule=lazy(()=>import("./MiaSearchReschedule").then(m=>({default:m.MiaSearchReschedule})));
const AcsCareWorkspace=lazy(()=>import("./AcsCareWorkspace").then(m=>({default:m.AcsCareWorkspace})));
const AcsRegistryWorkspace=lazy(()=>import("./AcsRegistryWorkspace").then(m=>({default:m.AcsRegistryWorkspace})));
const AcsWorkspace=lazy(()=>import("./AcsWorkspace").then(m=>({default:m.AcsWorkspace})));
const RegistryWorkspace=lazy(()=>import("./RegistryWorkspace").then(m=>({default:m.RegistryWorkspace})));
class JourneyRenderBoundary extends Component<{children:ReactNode;back:()=>void},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 render(){if(this.state.failed)return <section className="card" role="alert"><h1>Não foi possível carregar esta atividade.</h1><p>Volte ao Espaço MIA e tente novamente. Se persistir, atualize a página.</p><button type="button" onClick={this.props.back}>Voltar ao Espaço MIA</button></section>;return this.props.children;}
}
type Context = { state: string; name: string; admin: boolean; secs: string[];origin?:{status:string};functional_ready?:boolean;activation_revision?:string;admin_journeys?:unknown;health_foundation?:boolean;acs_field?:boolean;ace_field?:boolean;acs_registry?:boolean;acs_care?:boolean;ubs_roles?:string[] };
type User = {
  subject: string;
  name: string;
  login: string;
  active: boolean;
  provisional: boolean;
  reset_pending?: boolean;
  reset_intent?: string|null;
  reset_claim_intent?: string|null;
  origin_id?:string|null;
  origin_placement?:string|null;
  origin_sec?:string|null;
  origin_status?:"verified"|"pending_review"|"global_only"|"unlinked";
  activation_revision?:string;
};
type Link = {
  subject: string;
  id: string;
  role: string;
  sec: string;
  unit: string;
};
type Dir = {
  sections: Org[];
  departments: Org[];
  units: Org[];
  users: User[];
  roles: Link[];
  pending: User[];
};
type Layer = {
  id: string;
  label: string;
  version: string;
  total: number;
  scopes: string[];
};
type Fields = Record<string, string>;
const read = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Fields;
type Run = (op: string, data: Fields, file?: File) => Promise<boolean>;
import { Maps } from "./Maps";
import type {HealthTab} from "./HealthFoundation";
import type {TransportRole} from "./TransportWorkspace";
import type {RegRole} from "./RegulationWorkspace";
import type {UbsRole} from "./UbsWorkspace";
import type {RegistryTab} from "./RegistryWorkspace";
export { Maps } from "./Maps";
function App() {
  const [passwordConfirmed, confirmPassword] = useState(false);
  const [verifiedActor,setVerifiedActor]=useState("");
  const [deskEpoch,setDeskEpoch]=useState(0);
  const [workStart,setWorkStart]=useState<WorkStart>();
  const loginInput = useRef<HTMLInputElement>(null);
  const returnToLogin = useRef(false);
  useEffect(() => {
    if (!passwordConfirmed && returnToLogin.current) {
      returnToLogin.current = false;
      loginInput.current?.focus();
    }
  }, [passwordConfirmed]);
  const [ctx, set] = useState<Context>(),
    [dir, data] = useState<Dir | null>(null),
    [layers, maps] = useState<Layer[]>([]);
  const [mapError, setMapError] = useState(false);
  const [mapNotices,setMapNotices]=useState(0);
  const [route, go] = useState("mesa"),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [signed, mark] = useState(false);
  const catalogue=ctx?.admin&&ctx.state==="ready"?adminJourneys(ctx.admin_journeys):[];
  const selectedAdmin=route.startsWith("admin:")?catalogue.find(j=>"admin:"+j.id===route):undefined;
  const page=selectedAdmin?.group??route;
  const lock = useRef(false);
  const [toast,setToast]=useState<{kind:"success"|"info"|"error"|"warning";text:string;id:number}|null>(null);
  const notify=(kind:"success"|"info"|"error"|"warning",text:string)=>setToast({kind,text,id:Date.now()});
  useEffect(()=>{if(!toast||toast.kind==="error"||toast.kind==="warning")return;const timer=window.setTimeout(()=>setToast(null),4500);return()=>window.clearTimeout(timer)},[toast]);
  const lastRefresh=useRef(0);
  const [silent,setSilent]=useState(false);
  const [profile, setProfile] = useState<PersonalProfile|null>(null);
  const [profileError, setProfileError] = useState("");
  const [selection, selectContext] = useState("");
  async function refreshProfile() {
    try { const p=await profileApi(); setProfile(p); setProfileError(""); selectContext(old=>p.contexts.some(c=>contextKey(c)===old)?old:(p.contexts[0]?contextKey(p.contexts[0]):"")); }
    catch(e) { setProfile(null); setProfileError(e instanceof Error?e.message:"Perfil indisponível."); selectContext(""); }
  }
  async function refresh() {
    const c: Context = await api("context");
    set(c);
    if (c.state !== "ready") {
      data(null);
      maps([]);setMapNotices(0);
      setProfile(null); selectContext(""); setProfileError("");
      return c;
    }
    const [d, l] = await Promise.all([
      c.admin ? api("directory") : null,
      api("layers").catch(()=>null),
    ]);
    data(d);
    setMapError(l===null); maps(l??[]);
    if(!c.admin){try{const n=await api("map_notices");setMapNotices(Array.isArray(n)?n.length:0);}catch{setMapNotices(0);}}else setMapNotices(0);
    await refreshProfile();
    lastRefresh.current=Date.now();
    return c;
  }
  function clear() {
    set(undefined);
    data(null);
    maps([]);setMapNotices(0);
    setProfile(null); selectContext(""); setProfileError("");
    go("mesa");
  }
  async function work(fn: () => Promise<unknown>, quiet=false) {
    if (lock.current) return false;
    lock.current = true;
    wait(true);
    setSilent(quiet);
    say("");
    try {
      await fn();
      return true;
    } catch (e) {
      clear();
      say(
        e instanceof Error && e.message !== "Failed to fetch"
          ? e.message
          : "Conexão indisponível. Confira o registro antes de repetir.",
      );
      return false;
    } finally {
      wait(false);
      setSilent(false);
      lock.current = false;
    }
  }
  const run: Run = (op, b, file) =>
    work(async () => {
      await api(op, b, file);
      await refresh();
      notify("success","Alteração confirmada pelo servidor.");
    });
  const runAccount:AccountRun=async(op,b)=>{
    if(lock.current)return {status:"unknown"};
    lock.current=true;wait(true);say("");setToast(null);
    try{
      let receipt;
      try{receipt=await api(op,b)}
      catch(e){
        // An error can occur after provider creation or after municipal commit.
        // Re-read once. Never resend the mutation automatically.
        try{await refresh()}catch{clear()}
        const explanation=e instanceof Error&&e.message!=="Failed to fetch"?e.message.slice(0,240):"";
        notify("warning","Não foi possível confirmar a operação."+(explanation?" "+explanation:"")+" Confira a lista antes de repetir.");
        return {status:"unknown"};
      }
      if(receipt?.needsPassword===true&&op==="resume_enrollment")return {status:"password_required",login:receipt.login};
      const create=op==="create"||op==="resume_enrollment";
      const valid=create?typeof receipt?.login==="string"&&receipt.login.length>0&&typeof receipt?.subject==="string":receipt?.ok===true;
      if(!valid){try{await refresh()}catch{clear()}notify("warning","O servidor não retornou um comprovante válido. Confira a lista.");return {status:"unknown"}}
      const result={login:create?receipt.login:undefined,providerCreated:create?receipt.providerCreated===true:undefined,alreadyConfirmed:receipt.alreadyConfirmed===true};
      try{await refresh();notify("success",op==="account_password_reset"&&result.alreadyConfirmed?"Redefinição já confirmada anteriormente. Nenhuma nova senha foi aplicada.":"Alteração confirmada pelo servidor.");return {status:"confirmed",...result}}
      catch{clear();notify("warning","Alteração confirmada, mas a lista não atualizou. Consulte novamente; não repita a gravação.");return {status:"confirmed_stale",...result}}
    }finally{wait(false);lock.current=false}
  };
  const runStructure:Run=async(op,b)=>{
    if(lock.current)return false;
    lock.current=true;wait(true);say("");setToast(null);
    let committed=false;
    try{
      await api(op,b);committed=true;
      await refresh();
      const label=op==="section"?"Secretaria cadastrada":op==="department"?"Departamento cadastrado":op==="unit"?"Unidade cadastrada":op==="structure_edit"?"Cadastro atualizado":b.active==="yes"?"Estrutura reativada":"Estrutura desativada";
      notify("success",label+" com sucesso.");
      return true;
    }catch(e){
      if(committed){notify("warning","Alteração confirmada, mas a lista não atualizou. Atualize o ambiente antes de repetir.");return true;}
      const message=e instanceof Error?e.message:"Não foi possível concluir o cadastro.";
      notify(/já existe|duplicad|não é possível desativar/i.test(message)?"warning":"error",message);
      return false;
    }finally{wait(false);lock.current=false}
  };
  async function exit() {
    clear();
    setToast(null);
    setVerifiedActor("");mark(false);
    if (client) await client.auth.signOut({ scope: "local" });
  }
  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      b = read(form);
    form.reset();
    void work(async () => {
      if (!client) throw Error("O projeto ainda não foi configurado.");
      const login = b.login.trim().toLowerCase();
      const r = await client.auth.signInWithPassword({
        email: login.includes("@")
          ? login
          : login + "@usuarios.matrixia.invalid",
        password: b.password,
      });
      if (r.error || !r.data.session)
        throw Error(
          "Não foi possível entrar. Confira o login e a senha ou tente novamente.",
        );
      const v = await client.auth.getUser();
      if (
        v.error ||
        !v.data.user ||
        v.data.user.id !== r.data.user.id ||
        v.data.user.is_anonymous !== false
      ) {
        await exit();
        throw Error("A identidade não foi confirmada.");
      }
      setVerifiedActor(v.data.user.id);mark(true);
      await refresh();
    });
  };
  const ready = ctx?.state === "ready";
  const current = profile?.contexts.find(c=>contextKey(c)===selection);
  const displayName = profile?.preferred || ctx?.name || "";
  const governanceAllowed = !!ctx?.admin && (!profile || current?.role==="admin");
  const accountListMemory=useMemo(newAccountListMemory,[verifiedActor,selection,signed,ready,governanceAllowed]);
  const healthAllowed=!!ctx?.health_foundation&&(!profile||governanceAllowed||(current?.role==="secretario"&&current.sec==="saude_vigilancia_sanitaria"&&!current.unit));
  const aceAllowed=!!ctx?.ace_field&&(!profile||(current?.sec==="saude_vigilancia_sanitaria"&&["servidor","operacional"].includes(current.role)));
  const acsAllowed=!!ctx?.acs_field&&(!profile||(current?.sec==="saude_vigilancia_sanitaria"&&["servidor","operacional"].includes(current.role)));
  const acsRegistryAllowed=!!ctx?.acs_registry&&(!profile||(current?.sec==="saude_vigilancia_sanitaria"&&["servidor","operacional"].includes(current.role)));
  const acsCareAllowed=!!ctx?.acs_care&&(!profile||(current?.sec==="saude_vigilancia_sanitaria"&&["servidor","operacional"].includes(current.role)));
  const ubsRoles=(!profile||current?.sec==="saude_vigilancia_sanitaria"&&["servidor","operacional"].includes(current.role))?(ctx?.ubs_roles??[]):[];
  const fieldAttention=useFieldAttention({actor:verifiedActor,context:selection,active:signed&&ready&&page==="mesa",acs:acsAllowed,ace:aceAllowed,care:acsCareAllowed,epoch:deskEpoch});
  const ubsWork=useUbsWorkAttention({actor:verifiedActor,context:selection,active:signed&&ready&&page==="mesa",roles:ubsRoles,epoch:deskEpoch});
  function openGovernance(){ void work(async()=>{await refresh();go("gov")}) }
  function openDestination(id:Destination,start?:WorkStart){
    if(id==="profile"){openMyProfile();return;}
    if(id==="report:health"){if(healthAllowed)void work(async()=>{const c=await refresh();if(c.state==="ready"&&c.health_foundation)go(id);else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("visa:")){const role=id.slice(5),manager=role==="management";if(manager?healthAllowed:ubsRoles.includes(role))void work(async()=>{const c=await refresh();if(c.state==="ready"&&(manager?c.health_foundation:c.ubs_roles?.includes(role))){setWorkStart(start);go(id)}else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("epi:")){const role=id.slice(4),manager=["catalog","indicators"].includes(role);if(manager?healthAllowed:ubsRoles.includes(role))void work(async()=>{const c=await refresh();if(c.state==="ready"&&(manager?c.health_foundation:c.ubs_roles?.includes(role))){setWorkStart(start);go(id)}else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("ace:")){const field=id==="ace:field"||id==="ace:agenda";if(field?aceAllowed:ubsRoles.includes("entomology"))void work(async()=>{const c=await refresh();if(c.state==="ready"&&(field?c.ace_field:c.ubs_roles?.includes("entomology")))go(id);else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("ubs:")){const role=id.slice(4);if(ubsRoles.includes(role))void work(async()=>{const c=await refresh();if(c.state==="ready"&&c.ubs_roles?.includes(role)){setWorkStart(start);go(id);}else notify("warning","Esta jornada não está disponível.");});return;}
    if(["acs:care","acs:search","acs:demands","acs:catalog"].includes(id)){if(id==="acs:catalog"?healthAllowed:acsCareAllowed)void work(async()=>{const c=await refresh();if(c.state==="ready"&&(id==="acs:catalog"?c.health_foundation:c.acs_care))go(id);else notify("warning","Esta jornada não está disponível.");});return;}
    if(id==="acs:registry"||id==="acs:reviews"){if(id==="acs:registry"?acsRegistryAllowed:healthAllowed)void work(async()=>{const c=await refresh();if(c.state==="ready"&&(id==="acs:registry"?c.acs_registry:c.health_foundation))go(id);else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("acs:")){if(acsAllowed)void work(async()=>{const c=await refresh();if(c.acs_field&&c.state==="ready")go(id);else notify("warning","Esta jornada não está disponível.");});return;}
    if(id.startsWith("health:")||id.startsWith("registry:")){if(healthAllowed)void work(async()=>{const c=await refresh();if(c.health_foundation&&c.state==="ready")go(id);else notify("warning","Esta atividade não está disponível neste momento.");});return;}
    if(id==="shared-map"&&(layers.length>0||mapNotices>0)&&!ctx?.admin){go("shared-map");say("");return;}
    if(!governanceAllowed)return;
    if(id.startsWith("admin:")){void work(async()=>{
      const c=await refresh();
      if(c.admin&&c.state==="ready"&&adminJourneys(c.admin_journeys).some(j=>"admin:"+j.id===id))go(id);
      else notify("warning","Esta atividade não está disponível neste momento.");
    });return;}
    if(["gov","users","org","map"].includes(id))void work(async()=>{await refresh();go(id)});
  }
  // Check permissions in the background only at the home surface.
  // Do not refresh over a user actively filling another screen.
  useEffect(()=>{
    if(!signed||!ready||page!=="mesa")return;
    const check=()=>{if(document.visibilityState==="visible"&&document.activeElement?.getAttribute("role")!=="combobox"&&!lock.current&&Date.now()-lastRefresh.current>60000)void work(refresh,true)};
    const timer=window.setInterval(check,60000);
    window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);
    return()=>{window.clearInterval(timer);window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};
  },[signed,ready,page]);
  async function changeOwnPassword(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(!ready||!client||lock.current)return;
    const b=read(e.currentTarget);e.currentTarget.reset();
    if(b.next!==b.repeat||b.next===b.current||b.next.trim().length<12||b.next.length>128){say("Confira a confirmação e escolha outra senha de pelo menos 12 caracteres.");return;}
    lock.current=true;wait(true);say("");
    try{
      const before=await client.auth.getUser();
      const id=before.data.user?.id;
      if(before.error||!id||before.data.user?.is_anonymous!==false)throw Error("Entre novamente para confirmar sua identidade.");
      const result=await client.auth.updateUser({password:b.next,current_password:b.current});
      if(result.error||result.data.user?.id!==id)throw Error("Não foi possível alterar a senha. Confira a senha atual e os requisitos, ou entre novamente.");
      await exit();confirmPassword(true);
    }catch(e){say(e instanceof Error?e.message:"Não foi possível confirmar a alteração.");}
    finally{wait(false);lock.current=false;}
  }
  function openMyProfile(){go("profile");say("");}
  function chooseContext(key:string){if(profile?.contexts.some(c=>contextKey(c)===key)){selectContext(key);go("mesa");say("");}}
  const compactGovernance=!!(signed&&ready&&governanceAllowed&&(page==="users"||page==="org"));
  return (
    <div className="app">
      <MatrixHeader
        name={signed && ready ? displayName : undefined}
        fullName={signed && ready ? ctx.name : undefined}
        job={signed && ready ? profile?.job : undefined}
        changePassword={signed && ready ? ()=>{go("password");say("");} : undefined}
        refresh={signed && ready ? ()=>void work(async()=>{await refresh();notify("info","Ambiente atualizado.")}) : undefined}
        photo={signed && ready ? profile?.photo : undefined}
        contexts={signed && ready ? profile?.contexts : undefined}
        current={signed && ready ? current : undefined}
        choose={signed && ready ? chooseContext : undefined}
        openProfile={signed && ready ? openMyProfile : undefined}
        home={signed && ready ? () => { setDeskEpoch(n=>n+1);go("mesa"); say(""); } : undefined}
        manage={signed && ready && governanceAllowed ? openGovernance : undefined}
        exit={signed ? () => void work(exit) : undefined}
        busy={busy}
      />
      {toast&&<TransactionNotice key={toast.id} kind={toast.kind} text={toast.text} className="matrix-toast" onClose={()=>setToast(null)}/>}
      <main className={compactGovernance?"governance-compact-main":signed&&ready&&(page==="map"||page==="shared-map")?"m03-main":signed&&ready&&page.startsWith("health:")?"s01-main":signed&&ready&&(page==="report:health"||page.startsWith("registry:")||page.startsWith("visa:")||page.startsWith("epi:")||page.startsWith("ace:")||page.startsWith("acs:")||page.startsWith("ubs:"))?"s02-main":undefined}>
        <fieldset disabled={busy}>
          {msg && (
            <p className="notice" role="status">
              {msg}
            </p>
          )}
          {busy && !silent && <p role="status">Consultando o serviço…</p>}
          <JourneyRenderBoundary key={verifiedActor+":"+selection+":"+page} back={()=>{go("mesa");say("")}}><Suspense fallback={<section className="card" role="status">Carregando a atividade…</section>}>
          {!signed && passwordConfirmed ? (
            <div className="success-overlay">
              <section
                className="card success-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="password-success-title"
                aria-describedby="password-success-description"
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    e.preventDefault();
                    e.currentTarget.querySelector("button")?.focus();
                  }
                }}
              >
                <div className="success-icon"><CheckCircle2 aria-hidden="true" /></div>
                <h1 id="password-success-title">Senha alterada com sucesso!</h1>
                <p id="password-success-description">Sua nova senha foi confirmada. Entre novamente com ela para acessar a MatrixIA.</p>
                <button className="primary" type="button" autoFocus onClick={() => {
                  returnToLogin.current = true;
                  confirmPassword(false);
                }}>OK</button>
              </section>
            </div>
          ) : !signed ? (
            <section className="entry card entry--access entry--login">
              <MiaAvatar caption={false} />
              <h1>Entre na MatrixIA</h1>
              <p>Olá! Eu sou a MIA. Informe seu login ou e-mail da prefeitura e sua senha para entrar.</p>
              {client ? (
                <form onSubmit={login}>
                  <label>
                    Login
                    <input
                      name="login"
                      ref={loginInput}
                      autoComplete="username"
                      autoCapitalize="none"
                      required
                      maxLength={254}
                    />
                  </label>
                  <label>
                    Senha
                    <input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <button className="primary">
                    Entrar <ArrowRight />
                  </button>
                </form>
              ) : (
                <p role="alert">
                  Entrada indisponível. Falta a configuração pública da
                  Prefeitura Única.
                </p>
              )}
            </section>
          ) : !ctx ? (
            <section className="card">
              <p>O contexto municipal não está disponível.</p>
              <button onClick={() => void work(refresh)}>
                Consultar novamente
              </button>
            </section>
          ) : ctx.state === "change" ? (
            <section className="entry card entry--access entry--password">
              <MiaAvatar caption={false} />
              <h1>Troque sua senha provisória</h1>
              <p>Crie uma senha só sua para continuar com segurança.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const b = read(e.currentTarget);
                  e.currentTarget.reset();
                  if (b.next !== b.repeat) {
                    say("A confirmação está diferente da nova senha.");
                    return;
                  }
                  void work(async () => {
                    await api("change", { current: b.current, next: b.next });
                    await exit();
                    confirmPassword(true);
                  });
                }}
              >
                <label>
                  Senha atual
                  <input
                    type="password"
                    name="current"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <label>
                  Nova senha · mínimo de 12 caracteres
                  <input
                    type="password"
                    name="next"
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </label>
                <label>
                  Confirme a nova senha
                  <input
                    type="password"
                    name="repeat"
                    autoComplete="new-password"
                    required
                  />
                </label>
                <button className="primary">Alterar senha</button>
              </form>
            </section>
          ) : !ready ? (
            <section className="entry card">
              <h1>
                {ctx.state === "inactive"
                  ? "Conta suspensa"
                  : ctx.state==="reset_pending"?"Redefinição de senha em conferência":"Vínculo pendente"}
              </h1>
              <p>
                Procure a administração da prefeitura para verificar o cadastro.
              </p>
              <button onClick={() => void work(refresh)}>Atualizar</button>
            </section>
          ) : page === "profile" ? (
            profile ? <ProfileView profile={profile} back={()=>go("mesa")} save={async edit=>{if(lock.current)throw Error("Aguarde a operação atual.");lock.current=true;wait(true);try{const p=await profileApi(undefined,edit);setProfile(p);return p;}finally{wait(false);lock.current=false;}}}/> :
            <section className="card entry"><h1>Meu Perfil</h1><p role="alert">{profileError||"Perfil indisponível."}</p><button onClick={()=>void work(refreshProfile)}>Tentar novamente</button><button onClick={()=>go("mesa")}>Voltar ao Espaço MIA</button></section>
          ) : page === "password" ? (
            <section className="entry card entry--access entry--password">
              <MiaAvatar caption={false}/>
              <h1>Alterar senha</h1>
              <p>Informe sua senha atual e escolha uma nova. Você entrará novamente ao concluir.</p>
              <form onSubmit={changeOwnPassword}>
                <label>Senha atual<input type="password" name="current" autoComplete="current-password" required/></label>
                <label>Nova senha · mínimo de 12 caracteres<input type="password" name="next" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
                <label>Confirme a nova senha<input type="password" name="repeat" autoComplete="new-password" required/></label>
                <button className="primary">Alterar senha</button>
                <button type="button" className="quiet-back" onClick={()=>{go("mesa");say("");}}>Voltar ao Espaço MIA</button>
              </form>
            </section>
          ) : page === "mesa" ? (
            <><PrivateG03Desk key={verifiedActor+":"+selection+":"+deskEpoch} actor={verifiedActor} chat={(question,signal,previousId)=>miaChat(question,verifiedActor,signal,previousId)} chatStatus={()=>miaChatStatus(verifiedActor)} searchEditor={(target,cancel,done,action)=><MiaSearchReschedule key={target.case+":"+target.revision+":"+action} actor={verifiedActor} target={target} action={action} cancel={cancel} done={done}/>} allowAdmin={governanceAllowed} name={displayName} actions={[...deskActions(governanceAllowed,(layers.length>0||mapNotices>0)&&!ctx.admin),...(governanceAllowed?administrativeActions(catalogue):[]),...(healthAllowed?[healthSetupAction,...healthFoundationActions,...healthRegistryActions]:[]),...(acsAllowed?acsFieldActions:[]),...(acsRegistryAllowed?[acsRegistryAction]:[]),...(healthAllowed?[acsReviewAction,healthCatalogAction,healthReportAction]:[]),...(acsCareAllowed?acsCareActions:[]),...visaActions.filter(a=>a.id==="visa:management"?healthAllowed:ubsRoles.includes(a.id.slice(5))),...epiActions.filter(a=>["epi:catalog","epi:indicators"].includes(a.id)?healthAllowed:ubsRoles.includes(a.id.slice(4))),...aceActions.filter(a=>a.id==="ace:field"?aceAllowed:ubsRoles.includes("entomology")),...ubsActions.filter(a=>ubsRoles.includes(a.id.slice(4)))]} open={openDestination} warning={mapError?"Mapa indisponível. Atualize o ambiente para tentar novamente.":profileError?"Perfil indisponível neste momento. Você pode tentar novamente em Meu Perfil.":ctx.origin?.status==="pending_review"?"A origem funcional precisa ser confirmada pela Governança antes das futuras atividades operacionais.":undefined} warningTone={mapError||profileError?"error":"attention"} attention={[...(!ctx.admin&&mapNotices>0?[{title:"Mapa municipal atualizado",summary:mapNotices===1?"1 camada precisa de conferência.":mapNotices+" camadas precisam de conferência.",actionLabel:"Conferir mapa",onAction:()=>openDestination("shared-map")}]:[]),...fieldAttention.map(a=>({...a,onAction:()=>openDestination(a.destination)})),...ubsWork.map(a=>({...a,onAction:()=>openDestination(a.destination,a.start)}))]}/></>
          ) : page==="health:setup"&&healthAllowed ? (
            <HealthSetupWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} back={()=>{go("mesa");say("")}} open={openDestination}/>
          ) : page==="report:health"&&healthAllowed ? (
            <HealthReportWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} back={()=>{go("mesa");say("")}}/>
          ) : page.startsWith("visa:")&&(page==="visa:management"?healthAllowed:ubsRoles.includes(page.slice(5))) ? (
            <SanitaryWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page.slice(5) as VisaRole} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : page.startsWith("epi:")&&(["epi:catalog","epi:indicators"].includes(page)?healthAllowed:ubsRoles.includes(page.slice(4))) ? (
            <EpiWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page.slice(4) as EpiRole} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : ((page==="ace:field"||page==="ace:agenda")&&aceAllowed)||(page==="ace:entomology"&&ubsRoles.includes("entomology")) ? (
            <AceWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page==="ace:entomology"?"entomology":"field"} start={page==="ace:agenda"?"agenda":"map"} back={()=>{go("mesa");say("")}}/>
          ) : page==="ubs:vaccination_manage" && ubsRoles.includes("vaccination_manage") ? (
            <VaccinationCatalogWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} back={()=>{go("mesa");say("")}}/>
          ) : (page==="ubs:pharmacy_manage"||page==="ubs:pharmacy_dispense") && ubsRoles.includes(page.slice(4)) ? (
            <PharmacyWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page==="ubs:pharmacy_manage"?"pharmacy_manage":"pharmacy_dispense"} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : page==="ubs:panel" && ubsRoles.includes("panel") ? (
            <UbsPanel key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} back={()=>{go("mesa");say("")}}/>
          ) : ["ubs:transport_manage","ubs:transport_driver"].includes(page) && ubsRoles.includes(page.slice(4)) ? (
            <TransportWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page.slice(4) as TransportRole} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : ["ubs:regulation_review","ubs:regulation_ops","ubs:exam_collection","ubs:exam_result"].includes(page) && ubsRoles.includes(page.slice(4)) ? (
            <RegulationWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page.slice(4) as RegRole} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : page.startsWith("ubs:") && ubsRoles.includes(page.slice(4)) ? (
            <UbsWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} role={page.slice(4) as Exclude<UbsRole,"panel">} start={workStart} back={()=>{go("mesa");say("")}}/>
          ) : (["acs:care","acs:search","acs:demands"].includes(page)&&acsCareAllowed)||(page==="acs:catalog"&&healthAllowed) ? (
            <AcsCareWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} manager={page==="acs:catalog"} start={page==="acs:search"?"searches":page==="acs:demands"?"demands":"followups"} back={()=>{go("mesa");say("")}}/>
          ) : page==="acs:registry" && acsRegistryAllowed || page==="acs:reviews" && healthAllowed ? (
            <AcsRegistryWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} manager={page==="acs:reviews"} back={()=>{go("mesa");say("")}}/>
          ) : page.startsWith("acs:") && acsAllowed ? (
            <AcsWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} start={page==="acs:agenda"?"agenda":"territory"} back={()=>{go("mesa");say("")}}/>
          ) : page.startsWith("registry:") && healthAllowed ? (
            <RegistryWorkspace key={verifiedActor+":"+selection+":"+page} actor={verifiedActor} start={page.slice(9) as RegistryTab} back={()=>{go("mesa");say("")}} openMap={ctx.admin?()=>openDestination("map"):layers.length>0?()=>openDestination("shared-map"):undefined}/>
          ) : page.startsWith("health:") && healthAllowed ? (
            <HealthFoundation key={verifiedActor+":"+selection+":"+page} start={page.slice(7) as HealthTab} back={()=>{go("mesa");say("")}} openMunicipal={governanceAllowed?()=>openDestination("org"):undefined} openMap={ctx.admin?()=>openDestination("map"):layers.length>0?()=>openDestination("shared-map"):undefined}/>
          ) : page === "shared-map" && !ctx.admin ? (
            <><button onClick={()=>go("mesa")}><ChevronLeft/>Espaço MIA</button><h1>Mapa compartilhado</h1><Maps dir={null} run={run} layers={layers} refresh={refresh}/></>
          ) : governanceAllowed && ctx.admin ? (
            <div className={compactGovernance?"governance-space governance-compact":"governance-space"}>
              <div className="governance-heading">
                <div className="governance-breadcrumb"><button onClick={()=>{go("mesa");say("");}}>Espaço MIA</button><span>›</span><button onClick={()=>go("gov")}>Governança</button>{!compactGovernance&&page!=="gov"&&<><span>›</span><span>{page==="users"?"Usuários":page==="org"?"Estrutura":page==="journeys"?"Jornadas":"Mapa compartilhado"}</span></>}</div>
                <h1>{compactGovernance?(page==="users"?"Usuários":"Estrutura municipal"):"Governança"}</h1>
                {selectedAdmin&&(compactGovernance?<div className="governance-journey-context"><div><h2>{selectedAdmin.label}</h2><p>{selectedAdmin.description}</p></div><button className="quiet-back" onClick={()=>go("gov")}>Voltar às jornadas administrativas</button></div>:<><h2>{selectedAdmin.label}</h2><p>{selectedAdmin.description}</p><button className="quiet-back" onClick={()=>go("gov")}>Voltar às jornadas administrativas</button></>)}
              </div>
              <nav className="governance-nav">
                {ctx.admin && dir && (
                  <>
                    <button
                      aria-pressed={page === "users"}
                      onClick={() => {
                        say("");
                        go("users");
                      }}
                    >
                      <Users />
                      Usuários
                    </button>
                    <button
                      aria-pressed={page === "org"}
                      onClick={() => {
                        say("");
                        go("org");
                      }}
                    >
                      <Building2 />
                      Estrutura
                    </button>
                  </>
                )}
                <button type="button" aria-pressed={page === "journeys"} onClick={()=>{say("");go("journeys")}}><ShieldCheck/>Jornadas</button>
                <button
                  aria-pressed={page === "map"}
                  onClick={() => {
                    say("");
                    go("map");
                  }}
                >
                  <Layers />
                  Mapa compartilhado
                </button>
              </nav>
              {page === "gov" ? (
                <><section className="card governance-start">
                  <h2>Por onde começar?</h2>
                  <p>Escolha a área que deseja organizar.</p>
                  <div className="governance-options">
                    <button onClick={()=>go("users")}><Users/><span>Usuários<small>{dir ? dir.users.length+" contas cadastradas" : "Consultar contas"}{dir&&dir.pending.length>0?" · "+dir.pending.length+" cadastros a conferir":""}</small></span><ArrowRight/></button>
                    <button onClick={()=>go("org")}><Building2/><span>Estrutura<small>{dir?dir.sections.length+" secretarias cadastradas":"Consultar estrutura"}</small></span><ArrowRight/></button>
                    <button onClick={()=>go("journeys")}><ShieldCheck/><span>Jornadas<small>Catálogo, disponibilização e histórico</small></span><ArrowRight/></button>
                    <button onClick={()=>go("map")}><Layers/><span>Mapa compartilhado<small>{mapError?"Consulta indisponível":layers.length+" camadas disponíveis"}</small></span><ArrowRight/></button>
                  </div>
                </section><AdminJourneysPanel catalog={catalogue} open={openDestination}/></>
              ) : page === "org" && dir ? (
                <Structure key={route} journey={selectedAdmin?.id} dir={dir} run={runStructure} detail={body=>api("structure_detail",body)} />
              ) : page === "users" && dir ? (
                <Accounts key={route} journey={selectedAdmin?.id} dir={dir} run={runAccount} memory={accountListMemory} />
              ) : page === "journeys" ? (
                <><AdminJourneysPanel catalog={catalogue} open={openDestination}/><PrivateG03Desk key={verifiedActor+":"+selection+":gov-journeys"} actor={verifiedActor} allowAdmin={governanceAllowed} name={displayName} actions={[]} open={openDestination} surface="governance"/></>
              ) : page === "map" ? (
                mapError ? <button disabled={busy} onClick={()=>void work(refresh)}>Tentar carregar o mapa novamente</button> : <Maps key={route} journey={selectedAdmin?.id} dir={dir} run={run} layers={layers} refresh={refresh} />
              ) : (
                <p>Opção indisponível.</p>
              )}
            </div>
          ) : <section className="card"><h1>Área indisponível neste contexto</h1><button onClick={()=>go("mesa")}>Voltar ao Espaço MIA</button></section>}
          </Suspense></JourneyRenderBoundary>
        </fieldset>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

