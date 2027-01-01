import type {MiaChatRequest,MiaChatStatus,MiaSearchEditor} from "./MiaConversation";
import type {DeskAttention,StatusTone} from "./StatusVisual";
import {TransactionNotice} from "./TransactionNotice";
import {useCallback,useEffect,useRef,useState} from "react";
import {UnitDesk} from "./UnitDesk";
import {type DeskAction,type Destination} from "./Desk";
import {PrivateJourneyAdmin} from "./PrivateJourneyAdmin";
import {PrivateJourneySecretary} from "./PrivateJourneySecretary";
import {PrivateJourneyBatch} from "./PrivateJourneyBatch";
import {PrivateJourneySuggestions} from "./PrivateJourneySuggestions";
import type {PrivateSummary} from "./PrivateJourneySummary";
import {privateJourneyApi,privateRecipientLookup,privateHistory} from "./api";
import {PrivateJourneyHistory,type Scope,type HistoryPage} from "./PrivateJourneyHistory";

import {journeyMode} from "./journeyMode";
import {receiptKey,readJournal,reserveJournal,finishJournal,isLocator,mutationOps,type ReceiptLocator,type Journal} from "./receiptJournal";
function journalState(actor:string):Journal{try{return readJournal(window.sessionStorage,receiptKey(journeyMode,actor))}catch{return {status:"blocked"}}}
type View="admin"|"secretary"|"admin-history"|"secretary-history"|"secretary-batch"|"secretary-suggestions";
export function PrivateG03Desk({actor,name,actions,open,warning,allowAdmin,attention,warningTone,chat,chatStatus,searchEditor,surface="mesa"}:{chat?:MiaChatRequest;chatStatus?:MiaChatStatus;searchEditor?:MiaSearchEditor;warningTone?:StatusTone;attention?:DeskAttention[];actor:string;name:string;actions:DeskAction[];open:(id:Destination)=>void;warning?:string;allowAdmin:boolean;surface?:"mesa"|"governance"}){
 const [summary,setSummary]=useState<PrivateSummary|null>(null),[view,setView]=useState<View|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(true),[pending,setPending]=useState(false);
 const seq=useRef(0),mounted=useRef(false),activeView=useRef<View|null>(null);
 const [journal,setJournal]=useState<Journal>(()=>journalState(actor)),[recovering,setRecovering]=useState(false),[recoveryMessage,setRecoveryMessage]=useState("");
 const recoveryLock=useRef(false);
 const [closable,setClosable]=useState<ReceiptLocator|null>(null);
 const load=useCallback(():Promise<PrivateSummary>=>privateJourneyApi("manage_summary",{},actor),[actor]);
 const history=useCallback((body:{scope:Scope;before:string|null;limit:number}):Promise<HistoryPage>=>privateHistory(body,actor),[actor]);
 const lookup=useCallback((body:{offer_id:string;resource_id:string;login:string;purpose?:"history"})=>privateRecipientLookup(body,actor),[actor]);
 const request=useCallback(async(op:string,body:Record<string,unknown>)=>{
  const key=receiptKey(journeyMode,actor),storage=window.sessionStorage;
  if(mutationOps.includes(op as ReceiptLocator["op"])){
   const locator={intent:body.intent,op};
   if(!isLocator(locator))throw Error("Solicitação não confirmada.");
   let first=false;
   try{first=reserveJournal(storage,key,locator)}catch(e){setJournal(journalState(actor));throw e}
   setJournal(journalState(actor));
   let result;
   try{result=await privateJourneyApi(op,body,actor)}
   catch(e){if(first&&(e as {status?:number})?.status===403)finishJournal(storage,key,locator);setJournal(journalState(actor));throw e;}
   if(result?.intent===locator.intent&&result?.operation===locator.op)finishJournal(storage,key,locator);
   setJournal(journalState(actor));return result;
  }
  if(op!=="receipt"&&op!=="close_intent")return privateJourneyApi(op,body,actor);
  const result=await privateJourneyApi(op,body,actor);
  const before=readJournal(storage,key);
  if(before.status==="pending"&&before.locator&&before.locator.intent===body.intent&&(result?.completed===true&&result.closed!==true||result?.completed===false&&result.closed===true)&&result.operation===before.locator.op)finishJournal(storage,key,before.locator);
  setJournal(journalState(actor));return result;
 },[actor]);
 async function recover(close=false){
  if(recoveryLock.current||journal.status!=="pending"||!journal.locator)return;
  const locator=journal.locator;
  if(close&&(closable?.intent!==locator.intent||closable.op!==locator.op))return;
  recoveryLock.current=true;setRecovering(true);setClosable(null);setRecoveryMessage(close?"Encerrando intenção…":"Conferindo gravação…");
  try{
   const r=await request(close?"close_intent":"receipt",close?{intent:locator.intent,operation:locator.op,confirmed:true}:{intent:locator.intent});
   const clear=journalState(actor).status==="clear";
   if(r?.completed===true&&r.closed!==true&&r.operation===locator.op){
    setRecoveryMessage(clear?"Gravação confirmada pelo recibo. Você pode continuar.":"Gravação confirmada, mas a conferência local não foi encerrada. Não repita a operação.");void check();
   }else if(r?.completed===false&&r.closed===true&&r.operation===locator.op){
    setRecoveryMessage(clear?"Intenção encerrada. Nenhuma gravação foi realizada por ela. Você pode iniciar outra atividade.":"Intenção encerrada no servidor, mas a conferência local não foi concluída. Não repita a operação.");void check();
   }else if(!close&&r?.completed===false&&r.closed===undefined&&r.operation===undefined){
    setClosable(locator);setRecoveryMessage("Ainda não há comprovante. Confira novamente ou encerre esta intenção para impedir que seja efetivada mais tarde.");
   }else setRecoveryMessage("Gravação ainda não confirmada. Não repita a operação; consulte novamente.");
  }catch{setRecoveryMessage("Não foi possível conferir o resultado. Não repita a operação.")}
  finally{recoveryLock.current=false;setRecovering(false)}
 }

 const authorized=(s:PrivateSummary,v:View)=>(v==="admin"||v==="admin-history")?s.admin&&allowAdmin:s.managed.length>0;
 async function check(next?:View){
  const marker=++seq.current;
  if(next)setBusy(true);
  try{
   const s=await load();if(!mounted.current||marker!==seq.current)return;
   if(typeof s?.admin!=="boolean"||!Array.isArray(s.managed)||!Array.isArray(s.catalog))throw Error("Resumo indisponível");
   setSummary(s);setNotice("");
   if(activeView.current&&!authorized(s,activeView.current)){activeView.current=null;setView(null);setNotice("Sua competência foi atualizada. Confira as atividades disponíveis.")}
   if(next){if(authorized(s,next)){activeView.current=next;setView(next)}else{activeView.current=null;setView(null);setNotice("Atividade indisponível neste contexto.")}}
  }catch(e){if(!mounted.current||marker!==seq.current)return;setSummary(null);if(surface==="governance"||activeView.current||next||(e as {status?:number})?.status!==403)setNotice("Não foi possível confirmar sua competência. Confira suas atividades disponíveis.");activeView.current=null;setView(null)}
  finally{if(mounted.current&&marker===seq.current)setBusy(false)}
 }
 useEffect(()=>{mounted.current=true;void check();const focus=()=>{void check()};window.addEventListener("focus",focus);const timer=window.setInterval(focus,30000);return()=>{mounted.current=false;seq.current++;window.removeEventListener("focus",focus);window.clearInterval(timer)}},[allowAdmin,surface]);
 const exit=()=>{activeView.current=null;setView(null);setSummary(null);void check()};
 const choices:DeskAction[]=[];
 if(journal.status==="clear"&&summary?.admin&&allowAdmin)choices.push({id:"g03:private-admin",label:"Administrar jornadas",description:"Preparar versões e disponibilizar atividades por unidade",keywords:"gestão governança catálogo publicar disponibilizar jornadas",icon:"gov",journey:true});
 if(journal.status==="clear"&&summary?.managed.length)choices.push({id:"g03:private-secretary",label:"Distribuir jornadas",description:"Atribuir ou revogar atividades da sua secretaria",keywords:"secretário gestão governança atribuir distribuir revogar jornadas",icon:"users",journey:true});
 if(journal.status==="clear"&&summary?.admin&&allowAdmin)choices.push({id:"g03:private-admin-history",label:"Histórico administrativo de jornadas",description:"Consultar registros de catálogo e disponibilização",keywords:"histórico auditoria versão publicação jornadas administração",icon:"gov",journey:true});
 if(journal.status==="clear"&&summary?.managed.length)choices.push({id:"g03:private-secretary-history",label:"Histórico das atribuições",description:"Consultar registros das secretarias da sua competência",keywords:"histórico auditoria atribuição concessão revogação",icon:"users",journey:true});
 if(journal.status==="clear"&&summary?.managed.length)choices.push({id:"g03:private-batch",label:"Atribuir em lote",description:"Selecionar servidores e confirmar atribuições individuais",keywords:"lote distribuição atribuição de jornadas",icon:"users",journey:true});
 if(journal.status==="clear"&&summary?.managed.length)choices.push({id:"g03:private-suggestions",label:"Modelos sugeridos por cargo",description:"Organizar sugestões sem atribuir permissões",keywords:"modelos cargo função sugestões jornadas",icon:"users",journey:true});
 function choose(id:Destination){
  if(id==="g03:private-admin"){if(!busy&&journal.status==="clear")void check("admin");return}
  if(id==="g03:private-secretary"){if(!busy&&journal.status==="clear")void check("secretary");return}
  if(id==="g03:private-admin-history"){if(!busy&&journal.status==="clear")void check("admin-history");return}
  if(id==="g03:private-secretary-history"){if(!busy&&journal.status==="clear")void check("secretary-history");return}
  if(id==="g03:private-batch"){if(!busy&&journal.status==="clear")void check("secretary-batch");return}
  if(id==="g03:private-suggestions"){if(!busy&&journal.status==="clear")void check("secretary-suggestions");return}
  if(!id.startsWith("g03:"))open(id);
 }
 if(view&&summary&&authorized(summary,view))return <section className="governance-space">
 <button className="quiet-back" disabled={pending} onClick={exit}>{surface==="governance"?"Voltar às jornadas":"Voltar ao Espaço MIA"}</button>
 {view==="admin"?<PrivateJourneyAdmin load={load} request={request} onPendingChange={setPending}/> :view==="secretary"?<PrivateJourneySecretary load={load} request={request} lookup={lookup} onPendingChange={setPending}/>:view==="secretary-batch"?<PrivateJourneyBatch load={load} lookup={lookup} request={request} onPendingChange={setPending}/>:view==="secretary-suggestions"?<PrivateJourneySuggestions load={load} request={request} onPendingChange={setPending}/>:<PrivateJourneyHistory scope={view==="admin-history"?"admin":"secretary"} load={history}/>}
 </section>;
 return <>{journal.status!=="clear"&&<section className="card" aria-label="Conferência de gravação"><h2>Gravação a conferir</h2><p>{journal.status==="pending"?"Antes de iniciar outra gestão de jornadas, confirme a gravação anterior.":"Não foi possível garantir a continuidade da conferência nesta aba. Novas gravações de jornadas estão indisponíveis."}</p>{journal.status==="pending"&&<button type="button" disabled={recovering} onClick={()=>void recover()}>Conferir gravação anterior</button>}{journal.status==="pending"&&closable?.intent===journal.locator?.intent&&closable?.op===journal.locator?.op&&<button type="button" disabled={recovering} onClick={()=>void recover(true)}>Confirmar encerramento sem repetir</button>}</section>}{recoveryMessage&&<p role="status">{recoveryMessage}</p>}{surface==="governance"?<section className="card governance-start" aria-label="Gestão de jornadas" aria-busy={busy}>
 <h2>Gestão de jornadas</h2><p>Organize o catálogo, a disponibilização e o histórico das atividades da prefeitura.</p>
 {summary&&allowAdmin&&summary.admin&&<p>{summary.catalog.length===0?"Nenhuma versão cadastrada. Prepare a primeira implementação revisada.":summary.catalog.length+" versões cadastradas no catálogo."}</p>}
 {summary&&journal.status==="clear"&&choices.length>0?<div className="governance-options">{choices.map(a=><button key={a.id} type="button" disabled={busy} aria-label={a.label} onClick={()=>choose(a.id)}><span>{a.label}<small>{a.description}</small></span></button>)}</div>:!busy&&journal.status==="clear"&&<p>Nenhuma ação de gestão confirmada para este contexto.</p>}
 <button type="button" disabled={busy||recovering} onClick={()=>{setBusy(true);void check()}}>Atualizar jornadas</button>
 </section>:<UnitDesk actor={actor} name={name} actions={[...actions,...choices]} open={choose} warning={warning} attention={attention} warningTone={warningTone} chat={chat} chatStatus={chatStatus} searchEditor={searchEditor}/>}{busy&&<p role="status">Confirmando competência…</p>}{notice&&<TransactionNotice kind={/indisponível|não foi possível/i.test(notice)?"warning":"info"} text={notice}/>}</>;
}
