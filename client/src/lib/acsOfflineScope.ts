import {preparedSearchNext} from "./acsOfflineSearch";
import type {OfflineData,OfflineOperation,OfflineRpc,LocalInterview,OfflineSubject,OfflineLocalEntity} from "./acsSecureOffline";
import type {FieldHousehold,FieldFamily} from "./acsFieldDrafts";
import type {ContactTask} from "./acsFieldContacts";
import type {SearchTask} from "./healthSearch";
const findOperation=(data:OfflineData,id:unknown)=>typeof id==="string"?data.operations.find(o=>o.id===id):undefined;
function resolved(data:OfflineData,value:unknown):unknown {
 if(value&&typeof value==="object"&&"offlineResult" in value&&"field" in value){
 const ref=value as {offlineResult:string;field:"id"|"version"|"person_id"};
 const parent=findOperation(data,ref.offlineResult),result=parent?.result as Record<string,unknown>|undefined;
 if(parent?.status!=="applied"||!result||["REVISAO_PENDENTE","PENDENTE"].includes(String(result.status)))return undefined;
 if(!["id","version","person_id"].includes(ref.field))return undefined;return result[ref.field];
 }return value;
}
function subject(data:OfflineData,kind:unknown,id:unknown,task:string):OfflineSubject|undefined{
 if(!data.lease.tasks.includes(task)||typeof id!=="string")return;
 return data.subjects.find(s=>s.id===id&&s.kind===kind&&(!s.allowedTasks||s.allowedTasks.includes(task)));
}
function lotAndBuilding(data:OfflineData,lot:unknown,building:unknown,map:unknown){
 return !!data.map&&map===data.lease.context.map_version_id&&data.map.lots.some(l=>l.id===lot&&l.edificacoes.some(b=>b.id===building&&b.uso==="RESIDENCIAL_POTENCIAL"));
}
function currentHousehold(data:OfflineData,id:unknown):FieldHousehold|undefined{
 if(!data.map||typeof id!=="string")return;
 for(const l of data.map.lots)for(const b of l.edificacoes){
 if(b.uso!=="RESIDENCIAL_POTENCIAL")continue;
 const found=((data.catalogs["households:"+b.id]??[]) as FieldHousehold[]).find(x=>x.id===id);if(found)return found;
 }
}
function currentFamily(data:OfflineData,household:unknown,family:unknown):FieldFamily|undefined{
 if(typeof household!=="string"||typeof family!=="string"||!currentHousehold(data,household))return;
 return ((data.catalogs["families:"+household]??[]) as FieldFamily[]).find(f=>f.id===family);
}
function interviewTarget(data:OfflineData,rpc:OfflineRpc,task:string,strictVersion:boolean){
 if(!data.lease.tasks.includes(task))return false;
 const a=rpc.args;if(a.p_map!==data.lease.context.map_version_id)return false;
 if(rpc.name==="health_acs_start_draft")return lotAndBuilding(data,a.p_lot,a.p_building,a.p_map);
 if(!["health_acs_offline_start_update","health_acs_offline_open_family","health_acs_start_household_update","health_acs_open_family_person"].includes(rpc.name))return false;
 const h=currentHousehold(data,resolved(data,a.p_household));if(!h)return false;
 const expected=resolved(data,a.p_snapshot_version??a.p_household_version);
 if(strictVersion&&h.version!==expected)return false;
 if(a.p_family!==null&&a.p_family!==undefined){const f=currentFamily(data,h.id,resolved(data,a.p_family));if(!f||strictVersion&&f.version!==resolved(data,a.p_family_version))return false}
 return true;
}
function committedEntity(data:OfflineData,entity:OfflineLocalEntity){
 const op=findOperation(data,entity.commit),r=op?.result as Record<string,unknown>|undefined;
 if(op?.status!=="applied"||r?.status!=="EFETIVADO")return;
 const id=entity.kind==="PESSOA"?r.person_id:r.id;
 return subject(data,entity.kind,id,op.task);
}
function startOf(data:OfflineData,o:OfflineOperation){
 if(["health_acs_start_draft","health_acs_offline_start_update","health_acs_offline_open_family","health_acs_start_household_update","health_acs_open_family_person"].includes(o.rpc.name))return o;
 const ref=o.rpc.args.p_id as {offlineResult?:string}|undefined;return findOperation(data,ref?.offlineResult);
}
function operationTarget(data:OfflineData,o:OfflineOperation){
 const a=o.rpc.args,t=o.task,kind=a.p_kind??a.p_subject_type;
 if(!data.lease.tasks.includes(t)||a.p_map&&a.p_map!==data.lease.context.map_version_id)return false;
 if(o.dependsOn.some(id=>{const p=findOperation(data,id),r=p?.result as {status?:string}|undefined;return p?.status!=="applied"||["REVISAO_PENDENTE","PENDENTE"].includes(r?.status??"")}))return false;
 const start=startOf(data,o);
 if(start&&start.rpc.name.startsWith("health_acs_")&&["health_acs_start_draft","health_acs_offline_start_update","health_acs_offline_open_family","health_acs_start_household_update","health_acs_open_family_person"].includes(start.rpc.name)){
 const committed=data.operations.find(p=>["health_acs_offline_commit_household","health_acs_offline_commit_family_person","health_acs_commit_household","health_acs_commit_family_person"].includes(p.rpc.name)&&(p.rpc.args.p_id as {offlineResult?:string}|undefined)?.offlineResult===start.id);
 const entity=data.localEntities?.find(e=>e.commit===committed?.id);
 // A prospective person has no canonical identity to prove after a move.
 if(start.rpc.args.p_flow==="PESSOA"&&(!entity||!committedEntity(data,entity)))return false;
 if(entity&&committed?.status==="applied"&&!committedEntity(data,entity))return false;
 return interviewTarget(data,start.rpc,t,false);
 }
 if(typeof a.p_subject==="string"||typeof a.p_subject==="object"&&a.p_subject!==null)return !!subject(data,kind,resolved(data,a.p_subject),t);
 if(typeof a.p_person==="string"){if(subject(data,"PESSOA",a.p_person,t))return true;if(o.rpc.name==="health_acs_followup_event")return ((data.catalogs.followups??[]) as {id:string;person_id:string}[]).some(f=>f.id===a.p_followup&&f.person_id===a.p_person);return false;}
 if(o.rpc.name==="health_acs_change_task"){const row=((data.catalogs.agenda??[]) as ContactTask[]).find(x=>x.id===a.p_id);return !!row&&!!subject(data,row.subject_type,row.subject_id,t)}
 if(o.rpc.name==="health_acs_search_attempt"||o.rpc.name==="health_acs_demand_from_need"){const row=((data.catalogs.searchTasks??[]) as SearchTask[]).find(x=>x.task_id===a.p_task||x.need_id===a.p_need);return !!row&&data.lease.tasks.includes(t)}
 if(o.rpc.name==="health_acs_save_observation")return !!data.map?.lots.some(l=>l.id===a.p_lot);
 if(o.rpc.name==="health_acs_confirm_inventory")return lotAndBuilding(data,a.p_lot,a.p_building,a.p_map);
 if(o.rpc.name==="health_acs_record_family_move")return !!subject(data,"FAMILIA",a.p_family,t);
 if(o.rpc.name==="health_acs_record_movement")return Object.entries(data.catalogs).filter(([k])=>k.startsWith("families:")).some(([,v])=>(v as FieldFamily[]).some(f=>f.members.some(m=>m.id===a.p_member&&!!subject(data,"PESSOA",m.person_id,t))));
 return false;
}
// Run only after a fully validated fresh snapshot (scope fingerprint unchanged
// across collection) or an explicit, rechecked authorized target selection.
// No matching by names. Unconfirmed identities and incomplete dependencies stay
// protected; no status/receipt/destination is invented.
export function restoreAuthorizedOfflineData(data:OfflineData){
 for(const entity of data.localEntities??[]){if(!entity.quarantined)continue;const s=committedEntity(data,entity);if(s){entity.quarantined=false;entity.label=s.label;}}
 for(const d of data.drafts??[]){if(d.quarantined&&d.flow!=="PESSOA"&&interviewTarget(data,d.start,d.task,true))d.quarantined=false;}
 for(const d of data.esusDrafts??[]){
 if(!d.quarantined||!data.lease.tasks.includes("acs.esus.complementar"))continue;
 const entity=d.commit?data.localEntities?.find(e=>e.commit===d.commit&&!e.quarantined):undefined;
 const r=entity?(findOperation(data,entity.commit)?.result as Record<string,unknown>|undefined):undefined;
 const id=entity?(d.kind==="PESSOA"?r?.person_id:r?.id):d.commit?undefined:d.target;
 const s=subject(data,d.kind,id,"acs.esus.complementar");if(!s)continue;
 const cache=data.catalogs["esus:"+d.kind+":"+id] as {blocks:{block:string;version:number}[]}|undefined;
 if(!cache||((cache.blocks.find(b=>b.block===d.block)?.version??null)!==d.expected))continue;
 d.quarantined=false;d.label=s.label;
 }
 for(const op of data.operations){if(op.quarantined&&operationTarget(data,op))op.quarantined=false;}
 if(!data.activityDraft&&data.quarantinedActivityDrafts?.length){
 const i=data.quarantinedActivityDrafts.findIndex(d=>{
 if(!data.lease.tasks.includes(d.task))return false;
 if(d.task==="acs.busca.registrar"){const row=preparedSearchNext(data);return !!row&&row.task_id===d.searchId&&row.version===d.searchVersion&&data.lease.tasks.includes(d.task)}
 const [kind,id]=d.target.split(":");return !!subject(data,kind,id,d.task);
 });
 if(i>=0)data.activityDraft=data.quarantinedActivityDrafts.splice(i,1)[0];
 }
}
