import {supabase} from "@/lib/supabase";
export type FieldQuestion={key:string;prompt:string;kind:"TEXT"|"SELECT"|"INTEGER"|"DATE"|"CPF"|"CNS";required:boolean;options:string[]|null};
export type FieldAnswer=string|number|null;
export type FieldDraft={id:string;flow:"DOMICILIO"|"FAMILIA"|"PESSOA";revision:number;version:number;status:string;lot_id:string;building_id:string;expires_at:string;answers:Record<string,FieldAnswer>;questions:FieldQuestion[];ready:boolean};
export type FieldDraftSummary=Pick<FieldDraft,"id"|"flow"|"lot_id"|"building_id"|"version"|"expires_at">&{updated_at:string};
export class DraftError extends Error {constructor(message:string,public code?:string){super(message);}}
async function call<T>(name:string,args?:Record<string,unknown>):Promise<T>{
 const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);
 return data as T;
}
export const startFieldDraft=(operation:string,lot:string,building:string,map:string)=>call<FieldDraft>("health_acs_start_draft",{p_operation:operation,p_lot:lot,p_building:building,p_map:map});
export const readFieldDraft=(id:string)=>call<FieldDraft>("health_acs_read_draft",{p_id:id});
export const listFieldDrafts=()=>call<FieldDraftSummary[]>("health_acs_list_drafts");
export const answerFieldDraft=(draft:FieldDraft,operation:string,key:string,answer:FieldAnswer)=>call<FieldDraft>("health_acs_answer_draft",{p_id:draft.id,p_expected:draft.version,p_operation:operation,p_key:key,p_answer:answer});
export const abandonFieldDraft=(draft:FieldDraft,operation:string)=>call<void>("health_acs_abandon_draft",{p_id:draft.id,p_expected:draft.version,p_operation:operation});
export function firstUnanswered(draft:FieldDraft){return draft.questions.findIndex(q=>!Object.hasOwn(draft.answers,q.key));}
export function parseFieldAnswer(q:FieldQuestion,value:string):FieldAnswer {
 const s=value.trim();if(!s){if(q.required)throw new Error("Responda a pergunta antes de continuar.");return null;}
 if(q.kind==="INTEGER"){if(!/^\d{1,3}$/.test(s)||Number(s)<1)throw new Error("Informe um número inteiro de 1 a 999.");return Number(s);}
 if(q.kind==="SELECT"&&!q.options?.includes(s))throw new Error("Escolha uma opção disponível.");
 return s;
}
// Deliberadamente sem IndexedDB/localStorage/sessionStorage de respostas pessoais.

