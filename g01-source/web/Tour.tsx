import { useState, useMemo } from "react";
import { Desk, deskActions } from "./Desk";
import { Accounts, newAccountListMemory, type AccountDirectory } from "./Accounts";
import { Structure } from "./Structure";
import { MatrixHeader } from "./MatrixHeader";
import { ProfileView, contextKey, type PersonalProfile } from "./Profile";
import {
  Users,
  Building2,
  Layers,
} from "lucide-react";
const sample:PersonalProfile={name:"Pessoa de exemplo",preferred:"Equipe de exemplo",job:"Cargo de exemplo",phone:null,photo:null,contexts:[{id:"demo-admin",role:"admin",sec:null,section:null,dept:"",department:null,unit:null,journeys:[],configured:false},{id:"demo-saude",role:"operacional",sec:"saude",section:"Saúde",dept:"ubs",department:"Atenção básica",unit:"Unidade Modelo",journeys:[],configured:true}]};
const exampleAccounts:AccountDirectory={
 sections:[{code:"saude",name:"Saúde",id:"",sec:"",dept:""},{code:"adm",name:"Administração e Finanças",id:"",sec:"",dept:""}],
 departments:[{code:"ab",name:"Atenção básica",id:"",sec:"saude",dept:""}],
 units:[{code:"ubs",id:"ubs",name:"Unidade Modelo",sec:"saude",dept:"ab"}],
 users:[{subject:"lia",name:"Lia Campos",login:"lia_exemplo",active:true,provisional:false,origin_id:"o1",origin_placement:"1",origin_sec:"saude",origin_status:"verified"},{subject:"caio",name:"Caio Luz",login:"caio_exemplo",active:true,provisional:true,origin_status:"pending_review"},{subject:"maria",name:"Maria Oliveira",login:"maria_exemplo",active:false,provisional:false,origin_id:"o3",origin_placement:"3",origin_sec:"adm",origin_status:"verified"}],
 roles:[{id:"1",subject:"lia",role:"secretario",sec:"saude",unit:""},{id:"2",subject:"caio",role:"operacional",sec:"saude",unit:"ubs"},{id:"3",subject:"maria",role:"servidor",sec:"adm",unit:""}],pending:[]
};
export function Tour({ close }: { close: () => void }) {
  const [tab, set] = useState(0);
  const [current,pickContext]=useState(sample.contexts[0]);
  const accountListMemory=useMemo(newAccountListMemory,[contextKey(current)]);
  const [layer, pick] = useState("Lotes");
  return (
    <div className="app">
      <MatrixHeader name="Equipe de exemplo" fullName={sample.name} job={sample.job} home={() => set(0)} manage={current.role==="admin"?()=>set(1):undefined} openProfile={()=>set(4)} contexts={sample.contexts} current={current} choose={key=>{const next=sample.contexts.find(c=>contextKey(c)===key);if(next){pickContext(next);set(0)}}} exit={close} preview />
      <main className={tab===1||tab===2?"governance-compact-main":undefined}>
        <p className="notice">
          Visita guiada · Dados fictícios, sem acesso às contas e sem gravação.
        </p>
        {tab === 0 ? (
          <Desk name="Equipe" actions={deskActions(current.role==="admin",false)} open={id=>set(id==="profile"?4:id==="org"?2:id==="map"?3:1)}/>
        ) : tab===4 ? <ProfileView profile={sample} readonly back={()=>set(0)}/> : (
          <div className={tab===1||tab===2?"governance-space governance-compact":"governance-space"}>
            <div className="governance-heading"><div className="governance-breadcrumb"><button onClick={()=>set(0)}>Espaço MIA</button><span>›</span><span>Governança</span>{tab===3&&<><span>›</span><span>Mapa compartilhado</span></>}</div><h1>{tab===1?"Usuários":tab===2?"Estrutura municipal":"Governança"}</h1></div>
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
              <Accounts dir={exampleAccounts} preview memory={accountListMemory} run={async()=>({status:"unknown"})}/>
            ) : tab === 2 ? (
              <Structure preview run={async()=>false} dir={{
                sections:[{name:"Administração e Finanças",code:"adm",id:"",sec:"",dept:"",acronym:"ADM",active:true},{name:"Saúde",code:"saude",id:"",sec:"",dept:"",acronym:"SMS",active:true}],
                departments:[{name:"Tecnologia da Informação",code:"ti",id:"",sec:"adm",dept:"",acronym:"TI",active:true},{name:"Atenção básica",code:"ab",id:"",sec:"saude",dept:"",acronym:"AB",active:true}],
                units:[{name:"Suporte Técnico",code:"sup",id:"sup",sec:"adm",dept:"ti",acronym:"SUP",active:true},{name:"Unidade Modelo",code:"ubs",id:"ubs",sec:"saude",dept:"ab",acronym:"UBS",active:true}]
              }}/>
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
