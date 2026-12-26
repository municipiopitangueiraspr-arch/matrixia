import {describe,it,expect,vi} from "vitest";
vi.mock("@/lib/supabase",()=>({supabase:{}}));
import {resolveGovernanceRequest,governanceCommand} from "./intent";
import {checkJointCreationConsent,reviewKey,type Draft} from "./service";
import fs from "node:fs";
const rows=JSON.parse(fs.readFileSync("scripts/g02/supervision.json","utf8"));
describe("G02 supervisão e controles",()=>{
 for(const r of rows)it(r.id+" "+r.text,()=>{const v=resolveGovernanceRequest(r.text);expect(v.kind).toBe(r.result||"route");if(v.kind==="route"){for(const k of ["action","name","roleHint","unitHint"] as const)if(k in r)expect(v.intent[k]).toBe(r[k]);}if(v.kind==="clarify")expect(v.name).toBe(r.name)});
 it("distingue cadastro dentro e fora de Governança",()=>{expect(resolveGovernanceRequest("A Ana já tem cadastro?",{inGovernance:true})).toMatchObject({kind:"route",intent:{action:"search",name:"Ana"}});expect(resolveGovernanceRequest("A Ana já tem cadastro?")).toEqual({kind:"clarify",name:"Ana"});});
 it.each(["autorizo só o convite","Apenas envie o convite, sem atribuir acesso","Pode convidar, mas não libere os módulos","Somente a criação da conta","Eu autorizo o convite sem vincular permissões"])("consentimento parcial: %s",t=>expect(governanceCommand(t).kind).toBe("partialInvite"));
 it("confirmação verbal conjunta continua sem efeito",()=>expect(governanceCommand("Autorizo o convite e a atribuição").kind).toBe("review"));
 it("novo consentimento é vinculado a revisão exata",()=>{
  const d:Draft={userId:null,name:"Bia Teste",email:"bia@example.invalid",mode:"CONVITE",assignmentId:null,role:"ACS",unit:"ubs-centro",modules:["census"],tasks:[],active:true,from:"2026-12-26",until:"",justification:"Teste"};
  const key=reviewKey(d,"[]");expect(()=>checkJointCreationConsent(d,{reviewKey:key,consentKey:"",base:"[]"})).toThrow();
  expect(()=>checkJointCreationConsent(d,{reviewKey:key,consentKey:key,base:"[]"})).not.toThrow();
  expect(()=>checkJointCreationConsent({...d,role:"OUTRO"},{reviewKey:key,consentKey:key,base:"[]"})).toThrow();
 });
});

describe("G02R: negação modal antes da operação",()=>{
 it.each(["Não vamos cadastrar o usuário agora.","Não devemos convidar a servidora.","Não iremos criar a conta hoje.","Não é para atribuir acesso ao ACS.","Não podemos adicionar o usuário.","Não se deve liberar permissões agora."])("bloqueia negação de modalidade: %s",t=>expect(resolveGovernanceRequest(t).kind).toBe("hold"));
 it.each(["Vamos cadastrar o usuário agora.","Devemos convidar a servidora.","Iremos criar a conta hoje."])("controle afirmativo: %s",t=>expect(resolveGovernanceRequest(t).kind).toBe("route"));
});

describe("G02R2: condição antes do domínio",()=>{
 it.each(["Espere minha autorização antes de convidar a pessoa.","Aguarde meu aval para incluir alguém.","Só depois que eu autorizar, crie o cadastro.","Convide a pessoa após minha aprovação."])("retém condição mesmo sem cargo: %s",t=>expect(resolveGovernanceRequest(t).kind).toBe("hold"));
 it("consulta neutra não vira servidor",()=>expect(resolveGovernanceRequest("Consultar cadastro do paciente").kind).toBe("none"));
});

describe("G02R3: morfologia de pessoas e substantivos de autorização",()=>{
 it.each(["Não iremos incluir a nova usuária hoje.","Não faça o convite ainda.","Não estamos autorizados a cadastrar a usuária.","Aguarde meu consentimento antes de criar a conta.","Espere minha permissão antes de convidar alguém.","Segure a criação até meu aval."])("bloqueia modalidade: %s",t=>expect(resolveGovernanceRequest(t).kind).toBe("hold"));
 it.each(["Cadastre uma nova usuária.","Criar conta de usuária.","Inclua a usuária."])("controle feminino: %s",t=>expect(resolveGovernanceRequest(t).kind).toBe("route"));
});
