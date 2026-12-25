import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
async function call<T>(name:string,args:Record<string,unknown>,signal?:AbortSignal):Promise<T>{if(signal?.aborted)throw new Error("Consulta cancelada.");const req=supabase.rpc(name,args);const {data,error}=await(signal&&typeof req.abortSignal==="function"?req.abortSignal(signal):req);if(signal?.aborted)throw new Error("Consulta cancelada.");if(error)throw new DraftError(error.message,error.code);return data as T;}
export type Report={from:string;to:string;as_of:string;area_id:string|null;scope:"ACS"|"GESTAO";lots:number;lot_stages:{etapa1:Record<string,number>;etapa2:Record<string,number>};households:number;families:number;people:number;declared_residents:number;contacts:number;contacts_by_mode:Record<string,number>;contacts_by_outcome:Record<string,number>;visits_realized:number;returns_open:number;visits_planned:number;agenda_overdue:number;followups_open:number;needs_pending:number;needs_verification:number;search_open:number;search_overdue:number;demands_open:number;demands_by_status:Record<string,number>;needs_unassigned:number|null;agenda_unassigned:number|null;unlinked_households:number|null;scope_note:string;buildings?:number;classified_lots?:number;residential_lots?:number;nonresidential_lots?:number;mixed_lots?:number;lots_pending?:number;visits_unsuccessful?:number;returns_overdue?:number;demands_completed?:number;death_pending?:number;identity_pending?:number};
export type Page<T>={items:T[];total:number;offset:number;limit:number};
export type DirectoryItem={id:string;household_id:string|null;lot_id:string|null;building_id:string|null;registry_code:string|null;label:string;context:string|null;family_id?:string|null;member_id?:string|null};
export type DirectoryPage=Page<DirectoryItem>&{map_version_id:string};
export type AuditItem={id:string;actor_uid:string|null;actor_name:string|null;entity_type:string;entity_id:string;action:string;occurred_at:string;has_before?:boolean;has_after?:boolean;audit_origin?:"ONLINE"|"FILA_OFFLINE"|"SISTEMA"|null;audit_sync_at?:string|null};
export type Unassigned={id:string;kind:string;status:string;updated_at:string;area_id:string|null;area_code:string|null;issue:string};
export const report=(manage:boolean,area:string|null,from:string,to:string)=>call<Report>("health_acs_reports",{p_manage:manage,p_area:area,p_from:from,p_to:to});
export const exportReport=(from:string,to:string,format:"CSV"|"IMPRESSAO")=>call<Report>("health_acs_export_report",{p_from:from,p_to:to,p_format:format});
export type ReportFilters={unit:string|null;team:string|null;professional:string|null;mode:string|null;outcome:string|null};
export type ReportOptions={units:Array<{id:string;label:string}>;teams:Array<{id:string;label:string;unit_id:string}>;professionals:Array<{id:string;label:string}>};
export const reportOptions=()=>call<ReportOptions>("health_acs_report_options",{});
const filterArgs=(manage:boolean,area:string|null,from:string,to:string,f:ReportFilters)=>({p_manage:manage,p_area:area,p_from:from,p_to:to,p_unit:f.unit,p_team:f.team,p_professional:f.professional,p_mode:f.mode,p_outcome:f.outcome});
export const enhancedReport=(manage:boolean,area:string|null,from:string,to:string,f:ReportFilters)=>Object.values(f).some(Boolean)||manage?call<Report>("health_acs_reports_v2",filterArgs(manage,area,from,to,f)):report(manage,area,from,to);
export const enhancedExport=(manage:boolean,area:string|null,from:string,to:string,f:ReportFilters,format:"CSV"|"IMPRESSAO")=>Object.values(f).some(Boolean)||manage?call<Report>("health_acs_reports_export_v2",{...filterArgs(manage,area,from,to,f),p_format:format}):exportReport(from,to,format);
export const enhancedAudit=(from:string,to:string,actor:string|null,entity:string|null,offset:number,record:string|null,action:string|null,limit=25,origin:string|null=null)=>call<Page<AuditItem>>("health_acs_audit_v3",{p_from:from,p_to:to,p_actor:actor,p_entity:entity,p_offset:offset,p_limit:limit,p_record:record,p_action:action,p_origin:origin});
export const directory=(kind:string,query:string,offset:number,limit=25)=>call<DirectoryPage>("health_acs_directory",{p_kind:kind,p_query:query,p_offset:offset,p_limit:limit});
export const audit=(from:string,to:string,actor:string|null,entity:string|null,offset:number,limit=25)=>call<Page<AuditItem>>("health_acs_audit_list",{p_from:from,p_to:to,p_actor:actor,p_entity:entity,p_offset:offset,p_limit:limit});
export const unassigned=(offset:number,limit=25)=>call<Page<Unassigned>>("health_acs_unassigned",{p_offset:offset,p_limit:limit});
const headings:Record<string,string>={lots:"Lotes vinculados",buildings:"Edificações vinculadas",classified_lots:"Lotes classificados",residential_lots:"Lotes residenciais potenciais",nonresidential_lots:"Lotes não residenciais",mixed_lots:"Lotes de uso misto",lots_pending:"Lotes aguardando classificação",visits_unsuccessful:"Visitas sem realização no período",returns_overdue:"Retornos em atraso",demands_completed:"Solicitações realizadas",death_pending:"Óbitos aguardando análise",identity_pending:"Cadastros aguardando revisão de identidade",households:"Domicílios canônicos",families:"Famílias ativas",people:"Pessoas vinculadas",declared_residents:"Moradores declarados",contacts:"Contatos no período",visits_realized:"Visitas presenciais realizadas no período",returns_open:"Retornos abertos",visits_planned:"Visitas planejadas",agenda_overdue:"Agenda em atraso",followups_open:"Acompanhamentos abertos",needs_pending:"Necessidades pendentes",needs_verification:"Necessidades em verificação",search_open:"Buscas abertas",search_overdue:"Buscas em atraso",demands_open:"Solicitações em aberto",needs_unassigned:"Necessidades sem atribuição",agenda_unassigned:"Agenda sem atribuição",unlinked_households:"Domicílios sem vínculo operacional"};
export const reportRows=(r:Report)=>Object.entries(headings).flatMap(([key,label])=>{const value=r[key as keyof Report];return typeof value==="number"?[{label,value}]:[]});
export const aggregateCsv=(r:Report)=>["Indicador;Quantidade",...reportRows(r).map(x=>`${x.label};${x.value}`),...Object.entries(r.lot_stages).flatMap(([k,v])=>Object.entries(v).map(([a,n])=>`${k} ${a};${n}`)),...Object.entries(r.contacts_by_mode).map(([a,n])=>`Modalidade ${a};${n}`),...Object.entries(r.contacts_by_outcome).map(([a,n])=>`Resultado ${a};${n}`),...Object.entries(r.demands_by_status).map(([a,n])=>`Solicitação ${a};${n}`)].join("\r\n");