export type FieldHousehold={id:string;unit_reference:string;version:number;declared_residents:number};
export type FieldCommit={id:string;version:number;status:"EFETIVADO"};
export const listFieldHouseholds=(lot:string,building:string,map:string)=>call<FieldHousehold[]>("health_acs_list_households",{p_lot:lot,p_building:building,p_map:map});
export const startHouseholdUpdate=(operation:string,household:string,map:string)=>call<FieldDraft>("health_acs_start_household_update",{p_operation:operation,p_household:household,p_map:map});
export const commitFieldHousehold=(draft:FieldDraft,operation:string)=>call<FieldCommit>("health_acs_commit_household",{p_id:draft.id,p_expected:draft.version,p_operation:operation});
export type FieldMember={id:string;person_id:string;name:string;relationship:string;responsible:boolean};
export type FieldFamily={id:string;reference:string;declared_members:number;version:number;members:FieldMember[];pending_reviews:number};
export type FamilyJourneyTarget={household:string;family:string|null;member:string|null;flow:"FAMILIA"|"PESSOA";map:string};
export const listFieldFamilies=(household:string)=>call<FieldFamily[]>("health_acs_list_families",{p_household:household});
export const startFamilyPerson=(operation:string,target:FamilyJourneyTarget)=>call<FieldDraft>("health_acs_open_family_person",{p_operation:operation,p_household:target.household,p_family:target.family,p_member:target.member,p_flow:target.flow,p_map:target.map});
export const commitFamilyPerson=(draft:FieldDraft,operation:string)=>call<{id:string;version:number;status:"EFETIVADO"|"REVISAO_PENDENTE"}>("health_acs_commit_family_person",{p_id:draft.id,p_expected:draft.version,p_operation:operation});
export type MovementKind="TRANSFERENCIA"|"SAIDA"|"OBITO";
export type MoveTarget={id:string;reference:string;household:string;lot:string|null};
export type MovementResult={id:string;status:"PENDENTE"|"EFETIVADO"|"REJEITADO"};
export type MovementNotice=MovementResult&{kind:MovementKind;created_at:string;decided_at:string|null};
export type DeathReview={id:string;name:string;reason:string;reported_date:string;created_at:string;status:string};
export const listMoveTargets=(member:string)=>call<MoveTarget[]>("health_acs_move_targets",{p_member:member});
export const recordMovement=(operation:string,member:string,kind:MovementKind,target:string|null,relationship:string|null,replacement:string|null,date:string|null,reason:string)=>call<MovementResult>("health_acs_record_movement",{p_operation:operation,p_member:member,p_kind:kind,p_target:target,p_relationship:relationship,p_replacement:replacement,p_date:date,p_reason:reason});
export const listMyMovements=()=>call<MovementNotice[]>("health_acs_my_movements");
export const listDeathReviews=()=>call<DeathReview[]>("health_acs_manager_deaths");
export const decideDeath=(id:string,operation:string,accept:boolean,reason:string)=>call<MovementResult>("health_acs_decide_death",{p_id:id,p_operation:operation,p_accept:accept,p_reason:reason});
export type BuildingProgress={etapa1:string;etapa2:string;inventario_confirmado:boolean};
export const fieldBuildingProgress=(lot:string,building:string,map:string)=>call<BuildingProgress>("health_acs_building_progress",{p_lot:lot,p_building:building,p_map:map});
export const confirmBuildingInventory=(operation:string,lot:string,building:string,map:string,units:number)=>call<BuildingProgress>("health_acs_confirm_inventory",{p_operation:operation,p_lot:lot,p_building:building,p_map:map,p_units:units});
export type IdentityReview={id:string;name:string;birth:string;reason:string;created_at:string;approval:"PROVISORIO"|"VINCULAR"|"TRANSFERIR"|"REJEITAR_OU_CORRIGIR";replacement_options:{id:string;name:string}[]};
export type AcsFieldNotice={id:string;kind:"TRANSFERENCIA_ENCERRADA"|"IDENTIDADE_RESOLVIDA"|"IDENTIDADE_REJEITADA";created_at:string};
export const listIdentityReviews=()=>call<IdentityReview[]>("health_acs_manager_identity_reviews");
export const decideIdentity=(id:string,operation:string,accept:boolean,replacement:string|null,reason:string)=>call<{id:string;status:"RESOLVIDA"|"REJEITADA"}>("health_acs_decide_identity",{p_id:id,p_operation:operation,p_accept:accept,p_replacement:replacement,p_reason:reason});
export const listFieldNotifications=()=>call<AcsFieldNotice[]>("health_acs_my_notifications");
export type FamilyMoveKind="LOCAL"|"GESTAO"|"SAIDA";
export type FamilyMoveTarget={id:string;unit_reference:string;lot:string|null;address_line?:string;address_number?:string};
export type FamilyMoveReview={id:string;reason:string;created_at:string;reference:string;family_version:number};
export type FamilyMoveNotice=MovementResult&{kind:FamilyMoveKind;created_at:string;decided_at:string|null};
export const listFamilyMoveTargets=(family:string)=>call<FamilyMoveTarget[]>("health_acs_family_move_targets",{p_family:family});
export const recordFamilyMove=(operation:string,family:string,kind:FamilyMoveKind,target:string|null,reason:string)=>call<MovementResult>("health_acs_record_family_move",{p_operation:operation,p_family:family,p_kind:kind,p_target:target,p_reason:reason});
export const listManagerFamilyMoves=()=>call<FamilyMoveReview[]>("health_acs_manager_family_moves");
export const searchManagerFamilyMoveTargets=(id:string,query:string)=>call<FamilyMoveTarget[]>("health_acs_manager_move_destinations",{p_id:id,p_query:query});
export const decideFamilyMove=(id:string,operation:string,accept:boolean,target:string|null,reason:string)=>call<MovementResult>("health_acs_decide_family_move",{p_id:id,p_operation:operation,p_accept:accept,p_target:target,p_reason:reason});
export const listMyFamilyMoves=()=>call<FamilyMoveNotice[]>("health_acs_my_family_moves");
