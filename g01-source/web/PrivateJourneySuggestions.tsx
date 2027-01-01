import {WorkflowFeedback} from "./TransactionNotice";
import {useEffect,useRef,useState} from "react";
import type {PrivateSummary} from "./PrivateJourneySummary";
type Suggestion={id:string;job_label:string;label:string;version:number;unit_label:string;available:boolean};
type Request=(op:string,body:Record<string,unknown>)=>Promise<unknown>;
type Pending={op:"suggestion_save"|"suggestion_remove";body:Record<string,unknown>&{intent:string}};
export function PrivateJourneySuggestions({load,request,onPendingChange}:{load:()=>Promise<PrivateSummary>;request:Request;onPendingChange?:(pending:boolean)=>void}){
 const [summary,setSummary]=useState<PrivateSummary|null>(null),[job,setJob]=useState(""),[dest,setDest]=useState(""),[offer,setOffer]=useState(""),[unit,setUnit]=useState(""),[rows,setRows]=useState<Suggestion[]|null>(null),[more,setMore]=useState(false),[reason,setReason]=useState(""),[remove,setRemove]=useState(""),[confirm,setConfirm]=useState(false),[status,setStatus]=useState("Consultando…"),[busy,setBusy]=useState(true),[pending,setPending]=useState<Pending|null>(null);
 const mounted=useRef(false),lock=useRef(false);
 const currentDest=summary?.managed_destinations?.find(x=>x.code===dest);
 const options=summary?.secretary_offers?.filter(x=>x.available&&x.destination_code===currentDest?.code)||[];
 const current=options.find(x=>x.id===offer),resource=current?.units.find(x=>x.id===unit);
 const validJob=job.trim().length>=2&&job.trim().length<=80;
 const edit=()=>{setConfirm(false);setRows(null);setRemove("");setReason("");setMore(false)};
 async function refresh(){setBusy(true);setRows(null);setSummary(null);setStatus("Consultando…");
  try{const s=await load();if(mounted.current){if(!s.managed.length)throw Error("Sem competência");setSummary(s);setStatus("")}}
  catch{if(mounted.current)setStatus("Não foi possível confirmar a competência.")}
  finally{if(mounted.current)setBusy(false)}
 }
 useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false}},[load]);
 useEffect(()=>{onPendingChange?.(busy||!!pending);return()=>onPendingChange?.(false)},[busy,pending,onPendingChange]);
 async function list(message=""){
  if(!currentDest||!validJob)return;
  setRows(null);setMore(false);setRemove("");setConfirm(false);
  try{const r=await request("suggestion_list",{destination:currentDest.code,job_label:job.trim()}) as {suggestions:Suggestion[];more:boolean};if(mounted.current){setRows(r.suggestions);setMore(r.more);setStatus(message||"Consulta confirmada.")}}
  catch{if(mounted.current)setStatus(message?message+" Consulta indisponível.":"Não foi possível confirmar as sugestões.")}
 }
 async function consult(){if(lock.current||pending)return;lock.current=true;setBusy(true);await list();lock.current=false;setBusy(false)}
 async function save(op:Pending["op"],fields:Record<string,unknown>){
  if(lock.current||pending||!confirm||!currentDest||!validJob)return;
  const p={op,body:{...fields,confirmed:true,intent:crypto.randomUUID()}};lock.current=true;setBusy(true);setPending(p);setConfirm(false);
  try{const r=await request(op,p.body) as {intent?:string;operation?:string};if(r.intent!==p.body.intent||r.operation!==op)throw Error("Recibo ausente");setPending(null);await list("Sugestão atualizada. Nenhum acesso foi concedido.")}
  catch(e){if((e as {status?:number})?.status===403){setPending(null);await list("Operação não autorizada.")}else setStatus("Gravação não confirmada. Confira o recibo antes de continuar.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function receipt(){if(lock.current||!pending)return;lock.current=true;setBusy(true);
  try{const r=await request("receipt",{intent:pending.body.intent}) as {completed?:boolean;closed?:boolean;operation?:string};if(r.completed===true&&r.operation===pending.op){setPending(null);await list("Gravação confirmada. Nenhum acesso foi concedido.")}else if(r.completed===false&&r.closed===true&&r.operation===pending.op){setPending(null);await list("Intenção encerrada. Nenhuma gravação foi realizada por ela.")}else setStatus("Comprovante ainda não confirmado. Não repita a operação.")}
  catch{setStatus("Comprovante indisponível. Não repita a operação.")}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="card g03-management" aria-label="Modelos sugeridos por cargo" aria-busy={busy}><header><h2>Modelos sugeridos por cargo</h2></header><p>Um modelo recomenda jornadas. Nenhuma pessoa recebe acesso por possuir esse cargo. Não inclua dados pessoais no nome do modelo.</p><WorkflowFeedback text={status} busy={busy}/>
 {pending&&<button disabled={busy} onClick={()=>void receipt()}>Conferir recibo do modelo</button>}
 {summary&&<fieldset disabled={busy||!!pending}>
 <label>Secretaria<select aria-label="Secretaria do modelo" value={dest} onChange={e=>{setDest(e.target.value);setOffer("");setUnit("");edit()}}><option value="">Selecione</option>{summary.managed_destinations?.map(x=><option value={x.code} key={x.code}>{x.label}</option>)}</select></label>
 <label>Cargo ou função<input aria-label="Cargo do modelo" maxLength={80} value={job} onChange={e=>{setJob(e.target.value);edit()}}/></label>
 <button disabled={!currentDest||!validJob} onClick={()=>void consult()}>Consultar sugestões</button>
 {rows&&<section><h3>Sugestões do cargo</h3>{rows.length?rows.map(r=><div className="g03-row" key={r.id}><span>{r.label} · Versão {r.version} · {r.unit_label} · {r.available?"Disponível para revisão":"Oferta indisponível"}</span><button disabled={remove===r.id} onClick={()=>{setRemove(r.id);setConfirm(false)}}>Selecionar para retirar</button></div>):<p>Nenhuma sugestão encontrada.</p>}{more&&<p>Consulta limitada a 25 sugestões.</p>}</section>}
 {remove?<><label>Justificativa<input aria-label="Justificativa da retirada" value={reason} maxLength={200} onChange={e=>{setReason(e.target.value);setConfirm(false)}}/></label><button onClick={()=>{setRemove("");setConfirm(false)}}>Cancelar retirada</button></>:<><label>Jornada sugerida<select aria-label="Oferta do modelo" value={offer} onChange={e=>{setOffer(e.target.value);setUnit("");setConfirm(false)}}><option value="">Selecione</option>{options.map(x=><option value={x.id} key={x.id}>{x.label} · Versão {x.version}</option>)}</select></label><label>Unidade<select aria-label="Unidade do modelo" value={unit} onChange={e=>{setUnit(e.target.value);setConfirm(false)}}><option value="">Selecione</option>{current?.units.map(x=><option value={x.id} key={x.id}>{x.label}</option>)}</select></label></>}
 <label className="g03-consent"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirmo a alteração deste modelo de sugestão.</label>
 {remove?<button className="primary" disabled={!confirm||reason.trim().length<2} onClick={()=>void save("suggestion_remove",{suggestion_id:remove,reason:reason.trim()})}>Retirar sugestão</button>:<button className="primary" disabled={!currentDest||!current||!resource||!validJob||!confirm} onClick={()=>current&&resource&&void save("suggestion_save",{offer_id:current.id,resource_id:resource.id,job_label:job.trim()})}>Salvar sugestão</button>}
 </fieldset>}
 </section>;
}
