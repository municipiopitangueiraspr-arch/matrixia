import {useEffect,useState} from "react";
import {api} from "./api";
import type {StatusTone} from "./StatusVisual";
const labels={reception:"Recepção",triage:"Triagem",consultation:"Consultório",nursing:"Enfermagem",vaccination:"Vacinação",dental:"Saúde bucal",psychology:"Psicologia",physiotherapy:"Fisioterapia",nutrition:"Nutrição"} as const;
type Role=keyof typeof labels;
export type WorkStart="agenda"|"resume";
export type WorkAttention={title:string;summary:string;actionLabel:string;destination:`ubs:${Role}`;tone:StatusTone;start?:WorkStart};
const isRole=(s:string):s is Role=>Object.prototype.hasOwnProperty.call(labels,s);
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const plural=(n:number,one:string,many:string)=>n+" "+(n===1?one:many);
export async function ubsWorkAttention(actor:string,roles:string[],request=api):Promise<WorkAttention[]>{
 const wanted=[...new Set(roles.filter(isRole))];
 if(!wanted.length)return [];
 const context=await request("ubs_context",{},undefined,actor);
 if(!Array.isArray(context?.scopes))throw Error("Não foi possível conferir as jornadas.");
 const results=await Promise.allSettled(wanted.map(async(role):Promise<WorkAttention|null>=>{
  const items=context.scopes.filter((s:any)=>s.role===role);
  if(!items.length)return null; // current backend no longer authorizes this role
  const base={title:labels[role],destination:`ubs:${role}` as const};
  if(items.length!==1)return {...base,summary:"Escolha sua lotação para conferir o trabalho disponível.",actionLabel:"Escolher lotação",tone:"info" as const};
  const {assignment,posting}=items[0];
  if(typeof assignment!=="string"||!(posting===null||typeof posting==="string"))throw Error("Contexto incompleto.");
  const data=await request("ubs_work_summary",{assignment,posting},undefined,actor);
  if(data?.role!==role||typeof data.today!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(data.today))throw Error("Resumo indisponível.");
  if(role==="reception"){
   if(!count(data.new_requests)||!count(data.awaiting_arrival))throw Error("Resumo indisponível.");
   const summary=[data.new_requests?plural(data.new_requests,"nova solicitação","novas solicitações"):null,data.awaiting_arrival?plural(data.awaiting_arrival,"agendamento aguardando chegada hoje","agendamentos aguardando chegada hoje"):null].filter(Boolean).join(" · ")||"Nenhuma nova solicitação ou chegada agendada pendente.";
   return {...base,summary,actionLabel:data.new_requests?"Ver solicitações":data.awaiting_arrival?"Abrir agenda de hoje":"Abrir recepção",tone:data.new_requests||data.awaiting_arrival?"attention" as const:"neutral" as const,start:(!data.new_requests&&data.awaiting_arrival?"agenda":undefined) as WorkStart|undefined};
  }
  if(!count(data.waiting)||!count(data.in_progress))throw Error("Resumo indisponível.");
  return {...base,summary:[data.in_progress?plural(data.in_progress,"atividade em andamento","atividades em andamento"):null,data.waiting?plural(data.waiting,"pessoa aguardando","pessoas aguardando"):null].filter(Boolean).join(" · ")||"Nenhuma pessoa aguardando nesta competência.",actionLabel:data.in_progress===1?"Retomar atividade":"Abrir fila",tone:data.in_progress?"info" as const:data.waiting?"attention" as const:"neutral" as const,start:(data.in_progress===1?"resume":undefined) as WorkStart|undefined};
 }));
 // A failed source is unavailable, not a zero. A revoked scope disappears.
 return results.flatMap<WorkAttention>((r,i)=>r.status==="fulfilled"?(r.value?[r.value]:[]):[{title:labels[wanted[i]],summary:"Não foi possível conferir as pendências agora. Tente abrir a jornada.",destination:`ubs:${wanted[i]}` as const,actionLabel:"Abrir jornada",tone:"attention" as const}]);
}
export function useUbsWorkAttention({actor,context,active,roles,epoch}:{actor:string;context:string;active:boolean;roles:string[];epoch:number}){
 const roleKey=[...new Set(roles.filter(isRole))].sort().join(",");
 const key=JSON.stringify([actor,context,active,roleKey,epoch]);
 const [state,setState]=useState<{key:string;alerts:WorkAttention[]}>({key:"",alerts:[]});
 useEffect(()=>{
  let live=true,serial=0;
  setState({key,alerts:[]});
  if(!actor||!active||!roleKey)return;
  const refresh=async()=>{
   const n=++serial;
   if(document.hidden){setState({key,alerts:[]});return;}
   try{const alerts=await ubsWorkAttention(actor,roleKey.split(","));if(live&&n===serial&&!document.hidden)setState({key,alerts});}
   catch{if(live&&n===serial&&!document.hidden)setState({key,alerts:roleKey.split(",").filter(isRole).map(role=>({title:labels[role],summary:"Não foi possível conferir o trabalho de hoje. Tente abrir a jornada.",actionLabel:"Abrir jornada",destination:`ubs:${role}`,tone:"attention"}))});}
  };
  void refresh();
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  const timer=window.setInterval(refresh,30000);
  return()=>{live=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[key,actor,active,roleKey]);
 return active&&state.key===key?state.alerts:[];
}
