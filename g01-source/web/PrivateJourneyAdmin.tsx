import {WorkflowFeedback} from "./TransactionNotice";
import {useEffect,useRef,useState} from "react";
import type {PrivateSummary} from "./PrivateJourneySummary";
type Request=(operation:string,body:Record<string,unknown>)=>Promise<unknown>;
type Pending={op:"draft"|"publish"|"offer"|"suspend"|"resume_review"|"block"|"retire"|"withdraw";body:Record<string,unknown>&{intent:string}};
import {municipalMinute as format,municipalInstant as iso} from "./municipalTime";
export function PrivateJourneyAdmin({load,request,onPendingChange}:{load:()=>Promise<PrivateSummary>;request:Request;onPendingChange?:(pending:boolean)=>void}){
 const [data,setData]=useState<PrivateSummary|null>(null),[busy,setBusy]=useState(true),[status,setStatus]=useState("Consultando…");
 const [pending,setPending]=useState<Pending|null>(null),[canRetry,setCanRetry]=useState(false),[confirm,setConfirm]=useState(false);
 const [draft,setDraft]=useState(""),[label,setLabel]=useState(""),[publication,setPublication]=useState(""),[published,setPublished]=useState(""),[dest,setDest]=useState(""),[unit,setUnit]=useState(""),[start,setStart]=useState(""),[end,setEnd]=useState(""),[lifecycle,setLifecycle]=useState(""),[withdraw,setWithdraw]=useState(""),[reason,setReason]=useState("");
 const lock=useRef(false),generation=useRef(0),pendingRef=useRef<Pending|null>(null);
 const reset=()=>{setConfirm(false);setDraft("");setLabel("");setPublication("");setPublished("");setDest("");setUnit("");setLifecycle("");setWithdraw("");setReason("")};
 async function refresh(verified=false){
  const seq=++generation.current;setConfirm(false);setData(null);setBusy(true);setStatus(verified?"Gravação confirmada. Atualizando consulta…":"Consultando…");
  try{const value=await load();if(seq!==generation.current)return;if(!value.admin)throw Error("Sem competência");setData(value);
   setStart(format(value.as_of));setEnd(format(new Date(+new Date(value.as_of)+86400000).toISOString()));setStatus(verified?"Gravação confirmada. Consulta atualizada.":"");
  }catch{if(seq===generation.current)setStatus(verified?"Gravação confirmada, mas não foi possível atualizar a consulta.":"Não foi possível confirmar a competência administrativa.")}
  finally{if(seq===generation.current)setBusy(false)}
 }
 useEffect(()=>{onPendingChange?.(!!pending);return()=>onPendingChange?.(false)},[pending,onPendingChange]);
 useEffect(()=>{void refresh();return()=>{generation.current++}},[load]);
 const save=async(p:Pending,isRetry=false)=>{
  try{const result=await request(p.op,p.body) as {intent?:string;operation?:string};if(result.intent!==p.body.intent||result.operation!==p.op)throw Error("Recibo ausente");
   pendingRef.current=null;setPending(null);reset();await refresh(true);
  }catch(e){const code=(e as {status?:number})?.status;if(code===403&&!isRetry){pendingRef.current=null;setPending(null);reset();await refresh();setStatus("Operação não autorizada. Confira os dados atualizados.");}else{setCanRetry(false);setStatus("Gravação não confirmada. Consulte o recibo antes de repetir.");}}
 };
 function submit(op:Pending["op"],body:Record<string,unknown>){
  if(lock.current||pendingRef.current||!data?.admin||!confirm)return;
  const p={op,body:{...body,intent:crypto.randomUUID()}};pendingRef.current=p;setPending(p);setStatus("Confirmando gravação…");setCanRetry(false);lock.current=true;setBusy(true);setConfirm(false);
  void save(p).finally(()=>{lock.current=false;setBusy(false)});
 }
 async function checkReceipt(){
  const p=pendingRef.current;if(!p||lock.current)return;
  lock.current=true;setBusy(true);
  try{const r=await request("receipt",{intent:p.body.intent}) as {completed?:boolean;closed?:boolean;operation?:string};
   if(r.completed===true&&r.operation===p.op){pendingRef.current=null;setPending(null);reset();await refresh(true);}
   else if(r.completed===false&&r.closed===true&&r.operation===p.op){pendingRef.current=null;setPending(null);setCanRetry(false);reset();await refresh();setStatus("Intenção encerrada. Nenhuma gravação foi realizada por ela.");}
   else if(r.completed===false&&r.closed===undefined){setCanRetry(true);setStatus("Recibo ainda não confirmado. A mesma solicitação pode ser reenviada sem criar nova intenção.");}else{setCanRetry(false);setStatus("Recibo indisponível ou inconsistente. Não repita com uma nova intenção.");}
  }catch{setCanRetry(false);setStatus("Recibo indisponível. Não repita com uma nova intenção.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function retry(){const p=pendingRef.current;if(!p||lock.current||!canRetry)return;lock.current=true;setCanRetry(false);setBusy(true);await save(p,true);lock.current=false;setBusy(false)}
 const key=(x:{code:string;version:number})=>JSON.stringify([x.code,x.version]);
 const draftOption=data?.draft_options?.find(x=>key(x)===draft);
 const publishOptions=data?.catalog.filter(x=>x.available&&["development","updating"].includes(x.state)&&x.version===(x.current_version??0)+1)||[];
 const publishOption=publishOptions.find(x=>key(x)===publication);
 const offerOptions=data?.catalog.filter(x=>x.available&&["published","updating"].includes(x.state)&&x.version===x.current_version)||[];
 const offerOption=offerOptions.find(x=>key(x)===published);
 const permittedDestinations=data?.destinations?.filter(x=>!offerOption?.code.startsWith("saude.")||x.code==="saude_vigilancia_sanitaria");
 const selectedDest=permittedDestinations?.find(x=>x.code===dest),selectedUnit=selectedDest?.units.find(x=>x.id===unit);
 const validPeriod=Boolean(iso(start)&&iso(end)&&+new Date(iso(start))<+new Date(iso(end))&&data&&+new Date(iso(end))>+new Date(data.as_of));
 const [action,setAction]=useState<"draft"|"publish"|"offer"|"lifecycle"|"withdraw">("draft");
 const lifeKey=(x:{op:string;code:string;version:number})=>JSON.stringify([x.op,x.code,x.version]);
 const lifeOption=data?.lifecycle_options?.find(x=>lifeKey(x)===lifecycle);
 const withdrawal=data?.withdraw_options?.find(x=>x.id===withdraw);
 const lifeLabels={suspend:"Suspender novos inícios",resume_review:"Reabrir para revisão dos secretários",block:"Bloquear versão",retire:"Encerrar jornada"};
 const edit=()=>setConfirm(false);
 return <section className="card g03-management" aria-label="Administração privada de jornadas" aria-busy={busy}>
 <header><h2>Administração de jornadas</h2><button disabled={busy||!!pending} onClick={()=>void refresh()}>Atualizar administração</button></header>
 <p>Prepare somente implementações revisadas. A publicação de uma versão não atribui acesso aos servidores.</p>
 <WorkflowFeedback text={status} busy={busy}/>
 {pending&&!busy&&<div role="alert"><p>Há uma gravação a conferir antes de novas ações.</p><button disabled={busy} onClick={()=>void checkReceipt()}>Conferir recibo</button><button disabled={busy||!canRetry} onClick={()=>void retry()}>Reenviar a mesma solicitação</button></div>}
 {data?.admin&&<fieldset disabled={busy||!!pending}>
 <label>O que deseja fazer?<select aria-label="Ação de administração" value={action} onChange={e=>{setAction(e.target.value as typeof action);edit()}}><option value="draft">Preparar versão</option><option value="publish">Publicar versão revisada</option><option value="offer">Disponibilizar por unidade</option><option value="lifecycle">Suspender, reabrir, bloquear ou encerrar</option><option value="withdraw">Retirar oferta</option></select></label>
 {action==="draft"&&<section><h3>Preparar versão</h3>{data.draft_options?.length?<><label>Implementação revisada<select aria-label="Implementação revisada" value={draft} onChange={e=>{setDraft(e.target.value);edit()}}><option value="">Selecione</option>{data.draft_options.map(x=><option key={key(x)} value={key(x)}>{x.label} · Versão {x.version}</option>)}</select></label><label>Nome da jornada<input aria-label="Nome da jornada" value={label} maxLength={100} onChange={e=>{setLabel(e.target.value);edit()}}/></label></>:<p>Nenhuma nova implementação revisada disponível.</p>}</section>}
 {action==="publish"&&<section><h3>Publicar versão revisada</h3>{publishOptions.length?<label>Versão para publicar<select aria-label="Versão para publicar" value={publication} onChange={e=>{setPublication(e.target.value);edit()}}><option value="">Selecione</option>{publishOptions.map(x=><option key={key(x)} value={key(x)}>{x.label} · Versão {x.version}</option>)}</select></label>:<p>Nenhuma versão aguardando publicação.</p>}</section>}
 {action==="offer"&&<section><h3>Disponibilizar por unidade</h3>{offerOptions.length?<><label>Versão publicada<select aria-label="Versão publicada" value={published} onChange={e=>{setPublished(e.target.value);setDest("");setUnit("");edit()}}><option value="">Selecione</option>{offerOptions.map(x=><option key={key(x)} value={key(x)}>{x.label} · Versão {x.version}</option>)}</select></label><label>Secretaria<select aria-label="Secretaria" value={dest} onChange={e=>{setDest(e.target.value);setUnit("");edit()}}><option value="">Selecione</option>{permittedDestinations?.map(x=><option key={x.code} value={x.code}>{x.label}</option>)}</select></label><label>Unidade<select aria-label="Unidade" value={unit} onChange={e=>{setUnit(e.target.value);edit()}}><option value="">Selecione</option>{selectedDest?.units.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><div className="g03-fields"><label>Início (horário municipal)<input type="datetime-local" aria-label="Início" value={start} onChange={e=>{setStart(e.target.value);edit()}}/></label><label>Fim exclusivo (horário municipal)<input type="datetime-local" aria-label="Fim" value={end} onChange={e=>{setEnd(e.target.value);edit()}}/></label></div></>:<p>Nenhuma versão publicada está disponível.</p>}</section>}
 {action==="lifecycle"&&<section><h3>Ciclo de vida</h3>{data.lifecycle_options?.length?<><label>Alteração<select aria-label="Alteração de ciclo de vida" value={lifecycle} onChange={e=>{setLifecycle(e.target.value);edit()}}><option value="">Selecione</option>{data.lifecycle_options.map(x=><option key={lifeKey(x)} value={lifeKey(x)}>{lifeLabels[x.op]} · {x.label} · Versão {x.version}</option>)}</select></label><p>Na suspensão, ofertas e atribuições anteriores ficam no histórico. Reabrir exige nova oferta e atribuição revisada pelo secretário. Nenhum acesso antigo retorna.</p></>:<p>Nenhuma alteração disponível.</p>}</section>}
 {action==="withdraw"&&<section><h3>Retirar oferta</h3>{data.withdraw_options?.length?<label>Oferta institucional<select aria-label="Oferta para retirar" value={withdraw} onChange={e=>{setWithdraw(e.target.value);edit()}}><option value="">Selecione</option>{data.withdraw_options.map(x=><option key={x.id} value={x.id}>{x.label} · Versão {x.version} · {x.destination}</option>)}</select></label>:<p>Nenhuma oferta disponível para retirada.</p>}</section>}
 {(action==="lifecycle"||action==="withdraw")&&<label>Justificativa<input aria-label="Justificativa" maxLength={200} value={reason} onChange={e=>{setReason(e.target.value);edit()}}/></label>}
 <label className="g03-consent"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Revisei as informações e confirmo.</label>
 {action==="draft"&&<button type="button" className="primary" disabled={!draftOption||!label.trim()||!confirm} onClick={()=>draftOption&&submit("draft",{code:draftOption.code,version:draftOption.version,contract_key:draftOption.contract_key,label:label.trim()})}>Preparar versão</button>}
 {action==="publish"&&<button type="button" className="primary" disabled={!publishOption||!confirm} onClick={()=>publishOption&&submit("publish",{code:publishOption.code,version:publishOption.version,confirmed:true})}>Publicar versão</button>}
 {action==="offer"&&<button type="button" className="primary" disabled={!offerOption||!selectedDest||!selectedUnit||!validPeriod||!confirm} onClick={()=>offerOption&&selectedDest&&selectedUnit&&submit("offer",{code:offerOption.code,version:offerOption.version,destination:selectedDest.code,resources:[selectedUnit.id],starts_at:iso(start),ends_at:iso(end),confirmed:true})}>Disponibilizar jornada</button>}
 {action==="lifecycle"&&<button className="primary" type="button" disabled={!lifeOption||reason.trim().length<2||!confirm} onClick={()=>lifeOption&&submit(lifeOption.op,{code:lifeOption.code,version:lifeOption.version,reason:reason.trim(),confirmed:true})}>Confirmar alteração</button>}
 {action==="withdraw"&&<button className="primary" type="button" disabled={!withdrawal||reason.trim().length<2||!confirm} onClick={()=>withdrawal&&submit("withdraw",{offer_id:withdrawal.id,reason:reason.trim(),confirmed:true})}>Retirar oferta</button>}
 </fieldset>}
 </section>;
}