export type ReportMapLot={id:string;registry_code:string|null;microarea:string;eligibility:string;etapa1:string;etapa2:string;geometry:import("./acsFieldTerritory").Geometry|null};
type ReportMapPage={map_version_id:string|null;items:ReportMapLot[];total:number;offset:number;limit:number;scope_revision?:string};
export async function reportMap(manage:boolean,area:string|null,filters:ReportFilters,signal?:AbortSignal):Promise<{lots:ReportMapLot[];published:boolean}>{
 const lots:ReportMapLot[]=[];let version:string|null=null;const limit=100;
 const fetchPage=async(offset:number)=>{
 const p=await call<ReportMapPage>("health_acs_report_map",{p_manage:manage,p_area:area,p_unit:filters.unit,p_team:filters.team,p_professional:filters.professional,p_map:version,p_offset:offset,p_limit:limit},signal);
 if(!p||!Array.isArray(p.items)||p.offset!==offset||!Number.isInteger(p.total)||p.total<0||p.total>100000)throw new Error("O território mudou durante a consulta. Atualize o relatório.");
 if(p.items.length!==Math.min(limit,Math.max(0,p.total-offset)))throw new Error("Não foi possível carregar todos os lotes.");
 return p;
 };
 const first=await fetchPage(0),total=first.total,revision=first.scope_revision;
 if(!first.map_version_id){if(total||first.items.length)throw new Error("O mapa mudou durante a consulta.");return {lots:[],published:false};}
 version=first.map_version_id;lots.push(...first.items);
 for(let offset=limit;offset<total;offset+=2*limit){
  const pages=await Promise.all([fetchPage(offset),...(offset+limit<total?[fetchPage(offset+limit)]:[])]);
  if(signal?.aborted)throw new Error("Consulta cancelada.");
  for(const p of pages){if(p.total!==total||p.map_version_id!==version||p.scope_revision!==revision)throw new Error("O território mudou durante a consulta. Atualize o relatório.");lots.push(...p.items);}
 }
 if(lots.length!==total||new Set(lots.map(x=>x.id)).size!==lots.length)throw new Error("A lista territorial mudou durante a consulta. Atualize o relatório.");
 return {lots,published:true};
}
export type AuditTarget={id:string;label:string;context:string|null};
export const auditTargets=(kind:"PESSOA"|"FAMILIA"|"DOMICILIO",query:string)=>call<AuditTarget[]>("health_acs_audit_targets",{p_kind:kind,p_query:query});

export type AuditDetail={before:Record<string,string|number|boolean>;after:Record<string,string|number|boolean>;changed_keys:string[];protected_content:boolean;origin:string|null;synchronized_at:string|null};
export const auditDetail=(event:AuditItem)=>call<AuditDetail>("health_acs_audit_detail",{p_entity:event.entity_type,p_event:event.id,p_record:event.entity_id,p_action:event.action});
