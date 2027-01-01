import {useEffect,useRef,useState} from "react";
import {api} from "./api";
import {AcsCareForm} from "./AcsCareForms";
import {TransactionNotice} from "./TransactionNotice";
import {confirmMiaSearch,type MiaSearchTarget,type MiaSearchAction} from "./mia-search-target";
import {careLocatorKey,readCareLocator,type CareLocator} from "./acs-care-receipt";
import type {Row} from "./RegistryLookup";
import "./care-workspace.css";
import "./acs-workspace.css";
const modes={reschedule:{kind:"search-reschedule",event:"rescheduled",title:"Reprogramar busca ativa",success:"Busca ativa reprogramada."},attempt:{kind:"search-attempt",event:"attempted",title:"Registrar tentativa de busca",success:"Tentativa registrada. Confira o próximo passo da busca."},resolve:{kind:"search-resolve",event:"resolved",title:"Concluir busca ativa",success:"Atividade operacional da busca encerrada."}} as const;
export function MiaSearchReschedule({actor,target,cancel,done,action="reschedule"}:{actor:string;target:MiaSearchTarget;cancel:()=>void;done:()=>void;action?:MiaSearchAction}){
 const mode=modes[action];
 const [detail,setDetail]=useState<{search:Row;today:string}|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(""),[pending,setPending]=useState(()=>readCareLocator(actor,false)),[saved,setSaved]=useState(false);
 const draft=useRef<Record<string,unknown>>({}),live=useRef(true),lock=useRef(false);
 const read=(op:string,b:Row={})=>api(op,b,undefined,actor);
 const key=careLocatorKey(actor,false);
 function clear(locator:CareLocator){if(readCareLocator(actor,false)?.intent===locator.intent)sessionStorage.removeItem(key);setPending(null);}
 useEffect(()=>{live.current=true;let valid=true;if(pending){setBusy(false);return}void confirmMiaSearch(target,read).then(r=>{if(valid&&!document.hidden)setDetail(r)}).catch(e=>{if(valid)setError(e.message)}).finally(()=>{if(valid)setBusy(false)});return()=>{valid=false;live.current=false;draft.current={}}},[actor,target,action]);
 async function save(op:string,b:Row){
  if(lock.current||pending||!detail||op!=="acs_care_search_event"||b.event!==mode.event||b.case!==target.case||b.revision!==target.revision)return;
  lock.current=true;setBusy(true);setError("");let locator:CareLocator|undefined;
  try{
   await confirmMiaSearch(target,read);
   if(!live.current||document.hidden)return;
   if(sessionStorage.getItem(key)!==null)throw Error("Há uma gravação anterior a conferir. Abra a busca ativa antes de continuar.");
   const next={intent:crypto.randomUUID(),operation:op,assignment:target.assignment,posting:target.posting,manager:false};
   try{sessionStorage.setItem(key,JSON.stringify(next))}catch{throw Error("Não foi possível reservar a confirmação nesta aba. Nenhum registro foi enviado.")}
   locator=next;setPending(locator);
   const result=await read(op,{...b,...locator,confirmed:true});
   if(!result?.ok)throw Error("Gravação não confirmada.");
   if(live.current){clear(locator);setDetail(null);setSaved(true);draft.current={};}
  }catch(e){if(live.current){if(locator&&[400,403].includes((e as {status?:number}).status??0)){clear(locator);setError((e as Error).message)}else if(locator){setDetail(null);draft.current={};setError("A gravação não foi confirmada. Confira o registro na busca ativa antes de repetir.")}else{setDetail(null);setError((e as Error).message)}}}finally{lock.current=false;if(live.current)setBusy(false)}
 }
 return <section className="mia-fact-card mia-search-action" aria-label={mode.title}><strong>{mode.title}</strong>{busy&&!detail&&<p role="status">Conferindo sua microárea e o registro…</p>}{saved&&<><TransactionNotice kind="success" text={mode.success} onClose={done}/><p>O registro da Saúde confirmou a operação.</p></>}{error&&<TransactionNotice kind="error" text={error} onRetry={cancel}/>} {pending&&!saved&&<p role="alert">Há uma gravação a conferir. Abra a jornada de busca ativa e use “Conferir registro” antes de tentar novamente.</p>}{detail&&!pending&&!saved&&<AcsCareForm editor={{kind:mode.kind,search:detail.search}} today={detail.today} services={[]} catalog={{}} busy={busy} error="" findPerson={async()=>[]} findContacts={async()=>[]} save={save} draft={draft}/>} {!saved&&<button type="button" disabled={busy} onClick={cancel}>Cancelar</button>}</section>
}
