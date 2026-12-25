import {supabase} from "@/lib/supabase";
import type {FieldSnapshot} from "./acsFieldTerritory";
export type IndicatorGroup="cadastro"|"visitas"|"retornos"|"acompanhamentos"|"buscas";
export type LotIndicators={lot_id:string;cadastro?:{updates:number;last_update?:string};visitas?:{realized?:number;attempted?:number;last_contact?:string;last_realized?:string;planned?:number;overdue?:number};retornos?:{open:number;overdue:number;done:number;next_return?:string};acompanhamentos?:{open:number;done:number};buscas?:{open:number;overdue:number;done:number}};
export const indicatorGroups:Record<IndicatorGroup,string>={cadastro:"Atualizações cadastrais",visitas:"Visitas e contatos",retornos:"Retornos pendentes",acompanhamentos:"Acompanhamentos",buscas:"Busca ativa"};
export type IndicatorStatus="NAO_AVALIADO"|"REGISTRADO"|"PENDENTE"|"ATRASADO"|"CONCLUIDO";
export function indicatorStatus(row:LotIndicators|undefined,group:IndicatorGroup):IndicatorStatus{
 const fact=row?.[group];if(!fact)return "NAO_AVALIADO";
 if(group==="cadastro")return row!.cadastro!.updates>0?"REGISTRADO":"NAO_AVALIADO";
 if(group==="visitas"){const v=row!.visitas!;return v.overdue?"ATRASADO":v.planned||v.attempted&&!v.realized?"PENDENTE":v.realized?"REGISTRADO":"NAO_AVALIADO";}
 const v=row![group] as {open:number;overdue?:number;done:number};return v.overdue?"ATRASADO":v.open?"PENDENTE":v.done?"CONCLUIDO":"NAO_AVALIADO";
}
export async function fetchMapIndicators(snapshot:FieldSnapshot,signal?:AbortSignal):Promise<Record<string,LotIndicators>>{
 const c=snapshot.context;if(!c.map_version_id)return {};const all:Record<string,LotIndicators>={};
 const checkAbort=()=>{if(signal?.aborted)throw new Error("Consulta cancelada.");};
 const page=async(o:number)=>{
  checkAbort();const ids=snapshot.lots.slice(o,o+100).map(l=>l.id),req=supabase.rpc("health_acs_map_indicators",{p_area:c.microarea_id,p_assignment:c.assignment_id,p_map:c.map_version_id,p_lots:ids});
  const response:{data:{map_version_id:string;microarea_id:string;assignment_id:string;items:LotIndicators[]}|null;error:unknown}=await(signal&&typeof req.abortSignal==="function"?req.abortSignal(signal):req);
  checkAbort();const {data,error}=response;
  if(error)throw new Error("Sua autorização ou mapa mudou. Atualize a consulta.");
  if(!data||data.map_version_id!==c.map_version_id||data.microarea_id!==c.microarea_id||data.assignment_id!==c.assignment_id||!Array.isArray(data.items)||data.items.length!==ids.length)throw new Error("Indicadores indisponíveis. Atualize a consulta.");
  for(const row of data.items){if(!ids.includes(row.lot_id)||all[row.lot_id])throw new Error("Os lotes mudaram. Atualize a consulta.");all[row.lot_id]=row;}
 };
 for(let o=0;o<snapshot.lots.length;o+=200)await Promise.all([page(o),...(o+100<snapshot.lots.length?[page(o+100)]:[])]);
 checkAbort();return all;
}
