import {useEffect,useRef,useState,type MutableRefObject,type SetStateAction} from "react";

// A draft is scoped to this mounted workspace only. No Web Storage, URL, or
// server persistence is used. The existing receipt locator remains separate.
export type DraftBag=MutableRefObject<Record<string,unknown>>;
export function useDraftField<T>(bag:DraftBag,key:string,initial:T|(()=>T)){
 const [value,setValue]=useState<T>(()=>Object.hasOwn(bag.current,key)?bag.current[key] as T:typeof initial==="function"?(initial as ()=>T)():initial);
 const valueRef=useRef(value);
 const update=(next:SetStateAction<T>)=>{
  const v=typeof next==="function"?(next as (old:T)=>T)(valueRef.current):next;
  valueRef.current=v;bag.current[key]=v;setValue(v);
 };
 return [value,update] as const;
}
export function confirmDiscard(bag:DraftBag){return !Object.keys(bag.current).length||window.confirm("Há informações ainda não salvas. Deseja descartar este rascunho?")}
export class DraftChanged extends Error{}
export function requireDraft(condition:unknown):asserts condition{
 if(!condition)throw new DraftChanged("O vínculo, o mapa ou o registro mudou durante a pausa. Rascunho descartado; confira novamente.");
}
export function definiteDraftError(e:unknown){
 return e instanceof DraftChanged||[400,401,403].includes((e as {status?:number})?.status??0)||/sessão mudou|entre novamente/i.test((e as Error)?.message??"");
}
export function sameDraftRow(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b)}
export function resetDraftConfirmation(bag:DraftBag){
 if(typeof bag.current.form==="object"&&bag.current.form)bag.current.form={...bag.current.form,confirmed:false,confirmed_no_document:false};
 if(Object.hasOwn(bag.current,"confirmed"))bag.current.confirmed=false;
}

type Args={
 actor:string;
 busy:boolean;
 locked:MutableRefObject<boolean>;
 editing:boolean;
 invalidate:()=>void;
 clearDraft:()=>void;
 resume:(current:()=>boolean)=>Promise<void>;
 focus:()=>void;
};
/** Hide all workspace content at visibility loss; reopen only after the caller
 * verifies fresh session, authorization, scope, and affected records. A transient
 * error leaves the draft in memory but the workspace hidden until retry/discard. */
export function useAcsDraftContinuity(args:Args){
 const latest=useRef(args);latest.current=args;
 const [paused,setPaused]=useState(document.hidden),[error,setError]=useState("");
 const pausedRef=useRef(document.hidden),epoch=useRef(0),running=useRef(false),alive=useRef(true);
 function pause(){
  ++epoch.current;latest.current.invalidate();pausedRef.current=true;setPaused(true);setError("");
  if(latest.current.locked.current)latest.current.clearDraft(); // already submitted; receipt owns recovery
 }
 async function attempt(){
  if(!alive.current||document.hidden||running.current||latest.current.locked.current||!pausedRef.current)return;
  const e=epoch.current;running.current=true;setError("");
  const current=()=>alive.current&&epoch.current===e&&!document.hidden;
  try{
   await latest.current.resume(current);
   if(current()){pausedRef.current=false;setPaused(false)}
  }catch{
   if(current())setError("Não consegui conferir seu acesso agora. Rascunho protegido; tente novamente ou descarte.");
  }finally{
   running.current=false;
   if(alive.current&&!document.hidden&&pausedRef.current&&epoch.current!==e)void attempt();
  }
 }
 useEffect(()=>{
  alive.current=true;
  const visibility=()=>{if(document.hidden)pause();else void attempt()};
  const focus=()=>{if(document.hidden)return;if(pausedRef.current)void attempt();else if(latest.current.editing){pause();void attempt()}else if(!latest.current.locked.current)latest.current.focus()};
  document.addEventListener("visibilitychange",visibility);window.addEventListener("focus",focus);
  return()=>{alive.current=false;++epoch.current;document.removeEventListener("visibilitychange",visibility);window.removeEventListener("focus",focus);latest.current.clearDraft()};
 },[args.actor]);
 useEffect(()=>{if(paused&&!args.busy&&!error&&!document.hidden)void attempt()},[paused,args.busy,args.editing,error]);
 return {paused,error,retry:()=>void attempt(),discard:()=>{
  latest.current.clearDraft();setError("");
 }};
}
export function AcsDraftGate({error,retry,discard}:{error:string;retry:()=>void;discard:()=>void}){
 return <section className="acs-workspace"><div className="acs-card"><h1>Atividade protegida</h1><p role={error?"alert":"status"}>{error||"Conferindo seu acesso e os registros antes de retomar a atividade…"}</p>{error&&<div className="acs-actions"><button type="button" onClick={retry}>Tentar novamente</button><button type="button" onClick={discard}>Descartar rascunho</button></div>}</div></section>
}
