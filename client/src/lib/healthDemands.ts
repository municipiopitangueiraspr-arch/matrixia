import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
export type AcceptanceMode="AVALIACAO"|"AUTOMATICO";
export type ServiceNature="ASSISTENCIAL"|"ADMINISTRATIVA";
export type ServiceOrigin="ACS"|"PROFISSIONAL"|"RECEPCAO"|"TRIAGEM";
export type ServiceReason={label:string};
export type ServiceRequiredField={field:"reason"|"contact"|"followup";label:string};
export type Service={id:string;code:string;revision:number;label:string;description:string;active:boolean;team_id?:string|null;recipient_role?:string|null;priority?:number;has_destination?:boolean;acceptance_mode?:AcceptanceMode;nature?:ServiceNature;audience?:string|null;instructions?:string|null;requirements?:string|null;reasons?:ServiceReason[];required_fields?:ServiceRequiredField[];origin_codes?:ServiceOrigin[];confidential?:boolean;sla_business_days?:number|null;establishment_id?:string|null;destination_ready?:boolean};
export type Demand={id:string;status:string;version:number;appointment:string|null;updated_at:string;service:string;person_name:string|null;reason:string|null;unread:boolean;priority?:number;awaiting_route?:boolean;last_action?:string;acceptance_mode?:AcceptanceMode;nature?:ServiceNature;sla_overdue?:boolean};
export type DemandAssignee={assignment_id?:string|null;name?:string|null};
export type WorklistItem=Demand&{service_id?:string;service_revision?:number;team_id?:string|null;team_name?:string|null;unit_name?:string|null;recipient_role?:string|null;assignee_assignment_id?:string|null;assignee_name?:string|null;assignee_professional_id?:string|null};
export type WorklistCounts={total:number;by_status:Record<string,number>;overdue:number;unassigned:number};
export type Worklist={items:WorklistItem[];total:number;counts:WorklistCounts};
export type DemandOperator={assignment_id:string;label:string;role_id:string};
export type WorklistFilters={query?:string|null;service?:string|null;team?:string|null;priority?:number|null;assignee?:string|null;overdue?:boolean|null;status?:string|null};
export type DemandEvent={version:number;action:string;status:string;appointment:string|null;reason:string|null;created_at:string};
async function call<T>(name:string,args:Record<string,unknown>):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export const services=(manage=false)=>call<Service[]>("health_services",{p_manage:manage});
export type ServiceDraft={id:string|null;revision:number|null;code:string;label:string;description:string;team_id:string|null;recipient_role:string|null;active:boolean;priority:number;acceptance_mode:AcceptanceMode;nature:ServiceNature;audience:string;instructions:string;requirements:string;reasons:ServiceReason[];required_fields:ServiceRequiredField[];origin_codes:ServiceOrigin[];confidential:boolean;sla_business_days:number|null;establishment_id:string|null};
export const saveService=(s:ServiceDraft)=>call<{id:string;revision:number}>("health_service_save_v4",{p_id:s.id,p_expected:s.revision,p_code:s.code,p_label:s.label,p_description:s.description,p_team:s.team_id,p_role:s.recipient_role,p_active:s.active,p_priority:s.priority,p_acceptance:s.team_id?s.acceptance_mode:"AVALIACAO",p_nature:s.nature,p_audience:s.audience||null,p_instructions:s.instructions||null,p_requirements:s.requirements||null,p_reasons:s.reasons,p_required_fields:s.required_fields,p_origins:s.origin_codes,p_confidential:s.confidential,p_sla:s.sla_business_days,p_establishment:s.establishment_id});
export const createDemand=(op:string,person:string|null,s:Service,reason:string,contact:string|null,followup:string|null)=>call<{id:string;status:string;version:number;awaiting_route?:boolean}>("health_create_demand",{p_operation:op,p_person:person,p_service:s.id,p_revision:s.revision,p_reason:reason,p_contact:contact,p_followup:followup});
export const demands=(inbox=false,offset=0,filter:string|null=null)=>call<Demand[]>("health_demands_list",{p_inbox:inbox,p_offset:offset,p_filter:filter});
export const demandHistory=(id:string,offset=0)=>call<DemandEvent[]>("health_demand_history",{p_id:id,p_offset:offset});
export const demandTransition=(d:Demand,op:string,action:string,appointment:string|null,reason:string|null)=>call<{id:string;status:string;version:number}>("health_demand_transition",{p_id:d.id,p_expected:d.version,p_operation:op,p_action:action,p_appointment:appointment,p_reason:reason});
export const demandActions:Record<string,string[]>={ENVIADA:["RECEBER","DEVOLVER","REPROVAR"],RECEBIDA:["ACEITAR","DEVOLVER","REPROVAR"],ACEITA_AGUARDANDO:["AGENDAR","DEVOLVER","REPROVAR"],AGENDADA:["FALTA","REAGENDAR","REALIZAR"],NAO_COMPARECEU:["REAGENDAR"]};
/** Ações oferecidas pela mesa: base por situação + encerramento administrativo. */
export const demandActionsFor=(d:Pick<Demand,"status"|"nature">):string[]=>{const base=demandActions[d.status]??[];return d.nature==="ADMINISTRATIVA"&&["ENVIADA","RECEBIDA","ACEITA_AGUARDANDO"].includes(d.status)?[...base,"CONCLUIR"]:base;};
export const demandLabel=(x:string)=>({ENVIADA:"Enviada",RECEBIDA:"Recebida",DEVOLVIDA:"Devolvida para correção",RECEBER:"Confirmar recebimento",DEVOLVER:"Devolver para correção",REENVIAR:"Reenviada",ENCAMINHAR:"Encaminhada ao setor",ACEITA_AGUARDANDO:"Aceita, aguardando agendamento",REPROVADA:"Reprovada",AGENDADA:"Agendada",NAO_COMPARECEU:"Não compareceu",REALIZADA:"Realizada",CONCLUIDA:"Concluída (administrativa)",CONCLUIR:"Concluir solicitação administrativa",ASSUMIR:"Assumida pelo responsável",ATRIBUIR:"Atribuída ao responsável",ENVIAR:"Enviada",ACEITAR:"Aceitar e aguardar agendamento",REPROVAR:"Reprovar",AGENDAR:"Agendar",REAGENDAR:"Reagendar",FALTA:"Registrar não comparecimento",REALIZAR:"Confirmar atendimento realizado"} as Record<string,string>)[x]??x;

