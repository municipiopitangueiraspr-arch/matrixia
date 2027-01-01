import type {MiaSearchTarget} from "./mia-search-target";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {MessageCircle,Send,X} from "lucide-react";
import {StatusVisual} from "./StatusVisual";
type Facts=Record<string,number|Record<string,number>>;
type Section={role:string;label:string;context:string;state:string;day?:string;facts:Facts};
type Answer={conversationId?:string;engine:string;kind:string;sections:Section[];unavailable:string[];missed?:{available:boolean;groups:{context:string;items:{name:string;preferred?:string;reference?:string;due:string|null;status:string;target?:MiaSearchTarget}[];partial:boolean}[]}};
const labels:Record<string,string>={returns:"Retornos",collections:"Coletas",followups:"Acompanhamentos",searches:"Buscas ativas",demands:"Solicitações",overdue:"Em atraso",today:"Hoje",future:"Futuros",undated:"Sem data",returned:"Devolvidos",other_pending:"Outros pendentes",users:"Contas",active:"Ativas",provisional:"Com senha provisória",pending:"Pendentes",sections:"Secretarias",departments:"Departamentos",units:"Unidades",new_requests:"Novas solicitações",awaiting_arrival:"Aguardando chegada",waiting:"Em espera",in_progress:"Em andamento",expired_with_balance:"Lotes vencidos com saldo",reconciliation_required:"A conferir",partial:"Parciais",samples:"Coletas",results:"Resultados",through_today:"Até hoje",association_review:"Vínculos a conferir",awaiting_receipt:"A receber",awaiting_review:"A avaliar",awaiting_booking:"A agendar",booked_today:"Agendadas hoje",planned_today:"Planejadas hoje",awaiting_trip:"A organizar viagem",awaiting_return:"A organizar retorno",requires_review:"A revisar",to_receive:"A receber",investigating:"Em investigação"};
const name=(k:string)=>labels[k]??"Informação";
function FactList({facts}:{facts:Facts}){return <dl className="mia-facts">{Object.entries(facts).map(([key,value])=>typeof value==="number"?<div key={key}><dt>{name(key)}</dt><dd>{value.toLocaleString("pt-BR")}</dd></div>:<div className="mia-fact-group" key={key}><dt>{name(key)}</dt><dd><FactList facts={value}/></dd></div>)}</dl>}
const journeyRoles:Record<string,string[]>={governance:["gov"],acs:["acs:agenda"],acs_care:["acs:care","acs:search","acs:demands"],ace:["ace:field"],epi_investigate:["epi:epi_investigate"],sanitary_inspect:["visa:sanitary_inspect"]};
type ChatJourney={id:string;label:string};
function AnswerView({answer,openSearch,journeys,openJourney,reprogram}:{answer:Answer;reprogram?:(target:MiaSearchTarget)=>void;openSearch?:()=>void;journeys:ChatJourney[];openJourney?:(id:string)=>void}){
 const message=answer.kind==="acs_missed"?"Estas são as buscas ativas em aberto por falta à consulta na sua microárea.":answer.kind==="unsupported"?"Ainda não consigo consultar esse detalhe ou executar essa atividade pelo chat. Use a jornada correspondente, se estiver disponível.":answer.kind==="clarify"?"Você pode me dizer qual atividade ou setor deseja consultar?":answer.sections.length?"Confira o que encontrei nas suas atividades disponíveis.":"Não identifiquei atividades disponíveis para essa consulta.";
 return <div className="mia-answer"><p>{message}</p>{answer.kind==="acs_missed"&&answer.missed&&<div className="mia-answer">{answer.missed.available?answer.missed.groups.map((g,i)=><article className="mia-fact-card" key={i}><strong>{g.context||"Minha microárea"}</strong>{g.items.length?g.items.map((item,index)=><div className="mia-missed-item" key={index}><strong>{item.name}</strong>{(item.preferred||item.reference)&&<small>{[item.preferred?("Nome de preferência: "+item.preferred):null,item.reference].filter(Boolean).join(" · ")}</small>}<small>{item.status} · {item.due?"Retorno "+item.due.split("-").reverse().join("/"):"Sem data de retorno"}</small>{reprogram&&item.target&&<button type="button" className="mia-chat-open" onClick={()=>reprogram(item.target!)}>Reprogramar busca</button>}</div>):<p>Não há buscas ativas desse tipo nos registros consultados.</p>}{g.partial&&<StatusVisual tone="attention">Há mais registros. Abra a jornada para conferir a lista completa.</StatusVisual>}</article>):<StatusVisual tone="attention">Nenhuma microárea com essa competência foi encontrada.</StatusVisual>}{openSearch&&<button type="button" className="mia-chat-open" onClick={openSearch}>Abrir busca ativa</button>}</div>}{answer.sections.map((s,i)=><article key={s.role+":"+i} className="mia-fact-card"><strong>{s.label}</strong><small>{s.context}{s.day?" · "+s.day.split("-").reverse().join("/"):""}</small>{s.state==="ready"?<FactList facts={s.facts}/>:<StatusVisual tone="attention">{s.state==="not_configured"?"Configuração pendente":s.state==="choose_location"?"Escolha a lotação na jornada":"Não foi possível consultar agora"}</StatusVisual>}{openJourney&&<div className="mia-next-actions">{(journeyRoles[s.role]??["ubs:"+s.role]).map(id=>journeys.find(j=>j.id===id)).filter((j):j is ChatJourney=>!!j).map(j=><button key={j.id} type="button" onClick={()=>openJourney(j.id)}>{j.label}</button>)}</div>}</article>)}{!!answer.unavailable.length&&<StatusVisual tone="attention">Uma parte das consultas não estava disponível.</StatusVisual>}<small className="mia-source">Interpretação: Qwen · Dados: consultas da MatrixIA</small></div>
}
export type MiaSearchEditor=(target:MiaSearchTarget,cancel:()=>void,done:()=>void)=>ReactNode;
export type MiaChatStatus=()=>Promise<{eligible:boolean;online:boolean}>;
export type MiaChatRequest=(question:string,signal:AbortSignal,previousId?:string)=>Promise<Answer>;
export function MiaConversation({actor,request,status,openSearch,journeys=[],openJourney,searchEditor}:{searchEditor?:MiaSearchEditor;actor:string;request:MiaChatRequest;status:MiaChatStatus;openSearch?:()=>void;journeys?:ChatJourney[];openJourney?:(id:string)=>void}){
 const [target,setTarget]=useState<MiaSearchTarget|null>(null);
 const [open,setOpen]=useState(false),[question,setQuestion]=useState(""),[asked,setAsked]=useState(""),[answer,setAnswer]=useState<Answer|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const serial=useRef(0),controller=useRef<AbortController|null>(null),previousId=useRef<string|undefined>(undefined);
 const [availability,setAvailability]=useState<{eligible:boolean;online:boolean}|null>(null);
 const statusRef=useRef(status);statusRef.current=status;
 useEffect(()=>{let alive=true;const refresh=async()=>{try{const value=await statusRef.current();if(alive){setAvailability(value.eligible?value:null);if(!value.eligible){clear();setOpen(false);}}}catch{if(alive){setAvailability(null);clear();setOpen(false);}}};void refresh();const timer=setInterval(refresh,30000);window.addEventListener("focus",refresh);return()=>{alive=false;clearInterval(timer);window.removeEventListener("focus",refresh)};},[actor]);
 function clear(){setTarget(null);previousId.current=undefined;controller.current?.abort();controller.current=null;serial.current++;setQuestion("");setAsked("");setAnswer(null);setError("");setBusy(false);}
 useEffect(()=>{const hidden=()=>{if(document.hidden){clear();setOpen(false);}};document.addEventListener("visibilitychange",hidden);return()=>{controller.current?.abort();serial.current++;document.removeEventListener("visibilitychange",hidden)}},[actor]);
 async function send(){
  const text=question.trim();if(busy||!text)return;
  const current=++serial.current;controller.current=new AbortController();setBusy(true);setError("");setTarget(null);setAnswer(null);setAsked(text);
  try{
   const result=await request(text,controller.current.signal,previousId.current);
   if(result?.engine!=="qwen3.5:4b"||!Array.isArray(result.sections)||!Array.isArray(result.unavailable))throw Error("Não foi possível confirmar a resposta.");
   if(current===serial.current){setAnswer(result);previousId.current=result.conversationId;setQuestion("");}
  }catch(e){if(current===serial.current)setError(e instanceof Error?e.message:"Não foi possível conversar agora.");}
  finally{if(current===serial.current){setBusy(false);controller.current=null;}}
 }
 if(!availability?.eligible)return null;
 return <div className="mia-conversation">
  {!open?<button type="button" className="mia-chat-open" onClick={()=>setOpen(true)}><MessageCircle size={19}/> Conversar com a MIA{!availability.online&&<span aria-label="Motor desconectado"> · Offline</span>}</button>:<section aria-label="Conversa com a MIA" className="mia-chat-panel">
   <div className="mia-chat-heading"><div><strong>Converse comigo</strong><small>Consulte suas atividades da Saúde e Governança.</small></div>{asked&&<button type="button" className="mia-cancel" onClick={clear}>Nova conversa</button>}<button type="button" className="mia-chat-close" aria-label="Fechar conversa" onClick={()=>{clear();setOpen(false)}}><X size={21}/></button></div>
   {!asked&&<p className="mia-chat-hint">Por exemplo: “O que tenho para fazer hoje?”</p>}
   <form onSubmit={e=>{e.preventDefault();void send()}}><input aria-label="Sua pergunta para MIA" placeholder="O que você precisa saber?" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} disabled={busy||!!target} autoComplete="off"/><button type="submit" aria-label="Enviar pergunta" disabled={busy||!!target||!question.trim()}><Send size={19}/></button></form>
   {busy&&<button type="button" className="mia-cancel" onClick={clear}>Cancelar pergunta</button>}
   {asked&&<p className="mia-user-message">{asked}</p>}
   {busy&&<p role="status">Conferindo sua pergunta…</p>}
   {target&&searchEditor?searchEditor(target,()=>setTarget(null),()=>{clear();}):answer&&<div aria-live="polite"><AnswerView reprogram={searchEditor&&openSearch?setTarget:undefined} answer={answer} journeys={journeys} openJourney={openJourney?id=>{clear();setOpen(false);openJourney(id);}:undefined} openSearch={openSearch?()=>{clear();setOpen(false);openSearch();}:undefined}/></div>}
   {error&&<div role="alert"><StatusVisual tone="error">{error}</StatusVisual><button type="button" onClick={()=>{setError("");setAsked("");setAnswer(null)}}>Cancelar</button></div>}

   <small>Ambiente de testes: use somente informações fictícias. A MIA não registra alterações sem sua confirmação.</small>
  </section>}
 </div>;
}
