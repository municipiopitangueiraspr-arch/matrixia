// ACS active-search projection: use the existing canonical list and scope,
// never infer attendance from an unrelated row or ask the model for identities.
type Read=(op:string,fields?:Record<string,unknown>)=>Promise<any>;
export type MiaSearchTarget={assignment:string;posting:string;case:string;revision:string;today:string};
type Item={target?:MiaSearchTarget;name:string;preferred?:string;reference?:string;due:string|null;status:string};
export async function miaAcsMissed(read:Read){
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
    if(x?.source_kind!=="missed_appointment"||["refused","resolved"].includes(x.status))continue;
    if(typeof x.id!=="string"||typeof x.full_name!=="string")throw Error("Registro indisponível.");
    if(seen.has(x.id))continue;seen.add(x.id);
    const target=typeof x.revision==="string"&&/^\d+$/.test(x.revision)&&typeof d.today==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d.today)?{assignment:scope.assignment,posting:scope.posting,case:x.id,revision:x.revision,today:d.today}:undefined;
    group.items.push({...(target?{target}:{}),name:x.full_name,...(typeof x.preferred_name==="string"&&x.preferred_name.trim()&&x.preferred_name!==x.full_name?{preferred:x.preferred_name}:{}),...(typeof x.unit_reference==="string"&&x.unit_reference.trim()?{reference:x.unit_reference}:{}),due:typeof x.due_on==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.due_on)?x.due_on:null,status:x.status==="attempted"?"Tentativa registrada":x.status==="rescheduled"?"Reprogramada":"Pendente"});
   }
   if(!d.more_searches)break;
   if(page===4)group.partial=true;
  }
  groups.push(group);
 }
 return {groups,available:groups.length>0};
}
