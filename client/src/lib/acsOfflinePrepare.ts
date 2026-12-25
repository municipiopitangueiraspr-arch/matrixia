import {fetchOfflineSearchNext} from "./acsOfflineSearch";
import {restoreAuthorizedOfflineData} from "./acsOfflineScope";
import {assertPreparationActive,boundedPreparation} from "./acsOfflineBounded";
import {supabase} from "./supabase";
import {listFieldHouseholds,listFieldFamilies} from "./acsFieldDrafts";
import {fetchFieldTerritory} from "./acsFieldTerritory";
import {directory} from "./acsReports";
import {contactAgenda,contactCatalog} from "./acsFieldContacts";
import {getFollowupCatalog,listFollowups} from "./acsFieldFollowups";
import {searchCatalog,searchList} from "./healthSearch";
import {services,demands} from "./healthDemands";
import {createOfflineVault,rememberOfflineOwner,sameScope,sameSnapshotAuthorization,quarantineOfflineData,invalidateOfflineAccess,lockOfflineVault,offlineSnapshot,updateOfflineVault,type OfflineData,type OfflineSubject} from "./acsSecureOffline";
import {readOfflineLease} from "./acsOfflineQueue";
async function collectPages<T>(fn:(offset:number)=>Promise<T[]>,signal?:AbortSignal){const rows:T[]=[];for(let i=0;i<10000;){assertPreparationActive(signal);const page=await fn(i);assertPreparationActive(signal);if(!page.length)return rows;rows.push(...page);i+=page.length;if(i>=10000)throw Error("Limite de preparação atingido; consulte a gestão.");}return rows;}
async function collectOfflineData(userId:string,signal?:AbortSignal){
 assertPreparationActive(signal);
 const lease=await readOfflineLease(userId);
 const has=(...tasks:string[])=>tasks.some(t=>lease.tasks.includes(t));
 const data:OfflineData={lease,lastSeen:Date.now(),lastSync:null,map:null,subjects:[],catalogs:{},operations:[]};
 // Preparation intentionally uses exactly the same scoped online contracts.
 // No extra directory permission: search-only workers preload only targets
 // from authorized agenda entries, and explicit contextual selections.
 if(has("acs.territorio.consultar","acs.territorio.reconhecer","acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.consultar","acs.esus.complementar")){
 const map=await fetchFieldTerritory(signal);assertPreparationActive(signal);if(map.context.map_version_id!==lease.context.map_version_id)throw new Error("Mapa atualizado; prepare novamente.");data.map=map;
 for(const l of map.lots)data.subjects.push({id:l.id,kind:"LOTE",label:l.registry_code??"Lote sem código"});
 if(has("acs.territorio.reconhecer")&&map.context.map_version_id){
 const {data:rev,error}=await supabase.rpc("health_acs_offline_observation_revisions");if(error||!rev||typeof rev!=="object")throw Error("Revisões do reconhecimento indisponíveis.");data.catalogs.observationRevisions=rev;
 }
 if(has("acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito")){
 const {data:questions,error}=await supabase.rpc("health_acs_offline_questions");if(error||!Array.isArray(questions))throw new Error("Catálogo de jornadas indisponível.");data.catalogs.questions=questions;
 const buildings=map.lots.flatMap(l=>l.edificacoes.filter(b=>b.uso==="RESIDENCIAL_POTENCIAL").map(b=>({lot:l.id,building:b.id})));
 if(map.context.map_version_id&&has("acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito")){
 const mapId=map.context.map_version_id;
 const built=await boundedPreparation(buildings,async b=>({...b,households:await listFieldHouseholds(b.lot,b.building,mapId)}),signal);
 const homes=built.flatMap(b=>b.households);
 if(homes.length>10000||new Set(homes.map(h=>h.id)).size!==homes.length)throw Error("Cadastro mudou durante a preparação; tente novamente.");
 for(const b of built)data.catalogs["households:"+b.building]=b.households;
 for(const h of homes)data.subjects.push({id:h.id,kind:"DOMICILIO",label:h.unit_reference});
 if(has("acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito")){
 const rows=await boundedPreparation(homes,async h=>({id:h.id,families:await listFieldFamilies(h.id)}),signal);
 let people=0;for(const r of rows){data.catalogs["families:"+r.id]=r.families;for(const f of r.families){data.subjects.push({id:f.id,kind:"FAMILIA",label:f.reference});people+=f.members.length;if(people>20000)throw Error("Limite nominal de preparação atingido.");for(const m of f.members)data.subjects.push({id:m.person_id,kind:"PESSOA",label:m.name});}}
 }
 }
 }

 }
 assertPreparationActive(signal);if(has("acs.cadastro.consultar")){
 for(const kind of ["DOMICILIO","FAMILIA","PESSOA"] as const){let total:number|undefined,loaded=0;
 for(let offset=0;offset<10000;offset+=100){assertPreparationActive(signal);const p=await directory(kind,"",offset,100);assertPreparationActive(signal);
 if(p.offset!==offset||p.map_version_id!==lease.context.map_version_id||!Number.isInteger(p.total)||p.total<0||p.total>10000||(total!==undefined&&total!==p.total)||p.items.length!==Math.min(100,Math.max(0,p.total-offset)))throw new Error("Diretório mudou; prepare novamente.");
 total=p.total;loaded+=p.items.length;for(const i of p.items)data.subjects.push({id:i.id,kind,label:i.label,context:i.context});if(loaded===total)break;
 }
 if(loaded!==total)throw new Error("Diretório incompleto.");
 }
 }
 assertPreparationActive(signal);if(has("acs.esus.complementar")){const {data:questions,error}=await supabase.rpc("health_acs_offline_esus_catalog");if(error||!Array.isArray(questions))throw Error("Catálogo de complemento indisponível.");data.catalogs.esusQuestions=questions;}
 assertPreparationActive(signal);if(has("acs.visita.registrar","acs.visita.corrigir"))for(const kind of ["LOTE","DOMICILIO","FAMILIA","PESSOA"] as const)data.catalogs["contact:"+kind]=await contactCatalog(kind);
 assertPreparationActive(signal);if(has("acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar")){const agenda=await collectPages(i=>contactAgenda(i),signal);data.catalogs.agenda=agenda;for(const t of agenda)data.subjects.push({id:t.subject_id,kind:t.subject_type,label:t.label});if(has("acs.visita.registrar")){const targets=[...new Map(agenda.filter(t=>t.subject_type!=="LOTE").map(t=>[t.subject_type+":"+t.subject_id,t])).values()];const people=await boundedPreparation(targets,async t=>{const {data,error}=await supabase.rpc("health_acs_visit_participants",{p_kind:t.subject_type,p_subject:t.subject_id});if(error||!Array.isArray(data))throw Error("Não foi possível preparar presenças da agenda.");return {key:"presence:"+t.subject_type+":"+t.subject_id,data}},signal);for(const p of people)data.catalogs[p.key]=p.data;}}

 assertPreparationActive(signal);if(has("acs.acompanhamento.registrar","acs.acompanhamento.consultar")){data.catalogs.followup=await getFollowupCatalog();data.catalogs.followups=await collectPages(i=>listFollowups(undefined,i),signal);}
 assertPreparationActive(signal);if(has("acs.busca.registrar","acs.busca.consultar")){data.catalogs.search=await searchCatalog();const tasks=await collectPages(i=>searchList(undefined,i),signal);data.catalogs.searchTasks=tasks;if(has("acs.busca.registrar")){data.catalogs.searchNext=await fetchOfflineSearchNext();data.catalogs.searchNextConsumed=false;}}
 assertPreparationActive(signal);if(has("acs.demanda.criar","acs.busca.registrar"))data.catalogs.services=await services();
 assertPreparationActive(signal);if(has("acs.demanda.consultar"))data.catalogs.demands=await collectPages(i=>demands(false,i),signal);
 data.subjects=[...new Map(data.subjects.map(s=>[s.kind+":"+s.id,s])).values()] as OfflineSubject[];
 assertPreparationActive(signal);const latest=await readOfflineLease(userId);assertPreparationActive(signal);if(!sameSnapshotAuthorization(lease,latest)||JSON.stringify([...lease.tasks].sort())!==JSON.stringify([...latest.tasks].sort()))throw new Error("Autorização alterada durante a preparação; tente novamente.");
 data.lease=latest;data.lastSeen=Date.now();return data;
}