export const resendDemand=(d:Demand,op:string,reason:string)=>call<{id:string;status:string;version:number}>("health_acs_resend_demand",{p_id:d.id,p_expected:d.version,p_operation:op,p_reason:reason});
export const priorityLabel=(n=0)=>["Normal","Preferencial","Alta","Prioritária"][n]??"Normal";
export const routeDemand=(d:Demand,op:string)=>call<{id:string;status:string;version:number}>("health_demand_route",{p_id:d.id,p_expected:d.version,p_operation:op});
export const worklist=(offset=0,f:WorklistFilters={})=>call<Worklist>("health_demands_worklist",{p_offset:offset,p_query:f.query??null,p_service:f.service??null,p_team:f.team??null,p_priority:f.priority??null,p_assignee:f.assignee??null,p_overdue:f.overdue??null,p_status:f.status??null});
export const demandOperators=(serviceId:string,revision:number)=>call<DemandOperator[]>("health_demand_operators",{p_service:serviceId,p_revision:revision});
export const assignDemand=(d:Demand,op:string,assignee:string|null)=>call<{id:string;status:string;version:number}>("health_demand_assign",{p_id:d.id,p_expected:d.version,p_operation:op,p_assignee:assignee});
export type TriageAssignment={assignment_id:string;label:string;unit_name:string;role_id:string;active:boolean;eligible?:boolean};
export const triageAssignments=()=>call<TriageAssignment[]>("health_demand_triage_list",{});
export const setTriageAssignment=(id:string,active:boolean)=>call<TriageAssignment[]>("health_demand_triage_set",{p_assignment:id,p_active:active});
export const canOpenDemandInbox=()=>call<boolean>("health_demand_inbox_allowed",{});
// Fase 4 — avisos ao criador, contagens de pendências e visão gerencial.
export type DemandNotice={notification_id:string;event_id:string;demand_id:string;action:string;status:string;version:number;appointment:string|null;justification:string|null;created_at:string;read_at:string|null;service:string};
export type DemandPendingCounts={active:number;awaiting_action:number;finalized:number;unread:number};
export type DemandManagerSummary={total:number;by_status:Record<string,number>;completed_in_period:number;overdue:number;due_soon:number;avg_wait_days:number|null;by_sector:{sector:string;unit_name:string;total:number;active:number;overdue:number}[];by_service:{service:string;total:number;active:number;overdue:number}[];definitions?:Record<string,string>};
export const myNotices=(offset=0)=>call<DemandNotice[]>("health_demand_my_notices",{p_offset:offset});
export const markNoticeRead=(notificationId:string)=>call<{id:string;read_at:string|null}>("health_demand_mark_read",{p_notification:notificationId});
export const pendingCounts=()=>call<DemandPendingCounts>("health_demand_pending_counts",{});
export const managerSummary=(from:string|null=null,to:string|null=null)=>call<DemandManagerSummary>("health_demand_manager_summary",{p_from:from,p_to:to,p_service:null,p_team:null,p_status:null});
export const demandAuditList=(demandId:string|null=null,offset=0)=>call<{id:number;created_at:string;action:string;entity_id:string;before_data:unknown;after_data:unknown;reason:string|null}[]>("health_demand_audit_list",{p_from:null,p_to:null,p_demand:demandId,p_offset:offset});
