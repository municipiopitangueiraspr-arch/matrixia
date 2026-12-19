import { describe, expect, it } from "vitest";
import { createGovernanceJourney, createGovernanceJourneyEvent, governanceJourneyCatalog } from "./governanceJourneys";

describe("governance journey catalog", () => {
  it("cria eventos serializáveis com operação, resultado e horário", () => {
    const event = createGovernanceJourneyEvent("assignment_saved", "completed", { assignmentId: "a-1" });
    expect(event.type).toBe("assignment_saved");
    expect(event.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(event.data).toEqual({ assignmentId: "a-1", operation: "assignment_saved", result: "completed" });
  });

  it("contains the foundation and retaguarda journeys with unique types", () => {
    expect(governanceJourneyCatalog).toHaveLength(11);
    expect(new Set(governanceJourneyCatalog.map((item) => item.type)).size).toBe(11);
    expect(governanceJourneyCatalog.map((item) => item.targetTab)).toEqual([
      "convites",
      "convites",
      "usuarios",
      "atribuicoes",
      "usuarios",
      "tarefas",
      "acessos",
      "unidades",
      "modulos",
      "informativos",
      "auditoria",
    ]);
  });

  it("derives operational counts from server-backed summary values", () => {
    const counts = {
      pendingInvites: 2,
      usersWithoutEffectiveAccess: 1,
      assignmentsToReview: 3,
      inactiveUsers: 1,
      taskGrantAssignments: 4,
      effectiveAccesses: 12,
      units: 5,
      modules: 3,
      notices: 2,
      auditEvents: 18,
    };
    expect(governanceJourneyCatalog.map((item) => item.count(counts))).toEqual([2, 0, 4, 3, 1, 4, 12, 5, 3, 2, 18]);
    expect(governanceJourneyCatalog[0].countLabel(2)).toBe("2 pendentes");
  });

  it("creates a resumable session context with a start event", () => {
    const context = createGovernanceJourney("manage-assignment");
    expect(context).toMatchObject({
      type: "manage-assignment",
      origin: "mesa",
      step: "start",
      status: "active",
      selectedIds: {},
      collectedData: {},
      error: null,
    });
    expect(context.journeyId).toBeTypeOf("string");
    expect(context.events).toHaveLength(1);
    expect(context.events[0].type).toBe("journey_started");
  });
});