export async function prepareOfflineVault(userId:string,secret:string,signal?:AbortSignal){
 const data=await collectOfflineData(userId,signal);assertPreparationActive(signal);await createOfflineVault(userId,secret,data,signal);rememberOfflineOwner(userId);
 // Persistence is browser-dependent. Never guarantee device retention.
 try{await navigator.storage?.persist?.()}catch{/* browser may decline */}
}
export async function refreshOfflinePreparation(userId:string,signal?:AbortSignal){
 const old=offlineSnapshot(userId);if(!old)throw Error("Desbloqueie o cofre.");
 const fresh=await readOfflineLease(userId);
 if(!sameScope(old.lease,fresh)){await invalidateOfflineAccess(userId);throw Error("Lotação alterada.");}
 if(!sameSnapshotAuthorization(old.lease,fresh)){await invalidateOfflineAccess(userId);throw Error("Vínculos ou autorização alterados; renove para preservar as pendências.");}
 let data:OfflineData;try{data=await collectOfflineData(userId,signal);}catch(e){if(e instanceof Error&&/Autorização alterada durante a preparação/.test(e.message)){await invalidateOfflineAccess(userId);}throw e;}assertPreparationActive(signal);
 if(!sameSnapshotAuthorization(old.lease,data.lease)){await invalidateOfflineAccess(userId);throw Error("Vínculos alterados durante a preparação.");}
 if(!sameScope(old.lease,data.lease))throw Error("Lotação alterada. As pendências permanecem guardadas.");
 return updateOfflineVault(userId,v=>{
 if(!sameSnapshotAuthorization(v.lease,data.lease))throw Error("Vínculos alterados durante a preparação.");
 v.lease=data.lease;v.map=data.map;v.subjects=data.subjects;v.catalogs=data.catalogs;restoreAuthorizedOfflineData(v);
 for(const o of v.operations)if(o.status==="pending"){
 if(!data.lease.tasks.includes(o.task)){o.status="blocked";o.reason="Jornada revogada.";}
 else if(o.rpc.args.p_map&&o.rpc.args.p_map!==data.lease.context.map_version_id){o.status="conflict";o.reason="Mapa atualizado.";}
 }
 },signal);
}
