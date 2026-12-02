import { describe, expect, it } from "vitest";
import { explainIssue, formatScopeLabel, governanceCopy, governanceStatusCopy, statusToneClass } from "./governanceLabels";

describe("linguagem da Governança", () => {
  it("mantém os conceitos técnicos com explicação amigável", () => {
    expect(governanceCopy.assignment).toBe("Permissão de trabalho");
    expect(governanceCopy.legacyRoleHelp).toContain("não define o acesso atual");
  });

  it("converte status para tom visual e explicação consistentes", () => {
    expect(statusToneClass("Inconsistente")).toBe("governance-pill--red");
    expect(governanceStatusCopy.Programada.help).toContain("data futura");
  });

  it("explica escopos conhecidos e preserva escopos futuros", () => {
    expect(formatScopeLabel("ORG_UNIT", "saude")).toBe("Unidade organizacional · saude");
    expect(formatScopeLabel("UNKNOWN", "x")).toBe("UNKNOWN · x");
    expect(formatScopeLabel(null, null)).toBe("Escopo");
  });

  it("traduz problemas de integridade para uma ação", () => {
    expect(explainIssue("Atribuição sem módulos")).toContain("Adicione");
    expect(explainIssue("Problema futuro")).toBe("Problema futuro");
  });
});
