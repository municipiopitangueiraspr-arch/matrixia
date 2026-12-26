import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const {rpc,getUser}=vi.hoisted(()=>({rpc:vi.fn(),getUser:vi.fn()}));
vi.mock("@/lib/supabase",()=>({supabase:{rpc,auth:{getUser}}}));
import {GovError,loadDelegableModules,loadScoped,saveScoped} from "./service";
import {canonicalScopes,sameScopeSet,scopeReviewKey,validateScopes,saveScopeChange,type ScopeContextData} from "./scopeService";
const module={scope_type:"MODULE",scope_key:"census",label:"ACS"};
const unit={scope_type:"ORG_UNIT",scope_key:"ubs-centro",label:"UBS Centro"};
const historical={scope_type:"CUSTOM",scope_key:"legacy",label:"Histórico",supported:false};
const context:ScopeContextData={assignment_id:"a",assignment_signature:{assignment_id:"a",role_id:"ACS",active:true},scopes:[{...unit,supported:true}],options:[unit,module],acs_diagnosis:null};
const admin={data:{status:"ready",user:{auth_user_id:"actor",first_access_pending:false},is_administrator:true},error:null};
const delegated={module_id:"compras",module_ready:true,catalog:[{id:"compras.consultar",label:"Consultar",active:true}],assignments:[{id:"a",user_id:8,name:"Teste",email:"t@example.invalid",unit:"UBS",role:"Servidor",pending_first_access:false,task_ids:[]}]};
let answers:Record<string,unknown>;
beforeEach(()=>{
 vi.stubGlobal("navigator",{onLine:true});
 getUser.mockReset();rpc.mockReset();getUser.mockResolvedValue({data:{user:{id:"actor"}},error:null});
 answers={municipal_governance_get_my_context:admin,municipal_governance_is_admin:{data:true,error:null},municipal_governance_mia_delegable_modules:{data:[{id:"compras",label:"Compras",is_ready:true}],error:null},municipal_governance_mia_scope_context:{data:context,error:null},municipal_governance_scoped_task_context:{data:delegated,error:null}};
 rpc.mockImplementation((fn:string)=>Promise.resolve(answers[fn]));
});
afterEach(()=>vi.unstubAllGlobals());
describe("G03 L04 delegated module contracts",()=>{
 it("uses server dynamic modules and validates the returned module",async()=>{
  expect(await loadDelegableModules("actor")).toEqual([{id:"compras",label:"Compras",is_ready:true}]);
  expect(await loadScoped("actor","compras")).toEqual(delegated);
  await expect(loadScoped("actor","census")).rejects.toThrow(GovError);
 });
 it("fails closed if the new catalog RPC is unavailable",async()=>{
  answers.municipal_governance_mia_delegable_modules={data:null,error:{code:"PGRST202"}};
  await expect(loadDelegableModules("actor")).rejects.toThrow(/atualização/);
  expect(rpc.mock.calls.some(x=>x[0]==="municipal_governance_scoped_task_context")).toBe(false);
 });
 it("blocks new tasks in unavailable module before mutation",async()=>{
  answers.municipal_governance_scoped_task_context={data:{...delegated,module_ready:false},error:null};
  await expect(saveScoped("actor","compras","a",["compras.consultar"],[],"Teste")).rejects.toThrow(GovError);
  expect(rpc.mock.calls.some(x=>x[0]==="municipal_governance_mia_save_scoped_tasks")).toBe(false);
 });
 it("blocks stale tasks and out-of-bound target",async()=>{
  await expect(saveScoped("actor","compras","a",[],["compras.consultar"],"Teste")).rejects.toThrow(/mudaram/);
  await expect(saveScoped("actor","compras","other",[],[],"Teste")).rejects.toThrow(/escopo/);
 });
 it("writes only the selected module after review, verifies server result",async()=>{
  const updated={...delegated,assignments:[{...delegated.assignments[0],task_ids:["compras.consultar"]}]};
  rpc.mockImplementation((fn:string)=>{if(fn==="municipal_governance_mia_save_scoped_tasks"){
   answers.municipal_governance_scoped_task_context={data:updated,error:null};return Promise.resolve({data:{},error:null});
  }return Promise.resolve(answers[fn]);});
  expect(await saveScoped("actor","compras","a",["compras.consultar"],[],"Teste")).toEqual(updated);
  expect(rpc).toHaveBeenCalledWith("municipal_governance_mia_save_scoped_tasks",{p_assignment_id:"a",p_module_id:"compras",p_task_ids:["compras.consultar"],p_justification:"Teste",p_expected_task_ids:[]});
 });
});
describe("G03 L05 scope review",()=>{
 it("compares keys canonically without conflating labels or types",()=>{
  expect(canonicalScopes([unit,module])).toEqual([{scope_type:"MODULE",scope_key:"census"},{scope_type:"ORG_UNIT",scope_key:"ubs-centro"}]);
  expect(sameScopeSet([module,unit],[unit,module])).toBe(true);
  expect(sameScopeSet([module],[{scope_type:"ORG_UNIT",scope_key:"census"}])).toBe(false);
 });
 it("rejects duplicate and outside scope",()=>{
  expect(()=>validateScopes(context,[unit,unit],"Teste")).toThrow(GovError);
  expect(()=>validateScopes(context,[{scope_type:"ORG_UNIT",scope_key:"ubs-norte"}],"Teste")).toThrow(GovError);
 });
 it("preserves unknown historical scope and rejects new unsupported type",()=>{
  expect(()=>validateScopes({...context,scopes:[historical]},[unit],"Teste")).toThrow(GovError);
  expect(()=>validateScopes({...context,scopes:[historical]},[unit,historical],"Teste")).not.toThrow();
  expect(()=>validateScopes(context,[historical],"Teste")).toThrow(GovError);
 });
 it("invalidates confirmation when scope, assignment or reason changes",()=>{
  const key=scopeReviewKey(context,[module],"Teste");
  expect(scopeReviewKey(context,[unit],"Teste")).not.toBe(key);
  expect(scopeReviewKey(context,[module],"Outro")).not.toBe(key);
  expect(scopeReviewKey({...context,assignment_signature:{active:false}},[module],"Teste")).not.toBe(key);
 });
 it("blocks stale reviewed context without writes",async()=>{
  answers.municipal_governance_mia_scope_context={data:{...context,scopes:[]},error:null};
  await expect(saveScopeChange("actor",context,[module],"Teste",scopeReviewKey(context,[module],"Teste"))).rejects.toThrow(/mudou/);
  expect(rpc.mock.calls.some(x=>x[0]==="municipal_governance_mia_save_scopes")).toBe(false);
 });
 it("sends exact expected signature and reconsults persisted desired state",async()=>{
  const updated={...context,scopes:[{...module,supported:true}]};
  rpc.mockImplementation((fn:string)=>{if(fn==="municipal_governance_mia_save_scopes"){answers.municipal_governance_mia_scope_context={data:updated,error:null};return Promise.resolve({data:updated,error:null});}return Promise.resolve(answers[fn]);});
  expect(await saveScopeChange("actor",context,[module],"Teste",scopeReviewKey(context,[module],"Teste"))).toEqual(updated);
  expect(rpc).toHaveBeenCalledWith("municipal_governance_mia_save_scopes",{p_assignment_id:"a",p_scopes:canonicalScopes([module]),p_expected_scopes:canonicalScopes([unit]),p_expected_assignment:context.assignment_signature,p_justification:"Teste"});
 });
});
