import { PrivateG03Desk } from "./PrivateG03Desk";
import { adminJourneys, administrativeActions, AdminJourneysPanel, type JourneyId } from "./AdminJourneys";
import { Tour } from "./Tour";
import { MatrixHeader } from "./MatrixHeader";
import { ProfileView, contextKey, type PersonalProfile } from "./Profile";
import { profileApi } from "./profileApi";
import { Desk, deskActions, type Destination } from "./Desk";
import { Structure, orgActive, type Org } from "./Structure";
export { Structure } from "./Structure";
import { Accounts, type AccountRun } from "./Accounts";
export { Accounts } from "./Accounts";
import { MiaAvatar } from "./MiaAvatar";
import { useState, useEffect, useRef, type FormEvent } from "react";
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
import {
  parseDxf,
  type Feature,
} from "./dxf";
import "./style.css";
type Context = { state: string; name: string; admin: boolean; secs: string[];origin?:{status:string};functional_ready?:boolean;activation_revision?:string;admin_journeys?:unknown };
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
function Drawing({ items }: { items: Feature[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    let x = Infinity,
      y = Infinity,
      X = -Infinity,
      Y = -Infinity;
    for (const f of items)
      for (let i = 0; i < f.xy.length; i += 2) {
        x = Math.min(x, f.xy[i]);
        X = Math.max(X, f.xy[i]);
        y = Math.min(y, f.xy[i + 1]);
        Y = Math.max(Y, f.xy[i + 1]);
      }
    const scale = Math.min(960 / (X - x || 1), 600 / (Y - y || 1));
    g.strokeStyle = "#2858ac";
    g.fillStyle = "#057976";
    for (const f of items) {
      g.beginPath();
      for (let i = 0; i < f.xy.length; i += 2) {
        const a = 20 + (f.xy[i] - x) * scale,
          b = 620 - (f.xy[i + 1] - y) * scale;
        if (f.xy.length === 2) g.fillRect(a - 2, b - 2, 4, 4);
        else if (i === 0) g.moveTo(a, b);
        else g.lineTo(a, b);
      }
      if (f.closed) g.closePath();
      g.stroke();
    }
  }, [items]);
  return (
    <canvas aria-label="Prévia da camada" ref={ref} width={1000} height={640} />
  );
}
export function Maps({
  dir,
  layers,
  run,
  journey,
}: {
  dir: Dir | null;
  layers: Layer[];
  run: Run;
  journey?: JourneyId;
}) {
  const [file, set] = useState<File>(),
    [draft, preview] = useState<ReturnType<typeof parseDxf>>(),
    [label, choose] = useState(""),
    [msg, say] = useState(""),
    [shown, show] = useState<{ label: string; features: Feature[] }>();
  const seq = useRef(0);
  return (
    <div className="grid">
      {dir && journey!=="share-map" && (
        <section className="card">
          <h2>Importar mapa DXF</h2>
          <p>
            Arquivo original preservado. Compartilhe cada camada depois de
            conferir. Blocos e textos aparecem como pontos de referência.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (
                file &&
                draft &&
                (await run(
                  "import",
                  { version: String(new FormData(form).get("version")) },
                  file,
                ))
              ) {
                form.reset();
                set(undefined);
                preview(undefined);
              }
            }}
          >
            <label>
              Arquivo DXF · até 10 MiB
              <input
                type="file"
                accept=".dxf"
                required
                onChange={async (e) => {
                  const f = e.target.files?.[0],
                    s = ++seq.current;
                  set(undefined);
                  preview(undefined);
                  say("");
                  if (!f) return;
                  try {
                    if (f.size > 10485760) throw Error("Limite de 10 MiB.");
                    const m = parseDxf(new Uint8Array(await f.arrayBuffer()));
                    if (s !== seq.current) return;
                    set(f);
                    preview(m);
                    choose([...m.layers].find(([, v]) => v.length)![0]);
                  } catch (err) {
                    if (seq.current === s) say((err as Error).message);
                  }
                }}
              />
            </label>
            {msg && <p role="alert">{msg}</p>}
            {draft && (
              <>
                <label>
                  Prévia
                  <select
                    value={label}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {[...draft.layers]
                      .filter(([, v]) => v.length)
                      .map(([k, v]) => (
                        <option key={k} value={k}>
                          {k} · {v.length}
                        </option>
                      ))}
                  </select>
                </label>
                <Drawing items={draft.layers.get(label)!} />
                <p>
                  {draft.points} pontos. Elementos não desenhados:{" "}
                  {Object.entries(draft.skipped)
                    .map(([k, v]) => k + " (" + v + ")")
                    .join(", ") || "nenhum"}
                  .
                </p>
                <label>
                  Nome desta versão
                  <input
                    required
                    name="version"
                    minLength={2}
                    maxLength={120}
                  />
                </label>
                <button className="primary">Importar versão</button>
              </>
            )}
          </form>
        </section>
      )}
      {journey!=="import-map"&&<section className="card">
        <h2>Camadas disponíveis</h2>
        {!layers.length && <p>Nenhuma camada disponível.</p>}
        {shown && (
          <>
            <h3>{shown.label}</h3>
            <Drawing items={shown.features} />
          </>
        )}
        {layers.map((l) => (
          <details key={l.id}>
            <summary>
              {l.version} · {l.label} ({l.total})
            </summary>
            <button
              type="button"
              onClick={async () => {
                const s = ++seq.current;
                show(undefined);
                try {
                  const data = await api("geometry", { layer: l.id });
                  if (seq.current === s) {
                    show({ ...data, label: l.label });
                    say("");
                  }
                } catch {
                  if (seq.current === s)
                    say("Não foi possível consultar a camada.");
                }
              }}
            >
              Ver no mapa
            </button>
            {dir &&
              dir.sections.filter(orgActive).map((s) => {
                const yes = l.scopes.includes(s.code);
                return (
                  <div className="line" key={s.code}>
                    {s.name}
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            (yes ? "Retirar de " : "Compartilhar com ") +
                              s.name +
                              " a camada " +
                              l.label +
                              "?",
                          )
                        )
                          void run(yes ? "unshare" : "share", {
                            layer: l.id,
                            sec: s.code,
                          });
                      }}
                    >
                      {yes ? "Retirar" : "Compartilhar"}
                    </button>
                  </div>
                );
              })}
          </details>
        ))}
        {msg && <p role="alert">{msg}</p>}
      </section>}
    </div>
  );
}
function App() {
  const [tour, preview] = useState(false);
  const [passwordConfirmed, confirmPassword] = useState(false);
  const [verifiedActor,setVerifiedActor]=useState("");
  const [deskEpoch,setDeskEpoch]=useState(0);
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
      maps([]);
      setProfile(null); selectContext(""); setProfileError("");
      return c;
    }
    const [d, l] = await Promise.all([
      c.admin ? api("directory") : null,
      api("layers").catch(()=>null),
    ]);
    data(d);
    setMapError(l===null); maps(l??[]);
    await refreshProfile();
    lastRefresh.current=Date.now();
    return c;
  }
  function clear() {
    set(undefined);
    data(null);
    maps([]);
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
  function openGovernance(){ void work(async()=>{await refresh();go("gov")}) }
  function openDestination(id:Destination){
    if(id==="profile"){openMyProfile();return;}
    if(id==="shared-map"&&layers.length>0&&!ctx?.admin){go("shared-map");say("");return;}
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
  if (!signed && tour) return <Tour close={() => preview(false)} />;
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
      {toast&&<aside className={"matrix-toast "+toast.kind} role={toast.kind==="error"||toast.kind==="warning"?"alert":"status"}><span>{toast.text}</span><button type="button" aria-label="Fechar notificação" onClick={()=>setToast(null)}>×</button></aside>}
      <main className={compactGovernance?"governance-compact-main":undefined}>
        <fieldset disabled={busy}>
          {msg && (
            <p className="notice" role="status">
              {msg}
            </p>
          )}
          {busy && !silent && <p role="status">Consultando o serviço…</p>}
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
              <p>Use seu login ou e-mail da prefeitura.</p>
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
                  <button
                    type="button"
                    style={{ width: "100%", marginTop: 12 }}
                    onClick={() => preview(true)}
                  >
                    Conhecer as telas sem entrar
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
            <PrivateG03Desk key={verifiedActor+":"+selection+":"+deskEpoch} actor={verifiedActor} allowAdmin={governanceAllowed} name={displayName} actions={[...deskActions(governanceAllowed,layers.length>0&&!ctx.admin),...(governanceAllowed?administrativeActions(catalogue):[])]} open={openDestination} warning={mapError?"Mapa indisponível. Atualize o ambiente para tentar novamente.":profileError?"Perfil indisponível neste momento. Você pode tentar novamente em Meu Perfil.":ctx.origin?.status==="pending_review"?"A origem funcional precisa ser confirmada pela Governança antes das futuras atividades operacionais.":undefined}/>
          ) : page === "shared-map" && !ctx.admin ? (
            <><button onClick={()=>go("mesa")}><ChevronLeft/>Espaço MIA</button><h1>Mapa compartilhado</h1><Maps dir={null} run={run} layers={layers}/></>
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
                <Accounts key={route} journey={selectedAdmin?.id} dir={dir} run={runAccount} />
              ) : page === "journeys" ? (
                <><AdminJourneysPanel catalog={catalogue} open={openDestination}/><PrivateG03Desk key={verifiedActor+":"+selection+":gov-journeys"} actor={verifiedActor} allowAdmin={governanceAllowed} name={displayName} actions={[]} open={openDestination} surface="governance"/></>
              ) : page === "map" ? (
                mapError ? <button disabled={busy} onClick={()=>void work(refresh)}>Tentar carregar o mapa novamente</button> : <Maps key={route} journey={selectedAdmin?.id} dir={dir} run={run} layers={layers} />
              ) : (
                <p>Opção indisponível.</p>
              )}
            </div>
          ) : <section className="card"><h1>Área indisponível neste contexto</h1><button onClick={()=>go("mesa")}>Voltar ao Espaço MIA</button></section>}
        </fieldset>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

