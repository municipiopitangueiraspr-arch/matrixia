import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
export type AcceptanceMode="AVALIACAO"|"AUTOMATICO";
export type Service={id:string;code:string;revision:number;label:string;description:string;active:boolean;team_id?:string|null;recipient_role?:string|null;priority?:number;has_destination?:boolean;acceptance_mode?:AcceptanceMode};
export type Demand={id:string;status:string;version:number;appointment:string|null;updated_at:string;service:string;person_name:string|null;reason:string|null;unread:boolean;priority?:number;awaiting_route?:boolean;last_action?:string;acceptance_mode?:AcceptanceMode};
export type DemandEvent={version:number;action:string;status:string;appointment:string|null;reason:string|null;created_at:string};
async function call<T>(name:string,args:Record<string,unknown>):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export const services=(manage=false)=>call<Service[]>("health_services",{p_manage:manage});
export const saveService=(s:Omit<Service,"id"|"revision">&{id:string|null;revision:number|null})=>call<{id:string;revision:number}>("health_service_save_v3",{p_id:s.id,p_expected:s.revision,p_code:s.code,p_label:s.label,p_description:s.description,p_team:s.team_id||null,p_role:s.recipient_role||null,p_active:s.active,p_priority:s.priority??0,p_acceptance:s.team_id?s.acceptance_mode??"AVALIACAO":"AVALIACAO"});
export const createDemand=(op:string,person:string,s:Service,reason:string,contact:string|null,followup:string|null)=>call<{id:string;status:string;version:number}>("health_acs_create_demand",{p_operation:op,p_person:person,p_service:s.id,p_revision:s.revision,p_reason:reason,p_contact:contact,p_followup:followup});
export const demands=(inbox=false,offset=0,filter:string|null=null)=>call<Demand[]>("health_demands_list",{p_inbox:inbox,p_offset:offset,p_filter:filter});
export const demandHistory=(id:string,offset=0)=>call<DemandEvent[]>("health_demand_history",{p_id:id,p_offset:offset});
export const demandTransition=(d:Demand,op:string,action:string,appointment:string|null,reason:string|null)=>call<{id:string;status:string;version:number}>("health_demand_transition",{p_id:d.id,p_expected:d.version,p_operation:op,p_action:action,p_appointment:appointment,p_reason:reason});
export const demandActions:Record<string,string[]>={ENVIADA:["RECEBER","DEVOLVER","REPROVAR"],RECEBIDA:["ACEITAR","DEVOLVER","REPROVAR"],ACEITA_AGUARDANDO:["AGENDAR","DEVOLVER","REPROVAR"],AGENDADA:["FALTA","REAGENDAR","REALIZAR"],NAO_COMPARECEU:["REAGENDAR"]};
export const demandLabel=(x:string)=>({ENVIADA:"Enviada",RECEBIDA:"Recebida",DEVOLVIDA:"Devolvida para correção",RECEBER:"Confirmar recebimento",DEVOLVER:"Devolver para correção",REENVIAR:"Reenviada",ENCAMINHAR:"Encaminhada ao setor",ACEITA_AGUARDANDO:"Aceita, aguardando agendamento",REPROVADA:"Reprovada",AGENDADA:"Agendada",NAO_COMPARECEU:"Não compareceu",REALIZADA:"Realizada",ENVIAR:"Enviada",ACEITAR:"Aceitar e aguardar agendamento",REPROVAR:"Reprovar",AGENDAR:"Agendar",REAGENDAR:"Reagendar",FALTA:"Registrar não comparecimento",REALIZAR:"Confirmar atendimento realizado"} as Record<string,string>)[x]??x;

export const resendDemand=(d:Demand,op:string,reason:string)=>call<{id:string;status:string;version:number}>("health_acs_resend_demand",{p_id:d.id,p_expected:d.version,p_operation:op,p_reason:reason});
export const priorityLabel=(n=0)=>["Normal","Preferencial","Alta","Prioritária"][n]??"Normal";
export const routeDemand=(d:Demand,op:string)=>call<{id:string;status:string;version:number}>("health_demand_route",{p_id:d.id,p_expected:d.version,p_operation:op});
export type TriageAssignment={assignment_id:string;label:string;unit_name:string;role_id:string;active:boolean;eligible?:boolean};
export const triageAssignments=()=>call<TriageAssignment[]>("health_demand_triage_list",{});
export const setTriageAssignment=(id:string,active:boolean)=>call<TriageAssignment[]>("health_demand_triage_set",{p_assignment:id,p_active:active});
export const canOpenDemandInbox=()=>call<boolean>("health_demand_inbox_allowed",{});
