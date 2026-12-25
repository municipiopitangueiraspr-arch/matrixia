import {supabase} from "./supabase";
import type {SearchTask} from "./healthSearch";
import type {OfflineData} from "./acsSecureOffline";
import {municipalToday} from "./acsFieldContacts";
export const returnActions=["RETORNAR","AUSENTE","ENDERECO_NAO_LOCALIZADO","ADIAMENTO","ADIAR_SEM_CONTATO"];
export const searchActions=[...returnActions,"RECUSA","DIVERGENCIA","ORIENTADO"];
// This RPC is the sole authoritative ranker. Offline permits the single next
// task prepared by the server, never a guessed rank from an older/paged list.
export async function fetchOfflineSearchNext():Promise<SearchTask|null>{
 const {data,error}=await supabase.rpc("health_acs_search_next");if(error)throw Error("Não foi possível preparar a próxima busca autorizada.");
 if(data===null)return null;if(!data||typeof data.task_id!=="string"||data.task_status!=="ABERTA"||data.need_status!=="PENDENTE"||typeof data.version!=="number"||typeof data.due_date!=="string")throw Error("Próxima busca inválida.");
 return data as SearchTask;
}
export function preparedSearchNext(d:OfflineData):SearchTask|null{
 if(!d.lease.tasks.includes("acs.busca.registrar")||d.catalogs.searchNextConsumed===true||d.operations.some(o=>o.rpc.name==="health_acs_search_attempt"&&o.status==="pending"))return null;
 const task=d.catalogs.searchNext as SearchTask|null|undefined;
 return task&&task.task_status==="ABERTA"&&task.need_status==="PENDENTE"&&task.due_date<=municipalToday()?task:null;
}
export function assertNextSearch(d:OfflineData,args:Record<string,unknown>){
 const t=preparedSearchNext(d);if(!t||args.p_task!==t.task_id||args.p_expected!==t.version)throw Error("Execute apenas a próxima busca definida pelo sistema. Reconecte para atualizar a ordem.");
 const action=String(args.p_action);if(!searchActions.includes(action))throw Error("Resultado inválido.");
 if(action==="ADIAR_SEM_CONTATO"&&(args.p_mode!==null||typeof args.p_reason!=="string"||args.p_reason.trim().length<3||typeof args.p_date!=="string"||args.p_date<=municipalToday()||args.p_days!==null))throw Error("Justifique o adiamento sem contato e escolha uma data futura.");
}
