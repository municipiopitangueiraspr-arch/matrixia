import {useEffect,useState} from "react";
import {api} from "./api";
import type {StatusTone} from "./StatusVisual";
type Role="acs"|"ace";
type Counts={overdue:number;today:number;future:number};
type Alert={title:string;summary:string;actionLabel:string;destination:"acs:agenda"|"ace:agenda";tone:StatusTone};
const base=(role:Role)=>({title:role==="acs"?"Seus retornos do ACS":"Pendências da área do ACE",actionLabel:role==="acs"?"Abrir meus retornos":"Abrir pendências",destination:(role==="acs"?"acs:agenda":"ace:agenda") as Alert["destination"]});
const counts=(x:any):x is Counts=>!!x&&["overdue","today","future"].every(k=>typeof x[k]==="number"&&Number.isSafeInteger(x[k])&&x[k]>=0);
const sum=(x:Counts)=>x.overdue+x.today+x.future;
function unavailable(role:Role):Alert{return {...base(role),summary:"Não foi possível conferir a agenda agora. Abra a jornada para tentar novamente.",tone:"attention"}}
// The MIA reads only the backend aggregation; no lot, family, person or sample records.
export async function fieldAttention(role:Role,actor:string,request=api):Promise<Alert|null>{
 const context=await request(role+"_context",{},undefined,actor);
 if(!Array.isArray(context?.scopes))throw Error("Agenda indisponível.");
 const scopes=context.scopes.filter((scope:{role?:string})=>role==="acs"||scope.role==="field");
 if(!scopes.length)return null;
 if(scopes.length!==1)return {...base(role),summary:"Escolha sua microárea para conferir as atividades.",tone:"neutral"};
 const {assignment,posting}=scopes[0];
 if(!assignment||!posting)throw Error("Microárea indisponível.");
 const data=await request(role+"_work_summary",{assignment,posting},undefined,actor);
 if(data?.role!==role||typeof data.today!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(data.today))throw Error("Agenda indisponível.");
 if(data.state==="not_configured")return {...base(role),summary:"Nenhum lote vinculado à sua microárea na publicação atual. Confira com a gestão.",tone:"attention"};
 if(data.state!=="ready"||!counts(data.returns)||(role==="ace"&&!counts(data.collections)))throw Error("Agenda indisponível.");
 const r:Counts=data.returns,c:Counts=role==="ace"?data.collections:{overdue:0,today:0,future:0};
 const overdue=r.overdue+c.overdue,today=r.today+c.today,future=r.future+c.future;
 const parts=[overdue?overdue+" em atraso":null,today?today+" para hoje":null,future?future+" "+(future===1?"futura":"futuras"):null].filter(Boolean);
 const kinds=role==="ace"?[sum(r)?sum(r)+" "+(sum(r)===1?"retorno":"retornos"):null,sum(c)?sum(c)+" "+(sum(c)===1?"coleta":"coletas"):null].filter(Boolean).join(" · "):"";
 const summary=parts.length?parts.join(" · ")+(kinds?". "+kinds+".":"."):role==="acs"?"Nenhum retorno pendente nesta microárea.":"Nenhum retorno ou coleta pendente nesta microárea.";
 return {...base(role),summary,tone:overdue||today?"attention":"neutral"};
}
export function useFieldAttention({actor,context,active,acs,ace,epoch}:{actor:string;context:string;active:boolean;acs:boolean;ace:boolean;epoch:number}){
 const key=JSON.stringify([actor,context,active,acs,ace,epoch]);
 const [result,setResult]=useState<{key:string;alerts:Alert[]}>({key:"",alerts:[]});
 useEffect(()=>{
  let alive=true,serial=0;
  setResult({key,alerts:[]});
  if(!actor||!active||(!acs&&!ace))return;
  const roles:Role[]=[...(acs?["acs" as const]:[]),...(ace?["ace" as const]:[])];
  const refresh=async()=>{
   const n=++serial;
   if(document.hidden){setResult({key,alerts:[]});return;}
   const responses=await Promise.allSettled(roles.map(role=>fieldAttention(role,actor)));
   if(alive&&n===serial&&!document.hidden)setResult({key,alerts:responses.flatMap((r,i)=>r.status==="fulfilled"?(r.value?[r.value]:[]):[unavailable(roles[i])])});
  };
  void refresh();
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  const timer=window.setInterval(refresh,30000);
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[key,actor,active,acs,ace]);
 return active&&result.key===key?result.alerts:[];
}
