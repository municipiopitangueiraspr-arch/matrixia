import {beforeEach,describe,expect,it,vi} from "vitest";
import {ADMIN_CAPABILITIES as C,adminIntents,loadAdminCapabilities,verifyAdminDestination} from "./admin";
const {rpc,getUser,select,eq,limit}=vi.hoisted(()=>({rpc:vi.fn(),getUser:vi.fn(),select:vi.fn(),eq:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc,auth:{getUser}}}));
const uid="synthetic-user";
const ready=(overrides:Record<string,unknown>={})=>({status:"ready",user:{auth_user_id:uid,id:7,first_access_pending:false},assignments:[{role_id:"SYSTEM_ADMIN",org_unit_id:"ti",module_ids:[]}],module_ids:["census"],is_administrator:true,...overrides});
const input=(context=ready(),online=true,userId=uid)=>({context,online,userId});
let answers:Record<string,unknown>;
beforeEach(()=>{
 rpc.mockReset();getUser.mockReset();select.mockReset();eq.mockReset();limit.mockReset();
 getUser.mockResolvedValue({data:{user:{id:uid}},error:null});
 select.mockReturnValue({eq});eq.mockReturnValue({limit});limit.mockResolvedValue({data:[{uuid:uid}],error:null});
 answers={municipal_governance_is_admin:true,municipal_lot_registry_can_manage:true,territorio_admin_consultar:{importacoes:[],versoes:[]},
 municipal_health_territory_can_manage:true,health_current_municipality_id:"synthetic-hm",health_acs_admin_lots:{items:[],total:0},health_governance_can_manage_clinical:false,municipal_governance_get_my_context:ready()};
 rpc.mockImplementation((name:string)=>name==="municipal_governance_list_users_v2"?{select}:Promise.resolve({data:answers[name],error:null}));
});
describe("catálogo administrativo e autorização MIA",()=>{
 it("só concede administração comprovada, com leitura própria mínima e sem ampliar a autoridade clínica",async()=>{
  expect(new Set(await loadAdminCapabilities(input()))).toEqual(new Set([C.governance,C.legacy,C.territory,C.health,C.healthGrants]));
  expect(select).toHaveBeenCalledWith("uuid");expect(eq).toHaveBeenCalledWith("uuid",uid);expect(limit).toHaveBeenCalledWith(1);
  expect(rpc).toHaveBeenCalledWith("health_acs_admin_lots",{p_offset:0,p_limit:1,p_area:null,p_search:null});
  expect(rpc.mock.calls.map(x=>x[0])).not.toContain("municipal_governance_scoped_task_context");
  expect(rpc.mock.calls.map(x=>x[0])).not.toContain("municipal_governance_delegate_context");
 });
 it("nega primeiro acesso, usuário divergente, contextos incompletos e offline sem consultar",async()=>{
  for(const ctx of [ready({status:"pending-assignment"}),ready({user:{auth_user_id:uid,first_access_pending:true}}),ready({user:{auth_user_id:"other",first_access_pending:false}}),ready({assignments:[]}),ready({module_ids:null})])expect(await loadAdminCapabilities(input(ctx))).toEqual([]);
  expect(await loadAdminCapabilities(input(ready(),false))).toEqual([]);expect(rpc).not.toHaveBeenCalled();expect(getUser).not.toHaveBeenCalled();
  getUser.mockResolvedValue({data:{user:{id:"other"}},error:null});expect(await loadAdminCapabilities(input())).toEqual([]);expect(rpc).not.toHaveBeenCalled();
 });
 it("não confunde role, módulo e permissões amplas com acesso real",async()=>{
  answers.municipal_governance_is_admin=false;answers.municipal_lot_registry_can_manage=false;
  answers.municipal_health_territory_can_manage=false;answers.health_governance_can_manage_clinical=true;
  expect(await loadAdminCapabilities(input())).toEqual([]);
  expect(select).not.toHaveBeenCalled();expect(rpc.mock.calls.map(x=>x[0])).not.toContain("health_governance_can_manage_clinical");
 });
 it("nega Governança/legado sem prova municipal do próprio usuário; nega cartografia sem consulta PostGIS",async()=>{
  limit.mockResolvedValue({data:[],error:null});answers.territorio_admin_consultar=null;answers.health_current_municipality_id=null;
  expect(await loadAdminCapabilities(input())).toEqual([]);
 });
 it("secretário de Saúde recebe somente estrutura e grants se mesma atribuição tem o módulo; clínica exige gate",async()=>{
  answers.municipal_lot_registry_can_manage=false;answers.health_governance_can_manage_clinical=true;
  const manager=ready({is_administrator:false,assignments:[{role_id:"UNIT_MANAGER",org_unit_id:"ssvs",module_ids:["census"]}]});
  expect(new Set(await loadAdminCapabilities(input(manager)))).toEqual(new Set([C.health,C.healthGrants,C.clinical]));
  const split=ready({is_administrator:false,assignments:[{role_id:"UNIT_MANAGER",org_unit_id:"ssvs",module_ids:[]},{role_id:"ACS",org_unit_id:"ubs",module_ids:["census"]}]});
  answers.health_governance_can_manage_clinical=false;
  expect(await loadAdminCapabilities(input(split))).toEqual([C.health]);
 });
 it("delegação dinâmica usa prova do servidor e não concede retaguarda",async()=>{
  answers.municipal_lot_registry_can_manage=false;answers.municipal_health_territory_can_manage=false;
  answers.municipal_governance_mia_delegable_modules=[{id:"compras",label:"Compras",is_ready:true}];
  const manager=ready({is_administrator:false,assignments:[{role_id:"UNIT_MANAGER",org_unit_id:"outra",module_ids:["compras"]}],module_ids:["compras"]});
  expect(await loadAdminCapabilities(input(manager))).toEqual([C.delegatedGrants]);
  expect(rpc).toHaveBeenCalledWith("municipal_governance_mia_delegable_modules",undefined);
  expect(rpc.mock.calls.some(x=>x[0]==="municipal_governance_scoped_task_context")).toBe(false);
  answers.municipal_governance_mia_delegable_modules=[];
  expect(await loadAdminCapabilities(input(manager))).toEqual([]);
  vi.stubGlobal("navigator",{onLine:true});
  try{expect(await verifyAdminDestination(uid,{kind:"governance",screen:"delegated",journey:"delegate-tasks"})).toBe(false);}finally{vi.unstubAllGlobals();}
 });
 it("falha isolada de RPC não libera domínio ou privilégio colateral",async()=>{
  rpc.mockImplementation((name:string)=>name==="municipal_governance_is_admin"?Promise.reject(Error("network")):Promise.resolve({data:answers[name],error:null}));
  expect(new Set(await loadAdminCapabilities(input()))).toEqual(new Set([C.territory,C.health]));
 });
 it("todos os acessos são destinos reais administrativos e somente navegação online",()=>{
  expect(new Set(adminIntents.map(i=>i.id)).size).toBe(adminIntents.length);
  expect(adminIntents.every(i=>i.availability==="administrative"&&i.confirmation==="navigation"&&!i.offline&&i.version===1&&i.requiredCapabilities.length===1)).toBe(true);
  expect(adminIntents.find(i=>i.id==="gov.invite")?.destination).toEqual({kind:"governance",screen:"mesa",journey:"invite-user"});
  expect(adminIntents.some(i=>i.id==="territory.postgis"&&i.destination.screen==="postgis-review")).toBe(true);
 });
 it("revalida entrada direta com contexto fresco e rejeita destinos/autorizações revogadas",async()=>{
  vi.stubGlobal("navigator",{onLine:true});
  try{
   expect(await verifyAdminDestination(uid,{kind:"governance",screen:"mesa",journey:"invite-user"})).toBe(true);
   expect(await verifyAdminDestination(uid,{kind:"health-territory",screen:"reports"})).toBe(false);
   answers.municipal_governance_is_admin=false;
   expect(await verifyAdminDestination(uid,{kind:"governance",screen:"mesa",journey:"invite-user"})).toBe(false);
   rpc.mockClear();
   expect(await verifyAdminDestination(uid,{kind:"governance",screen:"usuarios",journey:"invented"})).toBe(false);
   expect(rpc).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });
});
