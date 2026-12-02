import { describe, expect, it } from "vitest";
import { calculateGovernanceSummary, compareAssignmentSnapshots, isExpiringWithin } from "./governanceDerived";

describe("dados derivados da Governança", () => {
  const referenceDate = new Date("2026-12-02T12:00:00");

  it("calcula indicadores de risco sem contar usuários inativos", () => {
    const summary = calculateGovernanceSummary({
      referenceDate,
      users: [{ user_id: 1 }, { user_id: 2, ativo: false }, { user_id: 3 }],
      units: [{ is_active: true }, { is_active: false }],
      assignments: [
        { user_id: 1, active: true, valid_from: "2026-01-01", valid_until: "2026-12-20", effective: true, issues: [], status: "Vigente", module_ids: ["saude"] },
        { user_id: 3, active: true, valid_from: "2026-01-01", valid_until: "2026-12-01", effective: false, issues: ["Vigência encerrada"], status: "Expirada", module_ids: [] },
      ],
      pendingInvites: 2,
      auditEvents: 4,
    });

    expect(summary).toMatchObject({
      activeUsers: 2,
      activeUnits: 1,
      effectiveAccesses: 1,
      usersWithoutEffectiveAccess: 1,
      assignmentsWithoutModules: 1,
      invalidAssignments: 1,
      validityAlerts: 1,
      expiringAssignments: 1,
      pendingInvites: 2,
      recentAuditEvents: 4,
    });
  });

  it("considera somente atribuições ativas dentro da janela de vencimento", () => {
    expect(isExpiringWithin({ active: true, valid_until: "2026-12-31" }, referenceDate, 30)).toBe(true);
    expect(isExpiringWithin({ active: true, valid_until: "2027-02-01" }, referenceDate, 30)).toBe(false);
    expect(isExpiringWithin({ active: false, valid_until: "2026-12-10" }, referenceDate, 30)).toBe(false);
    expect(isExpiringWithin({ active: true, valid_until: null }, referenceDate, 30)).toBe(false);
  });

  it("compara papel, unidade, módulos, estado, validade e escopo", () => {
    const changes = compareAssignmentSnapshots(
      { role_id: "operador", org_unit_id: "saude", module_ids: ["acs"], active: true, valid_from: "2026-01-01", valid_until: "2026-06-30", scope_keys: ["equipe-1"] },
      { role_id: "coordenador", org_unit_id: "saude", module_ids: ["acs", "indicadores"], active: false, valid_from: "2026-01-01", valid_until: "2026-12-31", scope_keys: ["global"] },
    );

    expect(changes.map((change) => change.field)).toEqual(["role", "modules", "active", "validity", "scope"]);
    expect(changes.find((change) => change.field === "modules")?.after).toBe("acs, indicadores");
  });

  it("representa criação sem inventar um estado anterior", () => {
    expect(compareAssignmentSnapshots(null, { active: true })).toEqual([{ field: "active", label: "Permissão", before: "Não cadastrada", after: "Criada" }]);
  });
});
