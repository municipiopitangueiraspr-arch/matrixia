import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {CheckCircle2,AlertCircle,Info} from "lucide-react";
import "./transaction-notice.css";
type Kind="success"|"error"|"warning"|"info";
export function explainFailure(text:string){
 if(/serviço indisponível|failed to fetch|network|conexão|tempo de resposta/i.test(text))return {problem:"Não conseguimos confirmar a operação porque o serviço não respondeu como esperado.",next:"Confira a conexão e consulte se o registro foi salvo antes de tentar novamente."};
 if(/sessão mudou|entre novamente|sessão expir/i.test(text))return {problem:"Sua sessão não está mais disponível.",next:"Entre novamente e retome a atividade."};
 if(/não foi possível confirmar|gravação a conferir|alteração confirmada, mas/i.test(text))return {problem:text,next:"Consulte o resultado da tentativa anterior antes de repetir. O sistema conserva as confirmações já registradas."};
 if(/já existe|já está|duplic/i.test(text))return {problem:text,next:"Confira os registros existentes e corrija os dados antes de salvar novamente."};
 if(/atualize|versão|mudou|conflito/i.test(text))return {problem:text,next:"Atualize a consulta, confira as informações e tente novamente."};
 return {problem:text,next:"Confira as informações indicadas e volte à atividade para corrigir ou tentar novamente."};
}
export function workflowNoticeKind(text:string):Kind{
 if(/rascunho retomado|consulta atualizada|intenção encerrada sem nova gravação/i.test(text))return "info";
 if(/rascunho foi descartado|rascunho descartado|gravação a conferir/i.test(text))return "warning";
 return "success";
}
export function TransactionNotice({kind,text,className="",onClose,onRetry}:{kind:Kind;text:string;className?:string;onClose?:()=>void;onRetry?:()=>void}){
 const [dismissed,setDismissed]=useState(false),previous=useRef<HTMLElement|null>(null);
 const critical=kind==="error"||kind==="warning";
 const [host,setHost]=useState<HTMLElement>(()=>document.body);
 const popup=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  const doc=document;const sync=()=>{if(!doc.body)return;const dialogs=doc.querySelectorAll<HTMLElement>("dialog[open]");const top=dialogs.item(dialogs.length-1)||doc.body;setHost(old=>old===top?old:top);};
  sync();const Observer=doc.defaultView?.MutationObserver;if(!Observer)return;const observer=new Observer(sync);observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:["open"]});return()=>observer.disconnect();
 },[]);
 useLayoutEffect(()=>{
  const el=popup.current;if(!el||typeof el.showPopover!=="function")return;
  try{el.showPopover()}catch{/* fallback stays in the active dialog or body */}
  return()=>{try{el.hidePopover()}catch{/* already closed */}}
 },[host,dismissed,text,kind]);
 const close=()=>{setDismissed(true);onClose?.();};
 useEffect(()=>{setDismissed(false);previous.current=document.activeElement instanceof HTMLElement?document.activeElement:null;if(critical)return;const timer=setTimeout(()=>{setDismissed(true);onClose?.();},4500);return()=>clearTimeout(timer);},[text,kind]);
 if(!text||dismissed)return null;
 const Icon=kind==="success"?CheckCircle2:kind==="info"?Info:AlertCircle;
 const details=critical?explainFailure(text):null;
 const retry=()=>{close();if(onRetry)onRetry();else if(previous.current?.isConnected)previous.current.focus();};
 return createPortal(<aside ref={popup} popover="manual" className={"transaction-popup "+kind+" "+className} role={critical?"alert":"status"} aria-live={critical?"assertive":"polite"}><Icon size={24} aria-hidden="true"/><div><strong>{kind==="success"?"Operação concluída":kind==="error"?"Não foi possível concluir":kind==="warning"?"Atenção":"Informação"}</strong><span>{details?.problem??text}</span>{details&&<small>{details.next}</small>}{critical&&<footer><button type="button" aria-label="Cancelar notificação" onClick={close}>Cancelar</button><button type="button" onClick={retry}>Tentar novamente</button></footer>}</div></aside>,host);
}

/** Final transaction states only. Progress and receipt recovery remain in the workflow. */
export function WorkflowFeedback({text,busy,onRetry}:{text:string;busy:boolean;onRetry?:()=>void}){
 if(!text)return null;
 const failed=/não foi possível|não confirmad|não autorizad|indisponível|inconsistente|interrompido|não repita|não crie nova/i.test(text);
 const saved=/gravação confirmada|comprovante confirmado|intenção encerrada|consulta atualizada/i.test(text);
 if(!busy&&(failed||saved))return <TransactionNotice kind={failed?"error":"success"} text={text} onRetry={onRetry}/>;
 return <p role="status">{text}</p>;
}
