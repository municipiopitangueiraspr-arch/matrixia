import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
export type Service={id:string;code:string;revision:number;label:string;description:string;active:boolean;team_id?:string;recipient_role?:string};
export type Demand={id:string;status:string;version:number;appointment:string|null;updated_at:string;service:string;person_name:string|null;reason:string|null;unread:boolean};
export type DemandEvent={version:number;action:string;status:string;appointment:string|null;reason:string|null;created_at:string};
async function call<T>(name:string,args:Record<string,unknown>):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export const services=(manage=false)=>call<Service[]>("health_services",{p_manage:manage});
export const saveService=(s:Omit<Service,"id"|"revision">&{id:string|null;revision:number|null})=>call<{id:string;revision:number}>("health_service_save",{p_id:s.id,p_expected:s.revision,p_code:s.code,p_label:s.label,p_description:s.description,p_team:s.team_id,p_role:s.recipient_role,p_active:s.active});
export const createDemand=(op:string,person:string,s:Service,reason:string,contact:string|null,followup:string|null)=>call<{id:string;status:string;version:number}>("health_acs_create_demand",{p_operation:op,p_person:person,p_service:s.id,p_revision:s.revision,p_reason:reason,p_contact:contact,p_followup:followup});
export const demands=(inbox=false,offset=0,filter:string|null=null)=>call<Demand[]>("health_demands_list",{p_inbox:inbox,p_offset:offset,p_filter:filter});
export const demandHistory=(id:string,offset=0)=>call<DemandEvent[]>("health_demand_history",{p_id:id,p_offset:offset});
export const demandTransition=(d:Demand,op:string,action:string,appointment:string|null,reason:string|null)=>call<{id:string;status:string;version:number}>("health_demand_transition",{p_id:d.id,p_expected:d.version,p_operation:op,p_action:action,p_appointment:appointment,p_reason:reason});
export const demandActions:Record<string,string[]>={ENVIADA:["ACEITAR","REPROVAR"],ACEITA_AGUARDANDO:["AGENDAR","REPROVAR"],AGENDADA:["FALTA","REAGENDAR","REALIZAR"],NAO_COMPARECEU:["REAGENDAR"]};
export const demandLabel=(x:string)=>({ENVIADA:"Enviada",ACEITA_AGUARDANDO:"Aceita, aguardando agendamento",REPROVADA:"Reprovada",AGENDADA:"Agendada",NAO_COMPARECEU:"Não compareceu",REALIZADA:"Realizada",ENVIAR:"Enviada",ACEITAR:"Aceitar e aguardar agendamento",REPROVAR:"Reprovar",AGENDAR:"Agendar",REAGENDAR:"Reagendar",FALTA:"Registrar não comparecimento",REALIZAR:"Confirmar atendimento realizado"} as Record<string,string>)[x]??x;
