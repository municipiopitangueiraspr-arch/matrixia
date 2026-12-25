import {beforeEach,describe,it,expect,vi} from "vitest";
import {webcrypto} from "node:crypto";
import type {OfflineData} from "./acsSecureOffline";
const m=vi.hoisted(()=>({state:null as unknown,version:4,scopeChanged:false,locked:false}));
vi.mock("./acsSecureOffline",()=>({
 offlineSnapshot:()=>structuredClone(m.state),sameScope:(a:any,b:any)=>a.context.microarea_id===b.context.microarea_id&&a.userId===b.userId,sameSnapshotAuthorization:(a:any,b:any)=>a.context.microarea_id===b.context.microarea_id&&a.userId===b.userId&&a.scopeRevision===b.scopeRevision,lockOfflineVault:()=>{m.locked=true},invalidateOfflineAccess:async()=>{m.locked=true},updateOfflineVault:async(_uid:string,fn:(d:any)=>void)=>{fn(m.state);return m.state}
}));
vi.mock("./supabase",()=>({supabase:{auth:{getUser:async()=>({data:{user:{id:"u"}},error:null})},rpc:async()=>({data:{...(m.state as OfflineData).lease,context:{...(m.state as OfflineData).lease.context,microarea_id:m.scopeChanged?"other":"area"}},error:null})}}));
vi.mock("./acsFieldContacts",()=>({contactAgenda:async(offset:number)=>offset?[]:[{id:"task",label:"Casa de teste",status:"ABERTA",version:m.version,due_date:"2027-01-02",reason:"Retorno confirmado"}]}));
import {inspectOfflineReview,confirmOfflineReview} from "./acsOfflineReview";
const original=()=>({id:"old",task:"acs.visita.reprogramar",rpc:{name:"health_acs_change_task",args:{p_operation:"old-op",p_id:"task",p_expected:2,p_action:"REPROGRAMADA",p_date:"2027-01-04",p_reason:"Solicitado"}},dependsOn:[],createdAt:1,status:"conflict" as const});
beforeEach(()=>{vi.stubGlobal("navigator",{onLine:true});vi.stubGlobal("crypto",webcrypto);m.version=4;m.scopeChanged=false;m.locked=false;m.state={lease:{version:1,scopeRevision:"a".repeat(64),userId:"u",tasks:["acs.visita.reprogramar"],issuedAt:0,expiresAt:9999999999999,context:{microarea_id:"area",map_version_id:"map",assignment_id:"assignment",municipality_id:"tenant",municipio_id:"city"}},operations:[original()],subjects:[],map:null,catalogs:{},lastSeen:0,lastSync:null}});
describe("revisão assistida offline",()=>{
 it("mostra versão atual, cria nova operação só após confirmar e mantém histórico",async()=>{
 const plan=await inspectOfflineReview("u","old");expect(plan.before).toContain("Versão 2");expect(plan.current).toContain("Versão 4");expect((m.state as OfflineData).operations).toHaveLength(1);
 await confirmOfflineReview("u",plan);const [old,next]=(m.state as OfflineData).operations;expect(old.status).toBe("conflict");expect(old.rpc.args.p_expected).toBe(2);expect(old.supersededBy).toBe(next.id);expect(next.rpc.args.p_expected).toBe(4);expect(next.rpc.args.p_operation).not.toBe("old-op");expect(next.status).toBe("pending");
 });
 it("reconfere a versão e não sobrescreve caso tenha mudado após consulta",async()=>{
 const plan=await inspectOfflineReview("u","old");m.version=5;await expect(confirmOfflineReview("u",plan)).rejects.toThrow("mudou");expect((m.state as OfflineData).operations).toHaveLength(1);
 });
 it("troca de microárea trava sem consulta nominal",async()=>{
 m.scopeChanged=true;await expect(inspectOfflineReview("u","old")).rejects.toThrow("Autorização");expect(m.locked).toBe(true);expect((m.state as OfflineData).operations).toHaveLength(1);
 });
});
