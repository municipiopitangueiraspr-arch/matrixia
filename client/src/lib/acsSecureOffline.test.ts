import {beforeAll,describe,expect,it,vi} from "vitest";
import {webcrypto} from "node:crypto";
import {deriveOfflineKey,encryptOfflineData,decryptOfflineData,leaseValid,sameScope,type OfflineData,type OfflineLease} from "./acsSecureOffline";
vi.mock("./supabase",()=>({supabase:{}}));
import {offlineRef,resolveOfflineArgs,permittedOfflineRpc,classifyOfflineError} from "./acsOfflineQueue";
beforeAll(()=>{vi.stubGlobal("crypto",webcrypto)});
const now=Date.now(),uid="ab000000-0000-4000-8000-000000000001",scope={assignment_id:"a",microarea_id:"m",municipio_id:"c",municipality_id:"t",microarea_name:"Teste",microarea_code:"T",team_name:"Equipe",establishment_name:"Unidade",map_version_id:"v"};
const lease:OfflineLease={version:1,scopeRevision:"a".repeat(64),userId:uid,context:scope,tasks:["acs.visita.registrar"],issuedAt:now-1,expiresAt:now+10000};
const data:OfflineData={lease,lastSeen:now,lastSync:null,map:null,subjects:[{id:"p",kind:"PESSOA",label:"Nome sintético"}],catalogs:{},operations:[]};
describe("cofre ACS",()=>{
 it("cifra dados e vincula à revisão, identidade e segredo",async()=>{
 const salt=webcrypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer;
 const key=await deriveOfflineKey("uma frase bem longa exclusiva",salt);
 const encrypted=await encryptOfflineData(uid,1,salt,key,data);
 expect(key.extractable).toBe(false);expect(new TextDecoder().decode(encrypted.ciphertext)).not.toContain("Nome sintético");
 expect(await decryptOfflineData(encrypted,key)).toEqual(data);
 await expect(decryptOfflineData({...encrypted,revision:2},key)).rejects.toThrow();
 await expect(decryptOfflineData({...encrypted,id:"outro"},key)).rejects.toThrow();
 const wrong=await deriveOfflineKey("outra frase bem longa exclusiva",salt);await expect(decryptOfflineData(encrypted,wrong)).rejects.toThrow();
 const next=await encryptOfflineData(uid,1,salt,key,data);expect(Array.from(new Uint8Array(next.iv))).not.toEqual(Array.from(new Uint8Array(encrypted.iv)));
 });
 it("vence, impede troca de identidade e retrocesso de relógio",()=>{
 expect(leaseValid(lease,uid,now,now)).toBe(true);expect(leaseValid(lease,"wrong",now,now)).toBe(false);
 expect(leaseValid(lease,uid,now+1,now)).toBe(false);expect(leaseValid(lease,uid,now,lease.expiresAt)).toBe(false);
 expect(sameScope(lease,{...lease,context:{...scope,microarea_id:"other"}})).toBe(false);
 });
 it("só permite RPC explicitamente autorizada e com idempotência",()=>{
 expect(permittedOfflineRpc("acs.visita.registrar",{name:"health_acs_record_contact",args:{p_operation:uid}})).toBe(true);
 expect(permittedOfflineRpc("acs.visita.registrar",{name:"health_acs_plan_visit",args:{p_operation:uid}})).toBe(false);
 expect(permittedOfflineRpc("acs.visita.registrar",{name:"anything",args:{p_operation:uid}})).toBe(false);
 expect(permittedOfflineRpc("acs.cadastro.movimentar",{name:"health_acs_record_family_move",args:{p_operation:uid,p_kind:"GESTAO",p_target:null}})).toBe(true);
 expect(permittedOfflineRpc("acs.cadastro.movimentar",{name:"health_acs_record_family_move",args:{p_operation:uid,p_kind:"LOCAL",p_target:uid}})).toBe(false);
 expect(permittedOfflineRpc("acs.cadastro.obito",{name:"health_acs_record_movement",args:{p_operation:uid,p_kind:"TRANSFERENCIA"}})).toBe(false);
 });
 it("respeita dependência e classificação",()=>{
 const op={id:"parent",status:"applied" as const,task:"x",rpc:{name:"x",args:{}},dependsOn:[],createdAt:now,result:{id:"resolved",version:3}};
 expect(resolveOfflineArgs({p_id:offlineRef("parent","id"),p_expected:offlineRef("parent","version")},[op],["parent"])).toEqual({p_id:"resolved",p_expected:3});
 expect(()=>resolveOfflineArgs({p_id:offlineRef("parent","id")},[op],[])).toThrow();
 expect(()=>resolveOfflineArgs({p_id:offlineRef("parent","id")},[{...op,status:"pending"}],["parent"])).toThrow();
 expect(classifyOfflineError({code:"40001"})).toBe("conflict");expect(classifyOfflineError({code:"42501"})).toBe("blocked");expect(classifyOfflineError({})).toBe("pending");
 });
});

