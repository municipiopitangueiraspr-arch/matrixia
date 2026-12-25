import {useEffect,useRef,useState} from "react";
import {abandonFieldDraft,answerFieldDraft,commitFieldHousehold,commitFamilyPerson,DraftError,firstUnanswered,parseFieldAnswer,readFieldDraft,type FieldDraft,type FieldAnswer} from "@/lib/acsFieldDrafts";
const options:Record<string,string>={RESPONSIBLE:"Responsável",SPOUSE:"Cônjuge/companheiro(a)",CHILD:"Filho(a)",PARENT:"Pai/mãe",MEMBER:"Outro integrante",OTHER:"Outro vínculo",PROPRIO:"Própria",ALUGADO:"Alugada",OCUPACAO:"Ocupada de outra forma",URBANA:"Urbana",RURAL:"Rural",COLETIVO:"Coletiva",REDE_PUBLICA:"Rede pública",REDE_COLETORA:"Rede coletora",FOSSA_SEPTICA:"Fossa séptica",FOSSA_RUDIMENTAR:"Fossa rudimentar",CEU_ABERTO:"Céu aberto",COLETA_PUBLICA:"Coleta pública",SEM_TRATAMENTO:"Sem tratamento",SEM_ENERGIA:"Sem energia",OUTRA_FONTE:"Outra fonte",NAO:"Não",SIM:"Sim",PROPRIA:"Própria",ALUGADA:"Alugada",CEDIDA:"Cedida",CEDIDO:"Cedida",TAIPA:"Taipa (barro)",CISTERNA:"Cisterna",CARRO_PIPA:"Carro-pipa",FILTRADA:"Filtrada",FERVIDA:"Fervida",CLORADA:"Clorada",MINERAL:"Água mineral",QUEIMADO:"Queimado",ENTERRADO:"Enterrado",JOGADO_TERRENO:"Jogado em terreno",OUTRA:"Outra",OUTRO:"Outro",ALVENARIA:"Alvenaria",MADEIRA:"Madeira",REDE:"Rede pública",POCO_NASCENTE:"Poço ou nascente",FOSSA:"Fossa",COLETA:"Coleta de lixo",NAO_INFORMADO:"Não informado",M:"Masculino",F:"Feminino",O:"Outro"};
export const questionLabel=(v:string)=>options[v]??v;
type Pending={operation:string;key:string;value:FieldAnswer};
export function AcsFieldDraftRunner({initial,onClose}:{initial:FieldDraft;onClose:()=>void}){
 const [draft,setDraft]=useState(initial),[step,setStep]=useState(Math.max(0,firstUnanswered(initial)<0?initial.questions.length:firstUnanswered(initial)));
 const [value,setValue]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState(""),[denied,setDenied]=useState(false),[confirmAbandon,setConfirmAbandon]=useState(false);
 const [committed,setCommitted]=useState<null|"EFETIVADO"|"REVISAO_PENDENTE">(null),[confirmCommit,setConfirmCommit]=useState(false);
 const commitOp=useRef<string|null>(null),returnToReview=useRef(false);
 const pending=useRef<Pending|null>(null),abandonOp=useRef<string|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;pending.current=null;}},[]);
 const q=draft.questions[step];
 useEffect(()=>{if(q)setValue(String(draft.answers[q.key]??""));pending.current=null;},[q?.key,draft.id,draft.version]);
 const handleError=(e:unknown)=>{if(!alive.current)return;if(e instanceof DraftError&&e.code==="42501"){setDenied(true);setValue("");pending.current=null;setError("O acesso ao rascunho foi revogado.");}else setError(e instanceof Error?e.message:"Não foi possível salvar. Confira sua conexão.");};
 async function next(){
  if(!q||saving||denied)return;
  let normalized:FieldAnswer;
  try{normalized=parseFieldAnswer(q,value);}catch(e){handleError(e);return;}
  if(!navigator.onLine){setError("Sem internet. A resposta ainda não foi salva. Reconecte para continuar.");return;}
  if(!pending.current||pending.current.key!==q.key||pending.current.value!==normalized)pending.current={operation:crypto.randomUUID(),key:q.key,value:normalized};
  setSaving(true);setError("");
  try{const saved=await answerFieldDraft(draft,pending.current.operation,q.key,normalized);if(!alive.current)return;pending.current=null;setDraft(saved);const review=returnToReview.current;returnToReview.current=false;setStep(s=>review?saved.questions.length:Math.min(s+1,saved.questions.length));}catch(e){handleError(e);}finally{if(alive.current)setSaving(false);}
 }
 async function reload(){setSaving(true);setError("");try{const loaded=await readFieldDraft(draft.id);if(!alive.current)return;setDraft(loaded);const i=firstUnanswered(loaded);setStep(i<0?loaded.questions.length:i);}catch(e){handleError(e);}finally{if(alive.current)setSaving(false);}}
 async function abandon(){if(saving)return;setSaving(true);setError("");abandonOp.current??=crypto.randomUUID();try{await abandonFieldDraft(draft,abandonOp.current);if(alive.current)onClose();}catch(e){handleError(e);}finally{if(alive.current)setSaving(false);}}
 async function commit(){
 if(saving||!draft.ready||draft.revision!==2)return;
 if(!navigator.onLine){setError("Reconecte para confirmar o cadastro.");return;}
 setSaving(true);setError("");commitOp.current??=crypto.randomUUID();
 try{const result=await (draft.flow==="DOMICILIO"?commitFieldHousehold(draft,commitOp.current):commitFamilyPerson(draft,commitOp.current));if(alive.current){setCommitted(result.status);setValue("");}}catch(e){if(e instanceof DraftError&&e.code==="23505"){setError("Cadastro ou vínculo em conflito. Reabra o registro existente ou encaminhe para revisão.");}else handleError(e);}finally{if(alive.current)setSaving(false);}
 }
 const subject=draft.flow==="DOMICILIO"?"domicílio":draft.flow==="FAMILIA"?"família":"pessoa";
 if(committed)return <section role="status"><h2>{committed==="REVISAO_PENDENTE"?"Revisão de identidade solicitada":draft.flow==="DOMICILIO"?"Domicílio registrado":"Cadastro confirmado"}</h2><p>{committed==="REVISAO_PENDENTE"?"A revisão está pendente. Nenhum novo vínculo foi criado.":"O cadastro compartilhado foi salvo."}</p><button onClick={onClose}>Voltar</button></section>;
 if(denied)return <section role="alert"><p>{error}</p><button onClick={onClose}>Fechar jornada</button></section>;
 return <section className="acs-journey-card" aria-label="Jornada de cadastro">
 <header><h2>Vamos conhecer {subject}</h2><p>Rascunho salvo no servidor. Ainda não é um cadastro concluído.</p></header>
 {q?<><p>Pergunta {step+1} de {draft.questions.length}{!q.required?" · opcional":""}</p><label htmlFor="acs-field-answer"><strong>{q.prompt}</strong></label>
 {q.kind==="SELECT"?<select id="acs-field-answer" value={value} onChange={e=>setValue(e.target.value)} disabled={saving}><option value="">Escolha...</option>{q.options?.map(o=><option key={o} value={o}>{questionLabel(o)}</option>)}</select>:
 <input id="acs-field-answer" type={q.kind==="DATE"?"date":"text"} inputMode={["INTEGER","CPF","CNS"].includes(q.kind)?"numeric":undefined} value={value} onChange={e=>setValue(e.target.value)} disabled={saving} autoComplete="off" maxLength={1000}/>}
 <div className="acs-journey-actions"><button disabled={saving||step===0} onClick={()=>{setStep(s=>s-1);setError("");}}>Voltar</button><button className="acs-primary" disabled={saving} onClick={next}>{saving?"Salvando...":returnToReview.current?"Salvar alteração":q.required||value?"Salvar e continuar":"Pular esta pergunta"}</button>{returnToReview.current&&<button disabled={saving} onClick={()=>{returnToReview.current=false;setStep(draft.questions.length);setError("")}}>Voltar sem alterar</button>}</div></>:
 <><h3>{draft.ready?"Respostas obrigatórias coletadas":"Há respostas pendentes"}</h3><p>Revise as respostas antes de confirmar. Nenhum registro de domínio foi alterado ainda.</p><ul>{draft.questions.map((item,i)=><li key={item.key}><button onClick={()=>{returnToReview.current=true;setStep(i)}}>{item.prompt} · {Object.hasOwn(draft.answers,item.key)?questionLabel(String(draft.answers[item.key]??"Não informado")):"Pendente"}</button></li>)}</ul>{draft.ready&&draft.revision===2?(confirmCommit?<div role="alert"><p>Confirma a gravação do cadastro ({subject})?</p><button disabled={saving} className="acs-primary" onClick={commit}>{saving?"Gravando...":"Sim, gravar "+subject}</button><button disabled={saving} onClick={()=>setConfirmCommit(false)}>Revisar</button></div>:<button className="acs-primary" onClick={()=>setConfirmCommit(true)} disabled={saving}>Confirmar {subject}</button>):<p>Esta revisão ainda não pode ser efetivada.</p>}</>}
 {error&&<div role="alert"><p>{error}</p><button disabled={saving} onClick={reload}>Reabrir versão do servidor</button></div>}
 <button disabled={saving} onClick={onClose}>Pausar e voltar ao mapa</button>
 {confirmAbandon?<div role="alert"><p>Abandonar apaga as respostas deste rascunho. Deseja continuar?</p><button disabled={saving} onClick={abandon}>Confirmar abandono</button><button disabled={saving} onClick={()=>setConfirmAbandon(false)}>Cancelar</button></div>:<button disabled={saving} onClick={()=>setConfirmAbandon(true)}>Abandonar rascunho</button>}
 </section>;
}
