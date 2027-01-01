// ACS active-search projection: use the existing canonical list and scope,
// never infer attendance from an unrelated row or ask the model for identities.
type Read=(op:string,fields?:Record<string,unknown>)=>Promise<any>;
export type MiaSearchTarget={assignment:string;posting:string;case:string;revision:string;today:string;source?:"manual"|"vaccination_followup"};
type Item={target?:MiaSearchTarget;kind?:string;name:string;preferred?:string;reference?:string;due:string|null;status:string};
const searchKinds={manual:"Busca ativa manual",missed_appointment:"Falta à consulta",vaccination_followup:"Retorno vacinal"} as const;
export async function miaAcsMissed(read:Read,all=false){
 const context=await read("acs_care_context");
 if(!Array.isArray(context?.scopes))throw Error("Contexto indisponível.");
 const groups:{context:string;items:Item[];partial:boolean}[]=[];
 const seen=new Set<string>();
 for(const scope of context.scopes){
  if(typeof scope.assignment!=="string"||typeof scope.posting!=="string")throw Error("Contexto incompleto.");
  const group={context:[scope.area_name,scope.unit_name].filter(x=>typeof x==="string"&&x).join(" · "),items:[] as Item[],partial:false};
  for(let page=0;page<5;page++){
   const d=await read("acs_care_list",{assignment:scope.assignment,posting:scope.posting,offset:page*120});
   if(!Array.isArray(d?.searches)||typeof d.more_searches!=="boolean")throw Error("Busca ativa indisponível.");
   for(const x of d.searches){
    if(!x||!Object.hasOwn(searchKinds,x.source_kind)||(!all&&x.source_kind!=="missed_appointment")||["refused","resolved"].includes(x.status))continue;
    if(typeof x.id!=="string"||typeof x.full_name!=="string")throw Error("Registro indisponível.");
    if(seen.has(x.id))continue;seen.add(x.id);
    const target=typeof x.revision==="string"&&/^\d+$/.test(x.revision)&&typeof d.today==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d.today)?{assignment:scope.assignment,posting:scope.posting,case:x.id,revision:x.revision,today:d.today,...(x.source_kind!=="missed_appointment"?{source:x.source_kind}:{})}:undefined;
    group.items.push({...(target?{target}:{}),...(all?{kind:searchKinds[x.source_kind as keyof typeof searchKinds]}:{}),name:x.full_name,...(typeof x.preferred_name==="string"&&x.preferred_name.trim()&&x.preferred_name!==x.full_name?{preferred:x.preferred_name}:{}),...(typeof x.unit_reference==="string"&&x.unit_reference.trim()?{reference:x.unit_reference}:{}),due:typeof x.due_on==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.due_on)?x.due_on:null,status:x.status==="attempted"?"Tentativa registrada":x.status==="rescheduled"?"Reprogramada":"Pendente"});
   }
   if(!d.more_searches)break;
   if(page===4)group.partial=true;
  }
  groups.push(group);
 }
 return {groups,available:groups.length>0};
}

// Same demand projection as the ACS retaguarda, only its authorized cases.
const demandLabels:Record<string,string>={requested:"Aguardando setor",accepted:"Aceita",returned:"Devolvida para revisão",resubmitted:"Reenviada",scheduled:"Agendada",rescheduled:"Reagendada",absent:"Não compareceu"};
export async function miaAcsDemands(read:Read){
 const context=await read("acs_care_context");
 if(!Array.isArray(context?.scopes))throw Error("Contexto indisponível.");
 const groups:{context:string;items:{name:string;preferred?:string;service:string;department?:string;status:string;requested:string;schedule?:string;reason?:string}[];partial:boolean}[]=[];
 const seen=new Set<string>();
 for(const scope of context.scopes){
  if(typeof scope.assignment!=="string"||typeof scope.posting!=="string")throw Error("Contexto incompleto.");
  const group={context:[scope.area_name,scope.unit_name].filter(x=>typeof x==="string"&&x).join(" · "),items:[] as typeof groups[number]["items"],partial:false};
  for(let page=0;page<5;page++){
   const d=await read("acs_care_demands",{assignment:scope.assignment,posting:scope.posting,paged:true,offset:page*100});
   if(!Array.isArray(d?.rows)||typeof d.more!=="boolean")throw Error("Solicitações indisponíveis.");
   for(const r of d.rows){
    if(!Object.hasOwn(demandLabels,r?.status))continue;
    if(typeof r.id!=="string"||typeof r.full_name!=="string"||typeof r.service!=="string"||typeof r.requested_on!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.requested_on))throw Error("Solicitação incompleta.");
    if(seen.has(r.id))continue;seen.add(r.id);
    group.items.push({name:r.full_name,...(typeof r.preferred_name==="string"&&r.preferred_name!==r.full_name?{preferred:r.preferred_name}:{}),service:r.service,...(typeof r.department==="string"?{department:r.department}:{}),status:demandLabels[r.status],requested:r.requested_on,...(["scheduled","rescheduled"].includes(r.status)&&typeof r.scheduled_label==="string"?{schedule:r.scheduled_label}:{}),...(r.status==="returned"&&typeof r.last_reason==="string"?{reason:r.last_reason}:{} )});
   }
   if(!d.more)break;if(page===4)group.partial=true;
  }
  groups.push(group);
 }
 return {groups,available:groups.length>0};
}