import {appendInterviewOperations} from "./acsOfflineInterview";
it("encadeia domicílio, família e pessoa locais sem inventar identidade oficial",()=>{
 const v:OfflineData=structuredClone(data);v.lease.tasks=["acs.cadastro.domicilio","acs.cadastro.familia_pessoa"];
 const question=(flow:string,key:string)=>({flow,revision:2,key,prompt:key,kind:"TEXT",required:true,options:null});
 v.catalogs.questions=[question("DOMICILIO","unidade"),question("FAMILIA","referencia"),question("PESSOA","nome")];
 v.drafts=[{id:"home",task:"acs.cadastro.domicilio",flow:"DOMICILIO",revision:2,label:"Casa local",answers:{unidade:"Casa local"},start:{name:"health_acs_start_draft",args:{p_lot:"lot",p_building:"b",p_map:"v"}}}];
 appendInterviewOperations(v,"home");
 const h=v.localEntities![0];expect(h.kind).toBe("DOMICILIO");
 const homeCommit=v.operations.find(x=>x.id===h.commit)!;expect(homeCommit.rpc.name).toBe("health_acs_offline_commit_household");
 v.drafts=[{id:"family",task:"acs.cadastro.familia_pessoa",flow:"FAMILIA",revision:2,label:"Família local",answers:{referencia:"Família local"},start:{name:"health_acs_offline_open_family",args:{p_household:offlineRef(h.commit,"id"),p_household_version:offlineRef(h.commit,"version"),p_family:null,p_family_version:null,p_map:"v",p_flow:"FAMILIA"}}}];
 appendInterviewOperations(v,"family");
 const f=v.localEntities![1],familyStart=v.operations[3];expect(f.kind).toBe("FAMILIA");expect(f.household).toBe(h.commit);
 expect(familyStart.dependsOn).toEqual([h.commit]);
 expect(()=>resolveOfflineArgs(familyStart.rpc.args,v.operations,familyStart.dependsOn)).toThrow();
 homeCommit.status="applied";homeCommit.result={id:"server-home",version:1,status:"EFETIVADO"};
 expect(resolveOfflineArgs(familyStart.rpc.args,v.operations,familyStart.dependsOn).p_household).toBe("server-home");
 v.drafts=[{id:"person",task:"acs.cadastro.familia_pessoa",flow:"PESSOA",revision:2,label:"Pessoa local",answers:{nome:"Pessoa local"},start:{name:"health_acs_offline_open_family",args:{p_household:offlineRef(h.commit,"id"),p_household_version:offlineRef(h.commit,"version"),p_family:offlineRef(f.commit,"id"),p_family_version:offlineRef(f.commit,"version"),p_map:"v",p_flow:"PESSOA"}}}];
 appendInterviewOperations(v,"person");
 expect(v.localEntities![2].kind).toBe("PESSOA");expect(v.operations[6].dependsOn).toEqual([h.commit,f.commit]);
 expect(new Set(v.operations.map(o=>o.id)).size).toBe(9);
 expect(v.drafts).toEqual([]);
});

import {appendEsusOperation} from "./acsOfflineEsus";
import {knownConnectionFailure} from "./acsOfflineQueue";
it("complemento local depende do person_id confirmado, não do vínculo familiar",()=>{
 const v:OfflineData=structuredClone(data);v.lease.tasks=["acs.esus.complementar"];v.catalogs.esusQuestions=[{subject_type:"PESSOA",block:"IDENTIFICACAO",revision:1,step:1,key:"telefone",prompt:"Telefone?",kind:"TEXT",options:null,parent_key:null,parent_value:null}];
 v.localEntities=[{commit:"person-op",kind:"PESSOA",label:"Pessoa local"}];
 v.operations=[{id:"person-op",task:"acs.cadastro.familia_pessoa",rpc:{name:"health_acs_offline_commit_family_person",args:{}},dependsOn:[],createdAt:now,status:"pending"}];
 v.esusDrafts=[{id:"draft",kind:"PESSOA",target:"person-op",commit:"person-op",label:"Pessoa local",block:"IDENTIFICACAO",revision:1,expected:null,answers:{telefone:"12345678"},reason:"Informação relatada",step:1}];
 appendEsusOperation(v,"draft");const op=v.operations[1];expect(op.dependsOn).toEqual(["person-op"]);expect(()=>resolveOfflineArgs(op.rpc.args,v.operations,op.dependsOn)).toThrow();
 v.operations[0].status="applied";v.operations[0].result={id:"member",person_id:"canonical-person",status:"EFETIVADO"};
 expect(resolveOfflineArgs(op.rpc.args,v.operations,op.dependsOn).p_subject).toBe("canonical-person");
 v.operations[0].result={id:"review",status:"REVISAO_PENDENTE"};expect(()=>resolveOfflineArgs(op.rpc.args,v.operations,op.dependsOn)).toThrow();
});
it("indisponibilidade de rede comprovada é distinta de revogação/credencial recusada",()=>{
 expect(knownConnectionFailure({name:"AuthRetryableFetchError",status:0})).toBe(true);
 expect(knownConnectionFailure({code:"PGRST000"})).toBe(true);
 expect(knownConnectionFailure({name:"TypeError",message:"Failed to fetch"})).toBe(true);
 expect(knownConnectionFailure({status:401,name:"AuthRetryableFetchError"})).toBe(false);
 expect(knownConnectionFailure({code:"42501"})).toBe(false);expect(knownConnectionFailure({message:"qualquer erro"})).toBe(false);
});
