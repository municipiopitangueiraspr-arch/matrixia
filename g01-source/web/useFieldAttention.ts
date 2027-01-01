import {useEffect,useState} from "react";
import {api} from "./api";
type Role="acs"|"ace";
type Alert={title:string;summary:string;actionLabel:string;destination:"acs:agenda"|"ace:agenda"};
// Use the same authorized context and agenda as the field workspace. Never retain individual records.
export async function fieldAttention(role:Role,actor:string,request=api):Promise<Alert|null>{
 const context=await request(role+"_context",{},undefined,actor);
 if(!Array.isArray(context?.scopes))return null;
 const scopes=context.scopes.filter((scope:{role?:string})=>role==="acs"||scope.role==="field");
 if(scopes.length!==1)return null; // the workspace asks the user to choose their area
 const {assignment,posting}=scopes[0];
 if(!assignment||!posting)return null;
 const agenda=await request(role+"_agenda",{assignment,posting},undefined,actor);
 if(!Array.isArray(agenda?.returns)||(role==="ace"&&!Array.isArray(agenda?.collections)))return null;
 const count=agenda.returns.length+(role==="ace"?agenda.collections.length:0);
 if(!count)return null;
 return {title:role==="acs"?"Seus retornos do ACS":"Suas pendências do ACE",summary:count===1?"1 atividade aguardando acompanhamento.":count+" atividades aguardando acompanhamento.",actionLabel:role==="acs"?"Abrir meus retornos":"Abrir pendências",destination:role==="acs"?"acs:agenda":"ace:agenda"};
}
export function useFieldAttention({actor,context,active,acs,ace,epoch}:{actor:string;context:string;active:boolean;acs:boolean;ace:boolean;epoch:number}){
 const key=JSON.stringify([actor,context,active,acs,ace,epoch]);
 const [result,setResult]=useState<{key:string;alerts:Alert[]}>({key:"",alerts:[]});
 useEffect(()=>{
  let alive=true;
  setResult({key,alerts:[]});
  if(!actor||!active||(!acs&&!ace))return;
  const refresh=async()=>{
   if(document.hidden)return;
   const roles:Role[]=[...(acs?["acs" as const]:[]),...(ace?["ace" as const]:[])];
   const responses=await Promise.allSettled(roles.map(role=>fieldAttention(role,actor)));
   if(alive&&!document.hidden)setResult({key,alerts:responses.flatMap(r=>r.status==="fulfilled"&&r.value?[r.value]:[])});
  };
  void refresh();
  return()=>{alive=false};
 },[key,actor,active,acs,ace]);
 return active&&result.key===key?result.alerts:[];
}
