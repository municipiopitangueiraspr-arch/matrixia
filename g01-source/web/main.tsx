import { Tour } from "./Tour";
import { MatrixHeader } from "./MatrixHeader";
import { ProfileView, AdminProfile, contextKey, type PersonalProfile } from "./Profile";
import { profileApi } from "./profileApi";
import { Desk, deskActions, type Destination } from "./Desk";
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
type Context = { state: string; name: string; admin: boolean; secs: string[] };
type Org = {
  name: string;
  acronym?: string | null;
  code: string;
  id: string;
  sec: string;
  dept: string;
};
type User = {
  subject: string;
  name: string;
  login: string;
  active: boolean;
  provisional: boolean;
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
const labels: Fields = {
  servidor: "Servidor comum",
  operacional: "Servidor operacional",
  secretario: "Secretário",
  prefeito: "Prefeito",
  admin: "Administrador do sistema",
};
const titles: Fields = {
  section: "Secretaria",
  unit: "Unidade",
  department: "Departamento",
};
const orgLabel = (o: Org) => o.acronym ? `${o.acronym} · ${o.name}` : o.name;
const read = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Fields;
function Role({ dir }: { dir: Dir }) {
  const [role, set] = useState("servidor"),
    [sec, pick] = useState("");
  return (
    <>
      <label>
        Papel
        <select name="role" value={role} onChange={(e) => set(e.target.value)}>
          {Object.entries(labels).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {["admin", "prefeito"].includes(role) ? (
        <p className="warn">
          {role === "admin"
            ? "O administrador poderá criar contas, definir papéis e compartilhar o mapa."
            : "O papel de prefeito não concede administração de contas."}
        </p>
      ) : (
        <>
          <label>
            Secretaria
            <select
              name="sec"
              required
              value={sec}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">Escolha a pasta</option>
              {dir.sections.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Unidade
            <select name="unit" key={sec}>
              <option value="">Somente secretaria</option>
              {dir.units
                .filter((u) => u.sec === sec)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
    </>
  );
}
type Run = (op: string, data: Fields, file?: File) => Promise<boolean>;
export function Accounts({ dir, run }: { dir: Dir; run: Run }) {
  const [person, set] = useState(""),
    [query, search] = useState("");
  function choose(subject: string) {
    set(subject);
    search("");
  }
  const found = dir.users.find((u) => u.subject === person);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      x = read(form);
    if (
      x.role === "admin" &&
      !confirm("Confirmar administrador geral da prefeitura?")
    )
      return;
    if (!found) {
      x.intent = crypto.randomUUID();
      (form.elements.namedItem("password") as HTMLInputElement).value = "";
    }
    if (await run(found ? "place" : "create", { ...x, subject: person }))
      choose("");
  }
  return (
    <div className="grid">
      <section className="card">
        <h2>Contas da prefeitura</h2>
        <input
          aria-label="Buscar usuário"
          placeholder="Nome ou login"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {dir.users
          .filter((u) =>
            (u.name + " " + u.login)
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((u) => (
            <button
              key={u.subject}
              className="line"
              onClick={() => {
                choose(u.subject);
                document
                  .getElementById("accountCard")
                  ?.scrollIntoView({ block: "start" });
              }}
            >
              <span>
                {u.name}
                <em>
                  {u.login} ·{" "}
                  {!u.active
                    ? "Inativa"
                    : u.provisional
                      ? "Aguardando troca de senha"
                      : "Ativa"}
                </em>
              </span>
              <ArrowRight />
            </button>
          ))}
        {dir.pending.length > 0 && (
          <>
            <h3>Criações a conferir</h3>
            {dir.pending.map((p) => (
              <p key={p.login}>
                {p.name} · {p.login}
              </p>
            ))}
            <p>Verifique o resultado com a administração antes de repetir.</p>
          </>
        )}
      </section>
      <section className="card" id="accountCard">
        <h2>{found ? found.name : "Cadastrar usuário"}</h2>
        {found && (
          <>
            <button onClick={() => choose("")}>Novo cadastro</button>
            {dir.roles
              .filter((r) => r.subject === person)
              .map((r) => (
                <div className="line" key={r.id}>
                  <span>
                    {labels[r.role]}
                    <em>
                      {dir.sections.find((s) => s.code === r.sec)?.name ||
                        "Prefeitura"}{" "}
                      · {dir.units.find((u) => u.id === r.unit)?.name}
                    </em>
                  </span>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Retirar somente este vínculo de " + found.name + "?",
                        )
                      )
                        void run("remove", { id: r.id });
                    }}
                  >
                    Retirar vínculo
                  </button>
                </div>
              ))}
            <h3>Adicionar vínculo</h3>
          </>
        )}
        <form key={person} onSubmit={save}>
          {!found && (
            <>
              <label>
                Nome completo
                <input name="name" required minLength={2} maxLength={120} />
              </label>
              <label>
                Login
                <input
                  name="login"
                  autoComplete="off"
                  required
                  pattern="[a-z][a-z0-9_]{2,47}"
                  placeholder="Ex.: ana_silva"
                />
              </label>
              <label>
                Senha provisória
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                />
              </label>
              <p>
                Use pelo menos 12 caracteres. A pessoa deverá trocar a senha no
                primeiro acesso.
              </p>
            </>
          )}
          <Role dir={dir} />
          <button className="primary">
            {found ? "Adicionar vínculo" : "Criar conta"}
          </button>
        </form>
      </section>
      {found && <AdminProfile key={found.subject} subject={found.subject} departments={dir.departments}/>}
    </div>
  );
}
export function Structure({ dir, run }: { dir: Dir; run: Run }) {
  const [type, set] = useState("section"),
    [sec, pick] = useState("");
  return (
    <div className="grid">
      <section className="card">
        <h2>Estrutura municipal</h2>
        {dir.sections.map((s) => (
          <details key={s.code}>
            <summary>{orgLabel(s)}</summary>
            {dir.departments
              .filter((d) => d.sec === s.code)
              .map((d) => (
                <p key={d.code}>Departamento · {orgLabel(d)}</p>
              ))}
            {dir.units
              .filter((u) => u.sec === s.code)
              .map((u) => (
                <p key={u.id}>
                  Unidade · {orgLabel(u)}{" "}
                  {
                    dir.departments.find(
                      (d) => d.sec === s.code && d.code === u.dept,
                    )?.name
                  }
                </p>
              ))}
            {!dir.units.some((u) => u.sec === s.code) &&
              !dir.departments.some((d) => d.sec === s.code) && (
                <p>Sem departamentos ou unidades.</p>
              )}
          </details>
        ))}
      </section>
      <section className="card">
        <h2>Novo cadastro</h2>
        <label>
          O que deseja cadastrar?
          <select
            value={type}
            onChange={(e) => {
              set(e.target.value);
              pick("");
            }}
          >
            {Object.entries(titles).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <form
          key={type}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await run(type, read(f))) {
              f.reset();
              pick("");
            }
          }}
        >
          {type !== "section" && (
            <label>
              Secretaria
              <select
                name="sec"
                required
                value={sec}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Escolha a pasta</option>
                {dir.sections.map((s) => (
                  <option key={s.code} value={s.code}>
                    {orgLabel(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type === "unit" && (
            <label>
              Departamento
              <select name="dept" key={sec}>
                <option value="">Direto na secretaria</option>
                {dir.departments
                  .filter((d) => d.sec === sec)
                  .map((d) => (
                    <option key={d.code} value={d.code}>
                      {orgLabel(d)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Nome
            <input name="name" minLength={2} maxLength={120} required />
          </label>
          <label>
            Sigla
            <input
              name="acronym"
              required
              minLength={2}
              maxLength={16}
              autoCapitalize="characters"
              pattern="[A-Za-z][A-Za-z0-9\-]{1,15}"
              placeholder={type==="section"?"Ex.: SMS":type==="department"?"Ex.: TI, GAB":"Ex.: UBS"}
              onInput={e=>{e.currentTarget.value=e.currentTarget.value.toUpperCase()}}
            />
          </label>
          <p className="muted">Use uma sigla curta para identificar na tela. O código interno é gerado automaticamente pelo banco.</p>
          <button className="primary">
            Cadastrar {titles[type].toLowerCase()}
          </button>
        </form>
      </section>
    </div>
  );
}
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
}: {
  dir: Dir | null;
  layers: Layer[];
  run: Run;
}) {
  const [file, set] = useState<File>(),
    [draft, preview] = useState<ReturnType<typeof parseDxf>>(),
    [label, choose] = useState(""),
    [msg, say] = useState(""),
    [shown, show] = useState<{ label: string; features: Feature[] }>();
  const seq = useRef(0);
  return (
    <div className="grid">
      {dir && (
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
      <section className="card">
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
              dir.sections.map((s) => {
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
      </section>
    </div>
  );
}
function App() {
  const [tour, preview] = useState(false);
  const [passwordConfirmed, confirmPassword] = useState(false);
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
  const [page, go] = useState("mesa"),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [signed, mark] = useState(false);
  const lock = useRef(false);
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
      return;
    }
    const [d, l] = await Promise.all([
      c.admin ? api("directory") : null,
      api("layers"),
    ]);
    data(d);
    maps(l);
    await refreshProfile();
    lastRefresh.current=Date.now();
  }
  function clear() {
    set(undefined);
    data(null);
    maps([]);
    setProfile(null); selectContext(""); setProfileError("");
    go("mesa");
  }
  async function work(fn: () => Promise<void>, quiet=false) {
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
      say("Alteração confirmada pelo servidor.");
    });
  async function exit() {
    clear();
    mark(false);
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
      mark(true);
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
    if(governanceAllowed&&["gov","users","org","map"].includes(id))void work(async()=>{await refresh();go(id)});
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
  return (
    <div className="app">
      <MatrixHeader
        name={signed && ready ? displayName : undefined}
        fullName={signed && ready ? ctx.name : undefined}
        job={signed && ready ? profile?.job : undefined}
        changePassword={signed && ready ? ()=>{go("password");say("");} : undefined}
        refresh={signed && ready && page==="mesa" ? ()=>void work(refresh) : undefined}
        photo={signed && ready ? profile?.photo : undefined}
        contexts={signed && ready ? profile?.contexts : undefined}
        current={signed && ready ? current : undefined}
        choose={signed && ready ? chooseContext : undefined}
        openProfile={signed && ready ? openMyProfile : undefined}
        home={signed && ready ? () => { go("mesa"); say(""); } : undefined}
        manage={signed && ready && governanceAllowed ? openGovernance : undefined}
        exit={signed ? () => void work(exit) : undefined}
        busy={busy}
      />
      <main>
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
                  : "Vínculo pendente"}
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
            <Desk name={displayName} actions={deskActions(governanceAllowed,layers.length>0&&!ctx.admin)} open={openDestination} warning={profileError?"Perfil indisponível neste momento. Você pode tentar novamente em Meu Perfil.":undefined}/>
          ) : page === "shared-map" && !ctx.admin ? (
            <><button onClick={()=>go("mesa")}><ChevronLeft/>Espaço MIA</button><h1>Mapa compartilhado</h1><Maps dir={null} run={run} layers={layers}/></>
          ) : governanceAllowed && ctx.admin ? (
            <div className="governance-space">
              <button className="quiet-back"
                onClick={() => {
                  go("mesa");
                  say("");
                }}
              >
                <ChevronLeft />
                Mesa da MIA
              </button>
              <div className="profile-heading"><span className="eyebrow">Administração da prefeitura</span><h1>Governança</h1><p>Organize as pessoas, acessos e estrutura do município.</p></div>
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
                <button
                  onClick={() =>
                    void work(async () => {
                      clear();
                      await refresh();
                      go("gov");
                    })
                  }
                >
                  Atualizar
                </button>
              </nav>
              {page === "gov" ? (
                <section className="card governance-start">
                  <h2>Por onde começar?</h2>
                  <p>Escolha a área que deseja organizar.</p>
                  <div className="governance-options">
                    <button onClick={()=>go("users")}><Users/><span>Usuários<small>{dir ? dir.users.length+" contas cadastradas" : "Consultar contas"}{dir&&dir.pending.length>0?" · "+dir.pending.length+" cadastros a conferir":""}</small></span><ArrowRight/></button>
                    <button onClick={()=>go("org")}><Building2/><span>Estrutura<small>{dir?dir.sections.length+" secretarias cadastradas":"Consultar estrutura"}</small></span><ArrowRight/></button>
                    <button onClick={()=>go("map")}><Layers/><span>Mapa compartilhado<small>{layers.length+" camadas disponíveis"}</small></span><ArrowRight/></button>
                  </div>
                </section>
              ) : page === "org" && dir ? (
                <Structure dir={dir} run={run} />
              ) : page === "users" && dir ? (
                <Accounts dir={dir} run={run} />
              ) : page === "map" ? (
                <Maps dir={dir} run={run} layers={layers} />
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
