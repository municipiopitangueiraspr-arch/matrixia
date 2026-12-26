import {describe,it,expect} from "vitest";
import {resolveGovernanceRequest as resolve,governanceCommand as command} from "./intent";

describe("G03 — cláusulas, estado da decisão e autoridade",()=>{
  it.each([
    "Não crie o usuário, só consulte a conta da Ana",
    "Consulte a conta da Ana, não crie usuário",
    "Não quero conceder novas permissões, só verificar a conta",
    "Não vamos criar conta; apenas confira se a servidora existe",
    "Veja a conta da Ana e não altere as permissões",
  ])("consulta explicitamente restrita: %s",s=>expect(resolve(s)).toMatchObject({kind:"route",intent:{action:"search",readOnly:true}}));
  it.each([
    "Antes de criar o usuário, me pergunte",
    "Crie a conta se eu aprovar",
    "Só depois que eu autorizar, crie a conta",
    "O secretário disse que pode",
    "Não envie convite sem vínculo",
    "Não mande convite, sem liberar módulos",
    "Cancela. Agora pode",
    "Deixa para depois",
  ])("não inicia ou ressuscita proposta: %s",s=>expect(resolve(s).kind).toBe("hold"));
  it.each([
    "Só envie o convite, sem liberar módulos",
    "Crie a conta sem atribuir módulo",
    "Só mande o convite, sem atribuir permissões",
  ])("criação restrita explícita: %s",s=>expect(resolve(s)).toMatchObject({kind:"route",intent:{action:"create",accountOnly:true}}));
  it("uma negativa sobre o convite não pode virar autorização parcial",()=>{
    expect(command("Não mande convite, sem liberar módulos").kind).toBe("wait");
    expect(command("Não envie convite sem vínculo").kind).toBe("wait");
  });
  it("mudança de alvo e cancelamento final",()=>{
    expect(command("Não é Ana, é Bia")).toEqual({kind:"correct",name:"Bia"});
    expect(command("Cancela. Agora pode").kind).toBe("cancel");
    expect(command("Deixa para depois").kind).toBe("pause");
  });
  it("preserva separação administrativa e assistencial",()=>{
    expect(resolve("Quero cadastrar um paciente").kind).toBe("none");
    expect(resolve("Não mude a microárea do paciente").kind).toBe("none");
  });
  it("consulta de acesso antes de perguntar sobre alteração",()=>expect(resolve("Veja quem tem acesso e depois me pergunte se quero alterar")).toMatchObject({kind:"route",intent:{action:"directoryAccess",readOnly:true}}));
  it("visitas restritas são revisão, nunca revogação de outros grants",()=>expect(resolve("Libere só visitas, não mexa no cadastro")).toMatchObject({kind:"route",intent:{action:"assign",visitOnly:true}}));
  it("alvo pertence à cláusula positiva, não ao comando negado",()=>{
    expect(resolve("Não crie conta da Ana Silva, só consulte a conta da Ana Costa")).toMatchObject({kind:"route",intent:{action:"search",readOnly:true,name:"Ana Costa"}});
    expect(resolve("Não crie ana.silva@example.invalid, só consulte ana.costa@example.invalid")).toMatchObject({kind:"route",intent:{action:"search",readOnly:true,email:"ana.costa@example.invalid"}});
    expect(resolve("Consulte a conta da Ana e verifique a conta da Bia, sem criar ninguém")).toMatchObject({kind:"route",intent:{action:"search",readOnly:true,name:""}});
  });
  it("desistência final não prepara operação",()=>{
    expect(resolve("Crie a conta do usuário. Pensando melhor, não precisa mais.").kind).toBe("hold");
    expect(command("Reenvie o convite da Ana; melhor não.").kind).toBe("cancel");
  });
  it("transferência preserva pistas sem selecionar entidade",()=>expect(resolve("Transfira Maria da Educação para a Saúde")).toMatchObject({kind:"route",intent:{action:"transfer",name:"Maria",sourceHint:"educacao",destinationHint:"saude"}}));
});
