import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
export type FollowupOption={code:string;label:string};
export type FollowupCatalog={categories:FollowupOption[];barriers:FollowupOption[]};
export type Followup={id:string;person_id:string;name:string;category:string;status:"ABERTO"|"ENCERRADO";version:number;opened_at:string;updated_at:string;next_due:string|null;barrier:string|null};
export type FollowupEvent={id:string;version:number;action:"ABRIR"|"OBSERVAR"|"ENCERRAR";event_date:string;source:string|null;barrier:string|null;report:string|null;guidance:string|null;next_action:string|null;closing_reason:string|null;contact_id:string|null};
export type FollowupInput={person:string;followup:Followup|null;action:"ABRIR"|"OBSERVAR"|"ENCERRAR";category:string;source:string|null;barrier:string|null;report:string|null;guidance:string|null;nextAction:string|null;contact:string|null;date:string|null;days:number|null;closeReason:string|null};
async function call<T>(name:string,args?:Record<string,unknown>):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export const getFollowupCatalog=()=>call<FollowupCatalog>("health_acs_followup_catalog");
export const listFollowups=(person?:string,offset=0,filter:string|null=null,category:string|null=null,search:string|null=null)=>call<Followup[]>("health_acs_followups",{p_person:person??null,p_offset:offset,p_filter:filter,p_category:category,p_search:search});
export const followupHistory=(id:string,offset=0)=>call<FollowupEvent[]>("health_acs_followup_history",{p_id:id,p_offset:offset});
export const saveFollowup=(operation:string,i:FollowupInput)=>call<{id:string;version:number;status:string}>("health_acs_followup_event",{p_operation:operation,p_followup:i.followup?.id??null,p_expected:i.followup?.version??null,p_person:i.person,p_action:i.action,p_category:i.category,p_source:i.source,p_barrier:i.barrier,p_report:i.report,p_guidance:i.guidance,p_next_action:i.nextAction,p_contact:i.contact,p_date:i.date,p_days:i.days,p_close_reason:i.closeReason});
