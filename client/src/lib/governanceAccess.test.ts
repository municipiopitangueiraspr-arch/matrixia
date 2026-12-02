import { describe, expect, it } from "vitest";
import {
  daysUntilAssignmentExpiry,
  getAssignmentStatus,
  isAssignmentWithinValidity,
  isEffectiveAssignment,
} from "./governanceAccess";

describe("regras de acesso da Governança", () => {
  const referenceDate = new Date("2026-12-02T12:00:00");

  it("considera vigente uma atribuição ativa dentro do período, incluindo os limites", () => {
    const assignment = { active: true, valid_from: "2026-12-02", valid_until: "2026-12-02" };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(true);
    expect(getAssignmentStatus(assignment, [], referenceDate)).toBe("Vigente");
  });

  it("classifica início futuro como programado e não efetivo", () => {
    const assignment = { active: true, valid_from: "2026-12-03", valid_until: "2026-12-31" };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(false);
    expect(getAssignmentStatus(assignment, ["Início de vigência futuro"], referenceDate)).toBe("Programada");
  });

  it("classifica fim anterior ao dia de referência como expirado", () => {
    const assignment = { active: true, valid_from: "2026-01-01", valid_until: "2026-12-01" };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(false);
    expect(getAssignmentStatus(assignment, ["Vigência encerrada"], referenceDate)).toBe("Expirada");
    expect(daysUntilAssignmentExpiry(assignment, referenceDate)).toBe(-1);
  });

  it("classifica atribuição inativa antes das demais situações", () => {
    const assignment = { active: false, valid_from: "2026-12-03", valid_until: "2026-12-01" };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(false);
    expect(getAssignmentStatus(assignment, ["Usuário inativo"], referenceDate)).toBe("Inativa");
  });

  it("mantém vigência sem data final como válida quando a atribuição está ativa", () => {
    const assignment = { active: true, valid_from: "2026-01-01", valid_until: null };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(true);
    expect(daysUntilAssignmentExpiry(assignment, referenceDate)).toBeNull();
    expect(getAssignmentStatus(assignment, [], referenceDate)).toBe("Vigente");
  });

  it("classifica como inconsistente uma atribuição dentro da vigência com problemas de integridade", () => {
    const assignment = { active: true, valid_from: "2026-01-01", valid_until: "2026-12-31" };

    expect(isAssignmentWithinValidity(assignment, referenceDate)).toBe(true);
    expect(isEffectiveAssignment(["Papel inexistente ou inativo"])).toBe(false);
    expect(getAssignmentStatus(assignment, ["Papel inexistente ou inativo"], referenceDate)).toBe("Inconsistente");
  });

  it("considera efetivo somente o estado sem problemas", () => {
    expect(isEffectiveAssignment([])).toBe(true);
    expect(isEffectiveAssignment(["Atribuição sem módulos"])).toBe(false);
  });
});
