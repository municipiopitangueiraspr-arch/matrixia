import {supabase} from "@/lib/supabase";
import {GovError,govError,verifyIdentity,missingRpc} from "./service";

export const UNIT_TYPES = [
 ["MUNICIPIO","Município"],["ORGAO","Órgão"],["SECRETARIA","Secretaria"],["DEPARTAMENTO","Departamento"],
 ["DIVISAO","Divisão"],["ASSESSORIA","Assessoria"],["COMISSAO","Comissão"],["UNIDADE","Unidade"]
] as const;
export type UnitKind = typeof UNIT_TYPES[number][0];
export type UnitRecord = {
 id:string; code:string; name:string; parent_id:string|null; unit_type:UnitKind;
 description:string|null; sort_order:number|null; is_active:boolean;
 child_count:number; assignment_count:number; effective_count:number; team_count:number; establishment_count:number;
};
export type ModuleRecord = {
 id:string; label:string; description:string|null; icon_name:string|null; status_label:string|null; sort_order:number|null;
 is_ready:boolean; technical_ready:boolean; protected:boolean; assignment_count:number; effective_count:number;
};
export type StructureSnapshot={version:string; units:UnitRecord[]; modules:ModuleRecord[]; module_write_supported:boolean};
export type UnitDraft=Pick<UnitRecord,"id"|"code"|"name"|"parent_id"|"unit_type"|"description"|"sort_order"|"is_active">&{is_new:boolean};
export type ModuleDraft=Pick<ModuleRecord,"id"|"is_ready">;
export type StructureDraft={kind:"organization";unit:UnitDraft}|{kind:"availability";module:ModuleDraft};
export type StructureReview={draft:StructureDraft;version:string;reason:string;key:string};
const normalized=(s:string)=>s.trim().normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
const count=(n:unknown)=>Number.isInteger(n)&&Number(n)>=0;
export function validatedStructure(data:unknown):StructureSnapshot {
 if(!data||typeof data!=="object")throw new GovError("incomplete","Não foi possível confirmar o catálogo.");
 const s=data as StructureSnapshot;
 if(!s.version||typeof s.version!=="string"||!Array.isArray(s.units)||!Array.isArray(s.modules)||typeof s.module_write_supported!=="boolean"
 ||s.units.some(u=>!u||typeof u.id!=="string"||typeof u.code!=="string"||typeof u.name!=="string"||typeof u.is_active!=="boolean"||
    !UNIT_TYPES.some(([id])=>id===u.unit_type)||![u.child_count,u.assignment_count,u.effective_count,u.team_count,u.establishment_count].every(count))
 ||s.modules.some(m=>!m||typeof m.id!=="string"||typeof m.label!=="string"||typeof m.is_ready!=="boolean"||
    typeof m.technical_ready!=="boolean"||typeof m.protected!=="boolean"||![m.assignment_count,m.effective_count].every(count)))
 throw new GovError("incomplete","A estrutura não está completa; nenhuma alteração será feita.");
 return s;
}
export async function loadStructure(uid:string):Promise<StructureSnapshot>{
 await verifyIdentity(uid,true);
 const r=await supabase.rpc("municipal_governance_mia_structure_context");
 if(r.error){if(missingRpc(r.error))throw new GovError("incomplete","Esta instalação ainda não oferece a jornada de estrutura. Use a retaguarda ou procure a equipe responsável.");throw govError(r.error);}
 return validatedStructure(r.data);
}
export function unitDraft(u:UnitRecord):UnitDraft {
 const {id,code,name,parent_id,unit_type,description,sort_order,is_active}=u;
 return {id,code,name,parent_id,unit_type,description,sort_order,is_active,is_new:false};
}
export function newUnitDraft():UnitDraft {
 return {id:crypto.randomUUID(),name:"",code:"",parent_id:null,unit_type:"SECRETARIA",description:"",sort_order:0,is_active:true,is_new:true};
}
export function descendants(units:UnitRecord[],id:string){
 const found=new Set<string>([id]);let changed=true;
 while(changed){changed=false;for(const u of units)if(u.parent_id&&found.has(u.parent_id)&&!found.has(u.id)){found.add(u.id);changed=true}}
 return found;
}
export function unitValidation(d:UnitDraft,s:StructureSnapshot):string|null{
 if(d.name.trim().length<2||d.name.trim().length>160||!d.code.trim()||d.code.trim().length>40)return "Informe um nome e código válidos.";
 const previous=s.units.find(u=>u.id===d.id);
 if((d.description||"").length>500)return "A descrição deve ter até 500 caracteres.";
 if(d.is_new&&d.unit_type==="MUNICIPIO")return "A criação do núcleo municipal exige implantação institucional.";
 if(d.is_new===!!previous)return "A identificação da unidade mudou. Consulte novamente.";
 if(!UNIT_TYPES.some(([id])=>id===d.unit_type))return "Escolha o tipo da unidade.";
 if(s.units.some(u=>u.id!==d.id&&(normalized(u.code)===normalized(d.code)||(u.parent_id===d.parent_id&&normalized(u.name)===normalized(d.name)))))return "Já existe unidade com esse código ou nome na mesma hierarquia.";
 if(d.parent_id){
  const p=s.units.find(u=>u.id===d.parent_id);
  if(!p||(!p.is_active&&d.is_active)||descendants(s.units,d.id).has(d.parent_id)||d.unit_type==="MUNICIPIO")return "Escolha uma unidade superior válida, sem ciclo.";
 }else if(d.unit_type!=="MUNICIPIO"&&(d.is_new||previous?.parent_id!==d.parent_id||previous?.unit_type!==d.unit_type))return "Selecione a unidade superior.";
 if(previous){
  const structural=previous.parent_id!==d.parent_id||previous.unit_type!==d.unit_type;
  if(previous.unit_type==="MUNICIPIO"&&(structural||!d.is_active))return "O núcleo municipal de recuperação é protegido.";
  if(!d.is_active&&previous.child_count>0)return "Primeiro revise as unidades subordinadas ativas.";
  if(structural&&previous.assignment_count>0)return "Revise os vínculos vigentes ou programados antes de mudar a hierarquia.";
  if((structural||previous.is_active!==d.is_active)&&(previous.team_count>0||previous.establishment_count>0))return "Revise os vínculos de equipes e estabelecimentos de Saúde primeiro.";
  if(!previous.is_active&&d.is_active&&previous.assignment_count>0)return "Revise os vínculos pendentes para não restaurar acessos automaticamente.";
 }
 return null;
}
export function moduleValidation(d:ModuleDraft,s:StructureSnapshot):string|null{
 const m=s.modules.find(x=>x.id===d.id);
 if(!m)return "Escolha um módulo existente.";
 if(!s.module_write_supported)return "Esta instalação não confirmou o contrato de alteração de disponibilidade.";
 if(m.is_ready===d.is_ready)return "O módulo já está no estado desejado.";
 if(d.is_ready&&!m.technical_ready)return "A implantação técnica não foi confirmada. Alterar o catálogo não implementa o módulo.";
 if(!d.is_ready&&m.protected)return "O caminho administrativo de recuperação precisa permanecer disponível.";
 return null;
}
export function draftValidation(d:StructureDraft,s:StructureSnapshot,reason:string){
 const message=d.kind==="organization"?unitValidation(d.unit,s):moduleValidation(d.module,s);
 if(message)throw new GovError("invalid",message);
 if(reason.trim().length<3||reason.trim().length>400)throw new GovError("invalid","Informe o motivo com 3 a 400 caracteres.");
}
export function structureKey(d:StructureDraft,version:string,reason:string){
 return JSON.stringify([d,version,reason.trim()]);
}
export async function prepareStructure(uid:string,d:StructureDraft,s:StructureSnapshot,reason:string):Promise<StructureReview>{
 const fresh=await loadStructure(uid);
 if(fresh.version!==s.version)throw new GovError("conflict","A estrutura ou os acessos mudaram. Consulte e revise os dados novamente.");
 draftValidation(d,fresh,reason);
 return {draft:structuredClone(d),version:s.version,reason:reason.trim(),key:structureKey(d,s.version,reason)};
}
export function matchesStructure(d:StructureDraft,s:StructureSnapshot):boolean{
 if(d.kind==="availability")return s.modules.some(m=>m.id===d.module.id&&m.is_ready===d.module.is_ready);
 const u=s.units.find(x=>x.id===d.unit.id);
 return !!u&&u.name===d.unit.name.trim()&&u.code===d.unit.code.trim()&&u.parent_id===d.unit.parent_id&&u.unit_type===d.unit.unit_type&&u.is_active===d.unit.is_active&&
 (u.description||"")===(d.unit.description||"").trim()&&(u.sort_order||0)===(d.unit.sort_order||0);
}
export async function persistStructure(uid:string,d:StructureDraft,review:StructureReview,explicitKey:string):Promise<StructureSnapshot>{
 if(!explicitKey||explicitKey!==review.key||structureKey(d,review.version,review.reason)!==review.key)
 throw new GovError("invalid","Confira o resumo atual antes de confirmar.");
 await verifyIdentity(uid,true);
 const r=await supabase.rpc(d.kind==="organization"?"municipal_governance_mia_save_org_unit":"municipal_governance_mia_save_module",{
  p_draft:d.kind==="organization"?{...d.unit,name:d.unit.name.trim(),code:d.unit.code.trim()}:d.module,
  p_expected_version:review.version,p_reason:review.reason
 });
 if(r.error)throw govError(r.error);
 const next=validatedStructure(r.data);
 if(!matchesStructure(d,next))throw new GovError("unknown","A situação ainda não pôde ser conferida.");
 return next;
}
export function structureFilter<T extends {id:string}>(items:T[],label:(item:T)=>string,text:string){
 const q=normalized(text);
 return items.filter(x=>!q||normalized(label(x)).includes(q)||normalized(x.id)===q);
}
