import {WorkflowFeedback} from "./TransactionNotice";
import {useEffect,useRef,useState} from "react";
import type {PrivateSummary} from "./PrivateJourneySummary";
type Recipient={subject:string;name:string;login:string;origin_id:string;activation_revision:string;origin_label:string};
type Assignment={id:string;starts_at:string;ends_at:string};
export type Nomination={recipient:Recipient|null;assignments?:Assignment[];history?:{happened_at:string;action:string;result:string}[];history_more?:boolean;available?:boolean};
type Request=(op:string,body:Record<string,unknown>)=>Promise<unknown>;
type Lookup=(body:{offer_id:string;resource_id:string;login:string;purpose?:"history"})=>Promise<Nomination>;
type Pending={op:"grant"|"revoke";body:Record<string,unknown>&{intent:string}};
import {municipalMinute as dt,municipalInstant as iso} from "./municipalTime";
export function PrivateJourneySecretary({load,lookup,request,onPendingChange}:{load:()=>Promise<PrivateSummary>;lookup:Lookup;request:Request;onPendingChange?:(pending:boolean)=>void}){
 const [summary,setSummary]=useState<PrivateSummary|null>(null),[offer,setOffer]=useState(""),[unit,setUnit]=useState(""),[login,setLogin]=useState(""),[result,setResult]=useState<Nomination|null>(null),[start,setStart]=useState(""),[end,setEnd]=useState(""),[reason,setReason]=useState(""),[assignment,setAssignment]=useState(""),[confirm,setConfirm]=useState(false),[status,setStatus]=useState("Consultando…"),[busy,setBusy]=useState(true),[pending,setPending]=useState<Pending|null>(null),[retryable,setRetryable]=useState(false),[historyMode,setHistoryMode]=useState(false);
 const gen=useRef(0),lock=useRef(false),pendingRef=useRef<Pending|null>(null);
 const current=summary?.secretary_offers?.find(x=>x.id===offer),resource=current?.units.find(x=>x.id===unit),recipient=result?.recipient;
 const historical=historyMode||current?.available===false||result?.available===false;
 const clear=()=>{setResult(null);setAssignment("");setConfirm(false)};
 async function refresh(message=""){
  const seq=++gen.current;setSummary(null);clear();setOffer("");setUnit("");setHistoryMode(false);setLogin("");setReason("");setBusy(true);setStatus(message||"Consultando…");
  try{const value=await load();if(seq!==gen.current)return;if(!value.managed.length)throw Error("Sem competência");setSummary(value);setStatus(message)}
  catch{if(seq===gen.current)setStatus(message?message+" Não foi possível atualizar as ofertas.":"Não foi possível confirmar as ofertas da sua secretaria.")}
  finally{if(seq===gen.current)setBusy(false)}
 }
 useEffect(()=>{onPendingChange?.(!!pending);return()=>onPendingChange?.(false)},[pending,onPendingChange]);
 useEffect(()=>{void refresh();return()=>{gen.current++}},[load]);
 const selectOffer=(id:string)=>{clear();setOffer(id);setUnit("");setHistoryMode(false);const o=summary?.secretary_offers?.find(x=>x.id===id);if(o&&summary){setStart(dt(summary.as_of));setEnd(dt(o.ends_at))}};
 async function find(){
  if(lock.current||pendingRef.current||!current||!resource||!/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(login.trim().toLowerCase()))return;
  lock.current=true;setBusy(true);clear();setStatus("Consultando servidor…");const seq=++gen.current;
  try{const found=await lookup({offer_id:current.id,resource_id:resource.id,login:login.trim().toLowerCase(),...(historical?{purpose:"history" as const}:{})});if(gen.current!==seq)return;setResult(found);setStatus(found.recipient?"Confira o servidor encontrado e sua origem.":"Nenhum servidor elegível foi encontrado.")}
  catch{if(gen.current===seq){clear();setStatus("Não foi possível confirmar o servidor e a competência. Atualize a consulta.")}}
  finally{lock.current=false;if(gen.current===seq)setBusy(false)}
 }
 async function persist(p:Pending,retrying=false){
  try{const r=await request(p.op,p.body) as {intent?:string;operation?:string};if(r.intent!==p.body.intent||r.operation!==p.op)throw Error("Recibo ausente");pendingRef.current=null;setPending(null);await refresh("Gravação confirmada.")}
  catch(e){if((e as {status?:number})?.status===403&&!retrying){pendingRef.current=null;setPending(null);await refresh("Operação indisponível. Confira a competência atual.");}else{setRetryable(false);clear();setStatus("Resultado não confirmado. Consulte o recibo antes de repetir.")}}
 }
 function submit(op:Pending["op"],body:Record<string,unknown>){
  if(lock.current||pendingRef.current||!confirm||!recipient||!current||!resource||(op==="grant"&&historical))return;
  const p={op,body:{...body,intent:crypto.randomUUID()}};pendingRef.current=p;setPending(p);setStatus("Confirmando gravação…");setRetryable(false);setConfirm(false);lock.current=true;setBusy(true);void persist(p).finally(()=>{lock.current=false;setBusy(false)});
 }
 async function receipt(){const p=pendingRef.current;if(!p||lock.current)return;lock.current=true;setBusy(true);
  try{const r=await request("receipt",{intent:p.body.intent}) as {completed?:boolean;closed?:boolean;operation?:string};if(r.completed===true&&r.operation===p.op){pendingRef.current=null;setPending(null);await refresh("Gravação confirmada pelo recibo.");}else if(r.completed===false&&r.closed===true&&r.operation===p.op){pendingRef.current=null;setPending(null);setRetryable(false);await refresh("Intenção encerrada. Nenhuma gravação foi realizada por ela.");}else if(r.completed===false&&r.closed===undefined){setRetryable(true);setStatus("Recibo ainda não confirmado. Reenvie somente a mesma solicitação.")}else{setRetryable(false);setStatus("Recibo inconsistente. Não crie nova solicitação.")}}
  catch{setRetryable(false);setStatus("Recibo indisponível. Não crie nova solicitação.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function retry(){const p=pendingRef.current;if(!p||!retryable||lock.current)return;lock.current=true;setBusy(true);setRetryable(false);await persist(p,true);lock.current=false;setBusy(false)}
 const validPeriod=Boolean(current&&summary&&iso(start)&&iso(end)&&+new Date(iso(start))>=+new Date(current.starts_at)&&+new Date(iso(end))<=+new Date(current.ends_at)&&+new Date(iso(start))<+new Date(iso(end))&&+new Date(iso(end))>+new Date(summary.as_of));
 const edit=()=>setConfirm(false);
 return <section className="card g03-management" aria-label="Gestão do secretário" aria-busy={busy}>
 <header><h2>Distribuir jornadas</h2><button disabled={busy||!!pending} onClick={()=>void refresh()}>Atualizar ofertas</button></header>
 <p>Distribua somente jornadas disponibilizadas à sua secretaria, respeitando o escopo e a vigência.</p><WorkflowFeedback text={status} busy={busy}/>
 {pending&&!busy&&<div role="alert"><p>Há uma gravação a conferir.</p><button disabled={busy} onClick={()=>void receipt()}>Conferir recibo</button><button disabled={busy||!retryable} onClick={()=>void retry()}>Reenviar a mesma solicitação</button></div>}
 {summary&&<fieldset disabled={busy||!!pending}>
 {summary.secretary_offers?.length?<><label>Jornada disponibilizada<select aria-label="Jornada disponibilizada" value={offer} onChange={e=>selectOffer(e.target.value)}><option value="">Selecione</option>{summary.secretary_offers.map(x=><option key={x.id} value={x.id}>{x.label} · Versão {x.version} · {x.destination}{!x.available?" · Somente histórico":""}</option>)}</select></label>
 <label>Unidade<select aria-label="Unidade" value={unit} onChange={e=>{setUnit(e.target.value);clear()}}><option value="">Selecione</option>{current?.units.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
 {current?.available&&<label className="g03-history-toggle"><input type="checkbox" checked={historyMode} onChange={e=>{setHistoryMode(e.target.checked);clear()}}/> Consultar histórico individual</label>}{current?.available===false&&<p>Oferta indisponível para novas atribuições. É possível consultar ou revogar registros existentes.</p>}
 <label>Login completo do servidor<input aria-label="Login completo do servidor" value={login} onChange={e=>{setLogin(e.target.value);clear()}} maxLength={48}/></label>
 <button disabled={!current||!resource||!/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(login.trim().toLowerCase())} onClick={()=>void find()}>Localizar servidor</button>
 {recipient&&<section><h3>Servidor selecionado</h3><p>{recipient.name} · {recipient.login} · Origem: {recipient.origin_label}</p>
 <label>Concessão existente<select aria-label="Concessão existente" value={assignment} onChange={e=>{setAssignment(e.target.value);edit()}}><option value="">{historical?"Selecione uma concessão para revogar":"Nova concessão"}</option>{result?.assignments?.map(x=><option key={x.id} value={x.id}>De {dt(x.starts_at).replace("T"," ")} até {dt(x.ends_at).replace("T"," ")} (horário municipal)</option>)}</select></label>
 {!assignment&&!historical&&<div className="g03-fields"><label>Início (horário municipal)<input type="datetime-local" aria-label="Início" value={start} onChange={e=>{setStart(e.target.value);edit()}}/></label><label>Fim exclusivo (horário municipal)<input type="datetime-local" aria-label="Fim" value={end} onChange={e=>{setEnd(e.target.value);edit()}}/></label></div>}
 {(!historical||!!assignment)&&<><label>Justificativa<input aria-label="Justificativa" value={reason} maxLength={200} onChange={e=>{setReason(e.target.value);edit()}}/></label>
 <label className="g03-consent"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Revisei o servidor, a atividade e o escopo.</label></>}
 {assignment?<button className="primary" disabled={!confirm||reason.trim().length<2} onClick={()=>submit("revoke",{assignment_id:assignment,reason:reason.trim(),confirmed:true})}>Revogar concessão</button>:historical?null:<button className="primary" disabled={!confirm||!validPeriod||reason.trim().length<2} onClick={()=>current&&resource&&submit("grant",{offer_id:current.id,resource_id:resource.id,recipient:recipient.subject,origin_id:recipient.origin_id,activation_revision:recipient.activation_revision,starts_at:iso(start),ends_at:iso(end),reason:reason.trim(),confirmed:true})}>Confirmar atribuição</button>}
 {historical&&<section aria-label="Histórico individual"><h3>Histórico individual comprovado</h3>{result?.history?.length?result.history.map((e,i)=><p key={i}>{e.action==="grant"?"Atribuição concedida":e.action==="revoke"?"Atribuição revogada":"Evento não identificado"} · {dt(e.happened_at).replace("T"," ")} · horário municipal · {e.result==="confirmed"?"Confirmada":"Resultado não confirmado"}</p>):<p>Nenhum evento com vínculo documental comprovado.</p>}{result?.history_more&&<p>Consulta limitada aos últimos 25 registros comprovados.</p>}</section>}
 </section>}</>:<p>Nenhuma oferta disponível para sua secretaria.</p>}
 </fieldset>}
 </section>;
}
