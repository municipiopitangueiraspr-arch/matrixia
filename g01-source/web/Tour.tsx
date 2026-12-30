import { useState } from "react";
import { Desk, deskActions } from "./Desk";
import { MatrixHeader } from "./MatrixHeader";
import { ProfileView, contextKey, type PersonalProfile } from "./Profile";
import {
  Users,
  Building2,
  Layers,
} from "lucide-react";
const sample:PersonalProfile={name:"Pessoa de exemplo",preferred:"Equipe de exemplo",job:"Cargo de exemplo",phone:null,photo:null,contexts:[{id:"demo-admin",role:"admin",sec:null,section:null,dept:"",department:null,unit:null,journeys:[],configured:false},{id:"demo-saude",role:"operacional",sec:"saude",section:"Saúde",dept:"ubs",department:"Atenção básica",unit:"Unidade Modelo",journeys:[],configured:true}]};
export function Tour({ close }: { close: () => void }) {
  const [tab, set] = useState(0);
  const [current,pickContext]=useState(sample.contexts[0]);
  const [role, roleSet] = useState("Servidor comum");
  const [kind, kindSet] = useState("Unidade");
  const [layer, pick] = useState("Lotes");
  return (
    <div className="app">
      <MatrixHeader name="Equipe de exemplo" fullName={sample.name} job={sample.job} home={() => set(0)} manage={current.role==="admin"?()=>set(1):undefined} openProfile={()=>set(4)} contexts={sample.contexts} current={current} choose={key=>{const next=sample.contexts.find(c=>contextKey(c)===key);if(next){pickContext(next);set(0)}}} exit={close} preview />
      <main>
        <p className="notice">
          Visita guiada · Dados fictícios, sem acesso às contas e sem gravação.
        </p>
        {tab === 0 ? (
          <Desk name="Equipe" actions={deskActions(current.role==="admin",false)} open={id=>set(id==="profile"?4:id==="org"?2:id==="map"?3:1)}/>
        ) : tab===4 ? <ProfileView profile={sample} readonly back={()=>set(0)}/> : (
          <div className="governance-space">
            <button className="quiet-back" onClick={() => set(0)}>← Mesa da MIA</button>
            <div className="profile-heading"><span className="eyebrow">Administração da prefeitura</span><h1>Governança</h1><p>Organize as pessoas, acessos e estrutura do município.</p></div>
            <nav className="governance-nav">
              {["Usuários", "Estrutura", "Mapa compartilhado"].map((t, i) => {
                const Icon = [Users, Building2, Layers][i];
                return (
                  <button
                    aria-pressed={tab === i + 1}
                    key={t}
                    onClick={() => set(i + 1)}
                  >
                    <Icon />
                    {t}
                  </button>
                );
              })}
            </nav>
            {tab === 1 ? (
              <div className="grid">
                <section className="card">
                  <h2>Contas da prefeitura</h2>
                  <p>Exemplos de apresentação</p>
                  <div className="line">
                    <span>
                      Lia Campos<em>Secretária · Saúde</em>
                    </span>
                  </div>
                  <div className="line">
                    <span>
                      Caio Luz<em>Servidor operacional · Unidade Modelo</em>
                    </span>
                  </div>
                </section>
                <section className="card">
                  <h2>Cadastrar usuário</h2>
                  <label>
                    Nome completo
                    <input value="Pessoa de exemplo" disabled />
                  </label>
                  <label>
                    Login
                    <input value="exemplo" disabled />
                  </label>
                  <label>
                    Papel
                    <select
                      value={role}
                      onChange={(e) => roleSet(e.target.value)}
                    >
                      {[
                        "Servidor comum",
                        "Servidor operacional",
                        "Secretário",
                        "Prefeito",
                        "Administrador do sistema",
                      ].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  {role === "Administrador do sistema" ? (
                    <p>
                      Administra contas, estrutura e compartilhamento do mapa.
                    </p>
                  ) : role === "Prefeito" ? (
                    <p>Perfil geral, sem administração de contas.</p>
                  ) : (
                    <>
                      <label>
                        Secretaria
                        <input value="Saúde" disabled />
                      </label>
                      <label>
                        Unidade
                        <input value="Unidade Modelo" disabled />
                      </label>
                    </>
                  )}
                  <p>
                    No primeiro acesso, a pessoa precisa trocar a senha
                    provisória.
                  </p>
                </section>
              </div>
            ) : tab === 2 ? (
              <div className="grid">
                <section className="card">
                  <h2>Estrutura municipal</h2>
                  <details open>
                    <summary>Saúde</summary>
                    <p>Departamento · Atenção básica</p>
                    <p>Unidade · Unidade Modelo</p>
                  </details>
                </section>
                <section className="card">
                  <h2>Novo cadastro</h2>
                  <label>
                    O que deseja cadastrar?
                    <select
                      value={kind}
                      onChange={(e) => kindSet(e.target.value)}
                    >
                      {["Secretaria", "Departamento", "Unidade"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  {kind !== "Secretaria" && (
                    <label>
                      Secretaria
                      <input disabled value="Saúde" />
                    </label>
                  )}
                  {kind === "Unidade" && (
                    <label>
                      Departamento
                      <input disabled value="Atenção básica" />
                    </label>
                  )}
                  <label>
                    Nome
                    <input disabled value={kind + " de exemplo"} />
                  </label>
                  <label>Sigla<input disabled value={kind==="Secretaria"?"SMS":kind==="Departamento"?"TI":"UBS"}/></label>
                  <p>O código interno é gerado automaticamente pelo banco.</p>
                </section>
              </div>
            ) : (
              <div className="grid">
                <section className="card">
                  <h2>Mapa compartilhado</h2>
                  <p>
                    O administrador importa a planta DXF uma vez e seleciona as
                    camadas de cada secretaria.
                  </p>
                  <label>
                    Camada de exemplo
                    <select
                      value={layer}
                      onChange={(e) => pick(e.target.value)}
                    >
                      <option>Lotes</option>
                      <option>Edificações</option>
                    </select>
                  </label>
                </section>
                <section className="card">
                  <h2>{layer}</h2>
                  <svg
                    viewBox="0 0 330 210"
                    width="100%"
                    aria-label="Desenho fictício"
                  >
                    <rect width="330" height="210" fill="#edf3ff" />
                    {Array.from({ length: 12 }, (_, i) => (
                      <g
                        key={i}
                        transform={
                          "translate(" +
                          (10 + (i % 6) * 53) +
                          " " +
                          (10 + Math.floor(i / 6) * 104) +
                          ")"
                        }
                      >
                        <rect
                          width="48"
                          height="80"
                          stroke={layer === "Lotes" ? "#2858ac" : "#b9c6dc"}
                          fill="#ffffff"
                        />
                        {layer !== "Lotes" && i % 4 !== 1 && (
                          <rect
                            x="7"
                            y={8 + (i % 3) * 6}
                            width="30"
                            height="41"
                            fill="#547de2"
                          />
                        )}
                      </g>
                    ))}
                  </svg>
                  <em>Planta ilustrativa, sem dados municipais.</em>
                </section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
