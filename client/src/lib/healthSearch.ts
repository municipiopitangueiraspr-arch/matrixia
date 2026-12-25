import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
async function call<T>(name:string,args:Record<string,unknown>={}):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export type Category={code:string;label:string;question:string};
export type Rule={id:string;revision:number;code:string;service_id:string;category:string;source_contract:string;return_days:number;active:boolean;service_revision?:number;service_current?:boolean};
export type SearchTask={need_id:string;person_id:string;person_name:string;category:string;label:string;question:string;origin:string;reason:string;need_status:string;service_id:string;service:string;task_id:string;task_status:string;version:number;due_date:string;closed_reason:string|null;priority?:number;overdue?:boolean;attempt_count?:number};
export type SectorNeed={id:string;status:string;version:number;person_name:string;label:string;reason:string;origin:string;service:string;open_task:boolean;verification:string|null;last_task_result:string|null};
export type Attempt={version:number;action:string;mode:string|null;reason:string;next_due:string|null;created_at:string};
export const searchCatalog=(manage=false)=>call<{categories:Category[];rules:Rule[];automation?:Record<string,number>}>("health_search_catalog",{p_manage:manage});
export const saveRule=(r:Omit<Rule,"id"|"revision">&{id:string|null;revision:number|null})=>call("health_search_rule_save",{p_id:r.id,p_expected:r.revision,p_code:r.code,p_service:r.service_id,p_category:r.category,p_contract:r.source_contract,p_days:r.return_days,p_active:r.active});
export const searchList=(person?:string,offset=0,filter:string|null=null)=>call<SearchTask[]>("health_acs_search_list",{p_person:person??null,p_offset:offset,p_filter:filter});
export const searchNext=()=>call<SearchTask|null>("health_acs_search_next");
export const searchHistory=(task:string,offset=0)=>call<Attempt[]>("health_search_attempt_history",{p_task:task,p_offset:offset});
export const openNeed=(op:string,person:string,service:string,rev:number,category:string,reason:string,days:number)=>call("health_acs_open_need",{p_operation:op,p_person:person,p_service:service,p_revision:rev,p_category:category,p_reason:reason,p_days:days});
export const attempt=(op:string,t:SearchTask,mode:string|null,action:string,reason:string,date:string|null,days:number|null)=>call("health_acs_search_attempt",{p_task:t.task_id,p_expected:t.version,p_operation:op,p_mode:mode,p_action:action,p_reason:reason,p_date:date,p_days:days});
export const sectorNeeds=(offset=0)=>call<SectorNeed[]>("health_sector_needs",{p_offset:offset});
export const decideNeed=(op:string,n:SectorNeed,action:string,reference:string,reason:string,days:number|null)=>call("health_need_decision",{p_need:n.id,p_expected:n.version,p_operation:op,p_action:action,p_reference:reference,p_reason:reason,p_days:days});
export const openProfessionalNeed=(op:string,demand:string,category:string,reason:string,days:number)=>call("health_professional_open_need",{p_operation:op,p_demand:demand,p_category:category,p_reason:reason,p_days:days});
export const demandFromNeed=(op:string,n:string,rev:number,reason:string)=>call("health_acs_demand_from_need",{p_need:n,p_operation:op,p_revision:rev,p_reason:reason});

export const sectorNeedHistory=(id:string,offset=0)=>call<Array<{version:number;action:string;source_reference:string|null;reason:string|null;created_at:string}>>("health_sector_need_history",{p_need:id,p_offset:offset});

export const canOpenSectorNeeds=()=>call<boolean>("health_sector_needs_allowed",{});
