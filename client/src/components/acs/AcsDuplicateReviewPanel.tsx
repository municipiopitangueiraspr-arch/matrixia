import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabase";

type Candidate={id:string;name:string;birth:string;sex:string;version:number;other_id:string;other_name:string;other_birth:string;other_sex:string;other_version:number;has_history:boolean;other_has_history:boolean;document_types:string[]|null;other_document_types:string[]|null};
type Diagnosis={eligible:boolean;blockers:string[];historical:boolean};
const guidance:Record<string,string>={
 IDENTIDADE_INDISPONIVEL:"Um dos cadastros já mudou ou não está mais ativo. Atualize a comparação.",
 DADOS_DIVERGENTES:"Confira nome, nascimento e sexo nos documentos; corrija a identidade antes de comparar novamente.",
 DOCUMENTOS_CONFLITANTES:"Há documentos ativos diferentes do mesmo tipo. Confirme-os com a pessoa; não invalide um documento apenas para permitir a fusão.",
 VINCULO_FAMILIAR_ATIVO:"O cadastro a encerrar ainda pertence a uma família. Revise a composição, mantendo a pessoa correta ativa; não simule saída ou óbito para liberar a fusão.",
 HISTORICO_FORA_ESCOPO:"Há registros fora do escopo municipal. Encaminhe à gestão responsável sem expor os dados.",
 REFERENCIA_SEM_POLITICA:"Há vínculo com outra funcionalidade ou cadeia de fusão. Solicite revisão institucional da referência com a equipe responsável; nenhuma informação será reatribuída automaticamente.",
 TAREFA_ABERTA:"Conclua ou reavalie a atividade pendente pelo atendimento autorizado antes da consolidação.",
 COMPLEMENTO_PENDENTE_REVISAO:"Há dados complementares do cadastro que precisam ser comparados pela gestão. Não serão apagados nem substituídos automaticamente.",
 REVISAO_OU_RASCUNHO_PENDENTE:"Conclua a revisão ou o rascunho em andamento, sem perder a informação, e volte à comparação.",
 CANONICA_SEM_VINCULO_ATUAL:"Escolha o cadastro que possui vínculo familiar atual, ou confirme o vínculo pelo fluxo cadastral antes de consolidar históricos.",
};
const date=(s:string)=>s?.split("-").reverse().join("/");
const sex=(s:string)=>({M:"Masculino",F:"Feminino",O:"Outro"} as Record<string,string>)[s]??"Não informado";
export function AcsDuplicateReviewPanel(){
 const [query,setQuery]=useState(""),[items,setItems]=useState<Candidate[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [selected,setSelected]=useState<Candidate|null>(null),[keep,setKeep]=useState<"first"|"second">("first"),[reason,setReason]=useState(""),[confirmed,setConfirmed]=useState(false);
 const [diagnosis,setDiagnosis]=useState<Diagnosis|null>(null),[diagnosing,setDiagnosing]=useState(false),[diagnosisError,setDiagnosisError]=useState("");
 const operation=useRef<{key:string;id:string}|null>(null);
 async function search(){
  if(busy||query.trim().length<3)return;
  setBusy(true);setError("");setSelected(null);setItems([]);setLoaded(false);
  try{const {data,error}=await supabase.rpc("health_acs_duplicate_candidates",{p_query:query.trim()});if(error)throw error;setItems(Array.isArray(data)?data:[]);setLoaded(true)}catch{setError("Não foi possível consultar possíveis duplicidades. Confira sua autorização e conexão.")}finally{setBusy(false)}
 }
 function choose(c:Candidate){setSelected(c);setDiagnosis(null);setKeep(c.other_has_history&&!c.has_history?"second":"first");setReason("");setConfirmed(false);setNotice("");}
 useEffect(()=>{
  let active=true;setDiagnosis(null);setDiagnosisError("");
  if(!selected){setDiagnosing(false);return;}
  setDiagnosing(true);const first=keep==="first";
  supabase.rpc("health_acs_merge_diagnosis",{p_kept:first?selected.id:selected.other_id,p_duplicate:first?selected.other_id:selected.id}).then(r=>{
    if(!active)return;if(r.error||!r.data||typeof r.data.eligible!=="boolean"||!Array.isArray(r.data.blockers))setDiagnosisError("Não foi possível verificar os vínculos. Atualize a comparação antes de confirmar.");else setDiagnosis(r.data as Diagnosis);
  },()=>{if(active)setDiagnosisError("Não foi possível verificar os vínculos. Atualize a comparação.")}).then(()=>{if(active)setDiagnosing(false)});
  return()=>{active=false;};
 },[selected,keep]);
 const blocked=!diagnosis?.eligible||diagnosing;
 const same=selected&&selected.name.trim().toLocaleLowerCase("pt-BR")===selected.other_name.trim().toLocaleLowerCase("pt-BR")&&selected.birth===selected.other_birth&&selected.sex===selected.other_sex;
 async function merge(){
  if(!selected||!same||blocked||busy||!confirmed||reason.trim().length<10)return;
  const first=keep==="first",args={p_kept:first?selected.id:selected.other_id,p_duplicate:first?selected.other_id:selected.id,p_kept_version:first?selected.version:selected.other_version,p_duplicate_version:first?selected.other_version:selected.version,p_reason:reason.trim()};
  const key=JSON.stringify(args);if(operation.current?.key!==key)operation.current={key,id:crypto.randomUUID()};
  setBusy(true);setError("");
  try{const r=await supabase.rpc("health_acs_merge_unlinked_identity",{...args,p_operation:operation.current.id});if(r.error)throw r.error;if(r.data?.status!=="FUNDIDA")throw new Error();setNotice("Identidade consolidada. O cadastro original e o histórico foram preservados.");setItems(x=>x.filter(v=>v.id!==selected.id||v.other_id!==selected.other_id));setSelected(null)}catch(e){const code=(e as {code?:string})?.code;setError(code==="23514"?"Conflito de dados, documentos ou vínculos. Não houve fusão; revise as identidades antes de continuar.":code==="40001"?"O cadastro mudou. Atualize a comparação antes de tentar novamente.":"Não foi possível confirmar a fusão; atualize a consulta.")}finally{setBusy(false)}
 }
 return <section className="acs-journey-card" aria-label="Possíveis duplicidades">
 <h3>Possíveis duplicidades de pessoas</h3><p>Compare cadastros do município. A consolidação exige documentos compatíveis e vínculos conferidos. Históricos compatíveis permanecem no registro original e podem ser consultados pela identidade mantida. Nenhum histórico será apagado.</p>
 <label>Nome da pessoa<input value={query} maxLength={160} onChange={e=>setQuery(e.target.value)}/></label><button disabled={busy||query.trim().length<3} onClick={search}>Consultar possíveis duplicidades</button>
 {busy&&<p role="status">Consultando...</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {loaded&&!items.length&&<p>Nenhuma duplicidade encontrada para este nome.</p>}
 {items.map(c=><article key={c.id+":"+c.other_id}><p>{c.name} · {date(c.birth)} | {c.other_name} · {date(c.other_birth)}</p><button onClick={()=>choose(c)} disabled={busy}>Comparar cadastros</button></article>)}
 {selected&&<section><h4>Compare as informações antes de decidir</h4><dl><dt>Primeiro cadastro</dt><dd>{selected.name} · {date(selected.birth)} · {sex(selected.sex)} · documentos: {selected.document_types?.join(", ")||"não informado"} · {selected.has_history?"Possui histórico":"Sem histórico operacional"}</dd><dt>Segundo cadastro</dt><dd>{selected.other_name} · {date(selected.other_birth)} · {sex(selected.other_sex)} · documentos: {selected.other_document_types?.join(", ")||"não informado"} · {selected.other_has_history?"Possui histórico":"Sem histórico operacional"}</dd></dl>
 <fieldset><legend>Qual registro deve permanecer ativo?</legend><label><input type="radio" name="keep-person" checked={keep==="first"} onChange={()=>{setKeep("first");setDiagnosis(null);setConfirmed(false)}}/> Primeiro cadastro</label><label><input type="radio" name="keep-person" checked={keep==="second"} onChange={()=>{setKeep("second");setDiagnosis(null);setConfirmed(false)}}/> Segundo cadastro</label></fieldset>
 {!same&&<p role="alert">Há divergências de identidade. Corrija e confirme os documentos antes de consolidar.</p>}{diagnosing&&<p role="status">Conferindo vínculos e registros…</p>}{diagnosisError&&<p role="alert">{diagnosisError}</p>}{diagnosis&&!diagnosis.eligible&&<section role="alert"><strong>É necessário resolver os pontos abaixo antes de consolidar.</strong><ul>{diagnosis.blockers.map(code=><li key={code}>{guidance[code]??"Encaminhe a referência para revisão institucional."}</li>)}</ul><p>Depois da revisão, consulte novamente os cadastros. Nenhum registro foi alterado.</p></section>}{diagnosis?.eligible&&diagnosis.historical&&<p role="status">O histórico compatível será vinculado à identidade mantida para consulta. As visitas antigas conservarão seu registro original e não poderão ser editadas por esta consolidação.</p>}
 <label>Justificativa da conferência<textarea value={reason} maxLength={1000} onChange={e=>{setReason(e.target.value);setConfirmed(false)}}/></label>
 <label><input type="checkbox" checked={confirmed} disabled={Boolean(blocked)||!same} onChange={e=>setConfirmed(e.target.checked)}/> Confirmei que se trata da mesma pessoa e revi os documentos.</label>
 <button disabled={busy||Boolean(blocked)||!same||!confirmed||reason.trim().length<10} onClick={merge}>Consolidar identidade</button><button disabled={busy} onClick={()=>setSelected(null)}>Cancelar comparação</button></section>}
 </section>
}
