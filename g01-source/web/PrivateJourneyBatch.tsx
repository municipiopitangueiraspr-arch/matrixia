import {WorkflowFeedback} from "./TransactionNotice";
import {useEffect,useRef,useState} from "react";
import type {PrivateSummary} from "./PrivateJourneySummary";
import type {Nomination} from "./PrivateJourneySecretary";
import {runPrivateBatch,type BatchItem,type BatchResult} from "./privateBatch";
type Request=(op:string,b:Record<string,unknown>)=>Promise<unknown>;
type Lookup=(b:{offer_id:string;resource_id:string;login:string})=>Promise<Nomination>;
import {municipalMinute as dt,municipalInstant as iso} from "./municipalTime";
export function PrivateJourneyBatch({load,lookup,request,onPendingChange}:{load:()=>Promise<PrivateSummary>;lookup:Lookup;request:Request;onPendingChange?:(pending:boolean)=>void}){
 const [summary,setSummary]=useState<PrivateSummary|null>(null),[offer,setOffer]=useState(""),[unit,setUnit]=useState(""),[login,setLogin]=useState(""),[found,setFound]=useState<BatchItem|null>(null),[selected,setSelected]=useState<BatchItem[]>([]),[start,setStart]=useState(""),[end,setEnd]=useState(""),[reason,setReason]=useState(""),[review,setReview]=useState(false),[status,setStatus]=useState("Consultando…"),[busy,setBusy]=useState(true),[results,setResults]=useState<BatchResult[]>([]);
 const mounted=useRef(false),lock=useRef(false),generation=useRef(0);
 const current=summary?.secretary_offers?.find(x=>x.id===offer&&x.available),resource=current?.units.find(x=>x.id===unit);
 const pending=results.find(x=>x.status==="A conferir"),finished=results.length>0;
 useEffect(()=>{onPendingChange?.(busy||!!pending);return()=>onPendingChange?.(false)},[busy,pending,onPendingChange]);
 async function refresh(){
  const seq=++generation.current;setBusy(true);setSummary(null);setFound(null);setSelected([]);setOffer("");setUnit("");setLogin("");setReason("");setReview(false);setStatus("Consultando…");setResults([]);
  try{const s=await load();if(mounted.current&&generation.current===seq){if(!s.managed.length)throw Error("Sem competência.");setSummary(s);setStatus("")}}
  catch{if(mounted.current&&generation.current===seq)setStatus("Não foi possível consultar as ofertas da sua competência.")}
  finally{if(mounted.current&&generation.current===seq)setBusy(false)}
 }
 useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;generation.current++}},[load]);
 const clearSelection=()=>{setFound(null);setSelected([]);setReview(false);setLogin("")};
 const validPeriod=Boolean(current&&summary&&iso(start)&&iso(end)&&+new Date(iso(start))>=+new Date(current.starts_at)&&+new Date(iso(end))<=+new Date(current.ends_at)&&+new Date(iso(start))<+new Date(iso(end))&&+new Date(iso(end))>+new Date(summary.as_of));
 async function find(){
  if(lock.current||finished||!current||!resource||!/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(login.trim().toLowerCase()))return;
  const seq=++generation.current;lock.current=true;setBusy(true);setFound(null);setReview(false);setStatus("Consultando servidor…");
  try{const r=await lookup({offer_id:current.id,resource_id:resource.id,login:login.trim().toLowerCase()});if(mounted.current&&generation.current===seq){setFound(r.recipient);setStatus(r.recipient?"Confira a identidade antes de adicionar.":"Nenhum servidor elegível encontrado.")}}
  catch{if(mounted.current&&generation.current===seq)setStatus("Não foi possível confirmar o servidor.")}
  finally{lock.current=false;if(mounted.current&&generation.current===seq)setBusy(false)}
 }
 function add(){if(!found||selected.some(x=>x.subject===found.subject)||selected.length>=10)return;setSelected([...selected,found]);setFound(null);setLogin("");setReview(false);setStatus("Servidor incluído na seleção.")}
 async function submit(){
  if(lock.current||finished||!review||selected.length<2||!current||!resource||!validPeriod||reason.trim().length<2)return;
  lock.current=true;setBusy(true);setReview(false);setStatus("Confirmando as atribuições em sequência…");
  const snapshot=selected.map(x=>({...x})),body={offer_id:current.id,resource_id:resource.id,starts_at:iso(start),ends_at:iso(end),reason:reason.trim()};
  try{const out=await runPrivateBatch({selected:snapshot,body,request,nextIntent:()=>crypto.randomUUID(),canContinue:()=>mounted.current,update:r=>{if(mounted.current)setResults(r)}});
   if(mounted.current)setStatus(out.some(r=>r.status==="A conferir")?"Lote interrompido. Confira a gravação pendente antes de novas ações.":"Confira o resultado individual de cada servidor.");}
  catch{if(mounted.current)setStatus("Não foi possível concluir o lote. Confira os resultados.")}
  finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 async function confirmReceipt(){
  if(!pending?.intent||lock.current)return;
  lock.current=true;setBusy(true);
  try{const r=await request("receipt",{intent:pending.intent}) as {completed?:boolean;closed?:boolean;operation?:string};
   if(r.completed===true&&r.operation==="grant"){setResults(old=>old.map(x=>x.subject===pending.subject&&x.intent===pending.intent?{...x,status:"Confirmada"}:x));setStatus("Comprovante confirmado. Os itens não iniciados não foram reenviados.")}
   else if(r.completed===false&&r.closed===true&&r.operation==="grant"){setResults(old=>old.map(x=>x.subject===pending.subject&&x.intent===pending.intent?{...x,status:"Encerrada"}:x));setStatus("Intenção encerrada sem gravação. Itens não iniciados não foram reenviados.")}
   else setStatus("Comprovante ainda não confirmado. Não inicie novo lote.");}
  catch{setStatus("Comprovante indisponível. Não repita a gravação.")}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="card g03-management" aria-label="Atribuir jornadas em lote" aria-busy={busy}>
 <header><h2>Atribuir jornadas em lote</h2></header>
 <p>Selecione de 2 a 10 servidores para a mesma oferta, unidade e vigência. Cada atribuição tem seu próprio resultado.</p><WorkflowFeedback text={status} busy={busy}/>
 {summary&&!finished&&<fieldset disabled={busy}>
 <label>Jornada disponibilizada<select aria-label="Jornada do lote" value={offer} onChange={e=>{clearSelection();setOffer(e.target.value);setUnit("");const x=summary.secretary_offers?.find(o=>o.id===e.target.value);if(x){setStart(dt(summary.as_of));setEnd(dt(x.ends_at))}}}><option value="">Selecione</option>{summary.secretary_offers?.filter(x=>x.available).map(x=><option key={x.id} value={x.id}>{x.label} · Versão {x.version} · {x.destination}</option>)}</select></label>
 <label>Unidade<select aria-label="Unidade do lote" value={unit} onChange={e=>{clearSelection();setUnit(e.target.value)}}><option value="">Selecione</option>{current?.units.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 <label>Login completo do servidor<input aria-label="Login para o lote" value={login} maxLength={48} onChange={e=>{setLogin(e.target.value);setFound(null);setReview(false)}}/></label>
 <button disabled={!current||!resource||selected.length>=10||!/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(login.trim().toLowerCase())} onClick={()=>void find()}>Localizar para o lote</button>
 {found&&<div className="g03-row"><span>{found.name} · {found.login} · Origem: {found.origin_label}</span><button disabled={selected.some(x=>x.subject===found.subject)||selected.length>=10} onClick={add}>Adicionar ao lote</button></div>}
 <h3>Servidores selecionados ({selected.length})</h3>
 {selected.map(x=><div key={x.subject} className="g03-row"><span>{x.name} · {x.login} · Origem: {x.origin_label}</span><button onClick={()=>{setSelected(selected.filter(y=>y.subject!==x.subject));setReview(false)}}>Remover {x.name}</button></div>)}
 <div className="g03-fields"><label>Início (horário municipal)<input aria-label="Início do lote" type="datetime-local" value={start} onChange={e=>{setStart(e.target.value);setReview(false)}}/></label><label>Fim exclusivo (horário municipal)<input aria-label="Fim do lote" type="datetime-local" value={end} onChange={e=>{setEnd(e.target.value);setReview(false)}}/></label></div>
 <label>Justificativa<input aria-label="Justificativa do lote" maxLength={200} value={reason} onChange={e=>{setReason(e.target.value);setReview(false)}}/></label>
 <label className="g03-consent"><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/> Revisei todos os servidores, a oferta, a unidade e o período.</label>
 <button className="primary" disabled={!review||selected.length<2||!validPeriod||reason.trim().length<2} onClick={()=>void submit()}>Confirmar lote</button></fieldset>}
 {finished&&<section aria-label="Resultado do lote"><h3>Resultado individual</h3>{results.map(x=><div key={x.subject} className="g03-row"><span>{selected.find(y=>y.subject===x.subject)?.name||"Servidor selecionado"}</span><strong>{x.status}</strong></div>)}
 {pending?<button disabled={busy} onClick={()=>void confirmReceipt()}>Conferir comprovante do lote</button>:<button disabled={busy} onClick={()=>void refresh()}>Preparar novo lote</button>}</section>}
 </section>;
}
