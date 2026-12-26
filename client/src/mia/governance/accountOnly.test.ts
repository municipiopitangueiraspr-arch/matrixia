import {describe,it,expect,vi} from "vitest";
vi.mock("@/lib/supabase",()=>({supabase:{}}));
import {checkDraft,checkJointCreationConsent,reviewKey,GovError,type Draft,type Snapshot} from "./service";
import {isAwaitingAssignments} from "@/components/GovernancePendingAssignment";
const draft:Draft={userId:null,name:"Pessoa Teste",email:"pessoa@example.invalid",mode:"CONVITE",role:"",unit:"",assignmentId:null,modules:[],tasks:[],active:true,from:"2026-12-26",until:"",justification:"Solicitação fictícia",accountOnly:true};
const snapshot:Snapshot={users:[],invites:[],roles:[],units:[],modules:[],tasks:[],complete:true,accountOnlySupported:true};
describe("G03 L08: separação explícita da conta e atribuição",()=>{
 it("só aceita a ausência de atribuição no novo contrato afirmativo",()=>{
   expect(()=>checkDraft(draft,snapshot)).not.toThrow();
   expect(()=>checkDraft(draft,{...snapshot,accountOnlySupported:false})).toThrow(/não está disponível/);
   expect(()=>checkDraft(draft,{...snapshot,accountOnlySupported:undefined})).toThrow(GovError);
   expect(()=>checkDraft({...draft,accountOnly:false},snapshot)).toThrow(GovError);
 });
 it.each([{role:"ACS"},{unit:"ubs-centro"},{modules:["census"]},{tasks:["acs.visita.agendar"]},{userId:2},{assignmentId:"existing"},{email:"invalid"},{name:"A"},{justification:""}])("rejeita mistura e dados inválidos %o",patch=>expect(()=>checkDraft({...draft,...patch},snapshot)).toThrow(GovError));
 it("a autorização de efeito combinado não confirma uma conta isolada nem vice-versa",()=>{
   const only=reviewKey(draft,"[]"),joint=reviewKey({...draft,accountOnly:false},"[]");
   expect(only).not.toBe(joint);
   expect(()=>checkJointCreationConsent(draft,{base:"[]",reviewKey:only,consentKey:joint})).toThrow(GovError);
   expect(()=>checkJointCreationConsent(draft,{base:"[]",reviewKey:only,consentKey:only})).not.toThrow();
   expect(()=>checkJointCreationConsent({...draft,justification:"mudou"},{base:"[]",reviewKey:only,consentKey:only})).toThrow(GovError);
 });
 it("cartão de espera exige identidade própria, onboarding completo e contexto sem atribuição",()=>{
   const ctx={status:"pending-assignment",user:{auth_user_id:"a",first_access_pending:false},assignments:[],module_ids:[],is_administrator:false};
   expect(isAwaitingAssignments(ctx,"a")).toBe(true);
   for(const invalid of [{...ctx,status:"ready"},{...ctx,module_ids:["compras"]},{...ctx,assignments:[{}]},{...ctx,user:{...ctx.user,first_access_pending:true}},{...ctx,is_administrator:true},null])expect(isAwaitingAssignments(invalid,"a")).toBe(false);
   expect(isAwaitingAssignments(ctx,"b")).toBe(false);
 });
});
