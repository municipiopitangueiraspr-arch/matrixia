import {describe,it,expect} from "vitest";
import {quarantineOfflineData,sameSnapshotAuthorization,type OfflineData,type OfflineLease,type LocalInterview,type OfflineOperation} from "./acsSecureOffline";
import {restoreAuthorizedOfflineData} from "./acsOfflineScope";
const lease:OfflineLease={version:1,scopeRevision:"a".repeat(64),userId:"u",context:{municipality_id:"municipality",municipio_id:"city",microarea_id:"area",assignment_id:"assignment",map_version_id:"map",microarea_code:"01",microarea_name:"Área",team_name:"Equipe",establishment_name:"UBS"},tasks:["acs.cadastro.domicilio","acs.cadastro.familia_pessoa","acs.visita.agendar"],issuedAt:0,expiresAt:1};
const mk=():OfflineData=>({lease:structuredClone(lease),lastSeen:0,lastSync:null,map:{context:lease.context,lots:[{id:"lot",registry_code:"A",tipo:"RESIDENCIA",elegibilidade:"RESIDENCIAL_POTENCIAL",geometria:null,vinculo_version:1,edificacoes:[{id:"building",uso:"RESIDENCIAL_POTENCIAL",geometria:null}],etapa1:"PENDENTE",etapa2:"PENDENTE"}],fetchedAt:0},subjects:[{id:"current",kind:"PESSOA",label:"Pessoa ainda na microárea"},{id:"lot",kind:"LOTE",label:"Lote"}],catalogs:{"households:building":[{id:"home",unit_reference:"Casa",version:1,declared_residents:2}],"families:home":[{id:"family",reference:"Família",version:1,declared_members:2,members:[],pending_reviews:0}]},operations:[]});
const draft=(id:string,flow:LocalInterview["flow"],args:Record<string,unknown>):LocalInterview=>({id,task:flow==="DOMICILIO"?"acs.cadastro.domicilio":"acs.cadastro.familia_pessoa",flow,revision:2,label:"Rascunho",start:{name:flow==="DOMICILIO"?"health_acs_start_draft":"health_acs_offline_open_family",args},answers:{}});
const op=(id:string,person:string):OfflineOperation=>({id,task:"acs.visita.agendar",rpc:{name:"health_acs_plan_visit",args:{p_subject:person,p_kind:"PESSOA"}},dependsOn:[],createdAt:0,status:"pending"});
describe("reautorização territorial depois de mudança de vínculos",()=>{
 it("bloqueia revisão diferente embora mapa, lotação e permissões sejam idênticos",()=>{
 expect(sameSnapshotAuthorization(lease,{...lease,scopeRevision:"b".repeat(64)})).toBe(false);
 expect(sameSnapshotAuthorization(lease,{...lease})).toBe(true);
 });
 it("preserva fila/drafts cifrados; reabilita apenas alvo positivo e endereço comprovado, nunca por nome",()=>{
 const d=mk(),fresh=mk();
 d.drafts=[draft("house-ok","DOMICILIO",{p_lot:"lot",p_building:"building",p_map:"map"}),draft("house-moved","DOMICILIO",{p_lot:"other",p_building:"other",p_map:"map"}),draft("family-ok","FAMILIA",{p_household:"home",p_household_version:1,p_family:null,p_map:"map"}),draft("family-stale","FAMILIA",{p_household:"home",p_household_version:9,p_family:null,p_map:"map"}),draft("unconfirmed-person","PESSOA",{p_household:"home",p_household_version:1,p_family:"family",p_family_version:1,p_map:"map"})];
 d.operations=[op("good","current"),op("moved","absent")];
 d.activityDraft={task:"acs.visita.agendar",target:"PESSOA:absent",date:"2027-01-01",reason:"Protegido",mode:"PRESENCIAL",outcome:"REALIZADA",category:"",barrier:"",source:"",serviceId:"",searchId:"",step:2};
 quarantineOfflineData(d);expect(d.operations.every(o=>o.quarantined)).toBe(true);expect(d.subjects).toEqual([]);expect(d.quarantinedActivityDrafts).toHaveLength(1);
 Object.assign(d,{map:fresh.map,subjects:fresh.subjects,catalogs:fresh.catalogs,lease:{...fresh.lease,scopeRevision:"b".repeat(64)}});
 restoreAuthorizedOfflineData(d);
 expect(d.operations.map(o=>o.quarantined)).toEqual([false,true]);expect(d.drafts?.map(x=>x.quarantined)).toEqual([false,true,false,true,true]);expect(d.activityDraft).toBeUndefined();expect(d.quarantinedActivityDrafts).toHaveLength(1);
 d.subjects.push({id:"absent",kind:"PESSOA",label:"Nome igual mas tarefa diferente",allowedTasks:["acs.busca.registrar"]});restoreAuthorizedOfflineData(d);expect(d.operations[1].quarantined).toBe(true);
 d.subjects.push({id:"absent",kind:"PESSOA",label:"Alvo confirmado",allowedTasks:["acs.visita.agendar"]});restoreAuthorizedOfflineData(d);expect(d.operations[1].quarantined).toBe(false);expect(d.activityDraft?.target).toBe("PESSOA:absent");
 });
});
