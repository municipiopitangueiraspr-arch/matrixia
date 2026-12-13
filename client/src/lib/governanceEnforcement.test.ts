import { describe, expect, it } from "vitest";
import { evaluateGovernanceEnforcementReadiness, type GovernanceEnforcementEvidence } from "./governanceEnforcement";

const completeEvidence: GovernanceEnforcementEvidence = {
  backendContractsConfirmed: true,
  taskCatalogPersisted: true,
  assignmentTaskGrantsPersisted: true,
  effectiveAccessIncludesTasks: true,
  directDmlRevoked: true,
  anonymousDenied: true,
  negativeRpcTestsPassed: true,
  explicitApproval: true,
};

describe("governanceEnforcement", () => {
  it("keeps the provisional broad mode when backend contracts are missing", () => {
    const result = evaluateGovernanceEnforcementReadiness({ ...completeEvidence, backendContractsConfirmed: false, explicitApproval: false });
    expect(result.ready).toBe(false);
    expect(result.mode).toBe("amplo-provisorio");
    expect(result.blockers).toEqual(expect.arrayContaining([
      "Contratos server-side da Governança não confirmados.",
      "Aprovação explícita para ativar enforcement ainda não foi registrada.",
    ]));
  });

  it("only becomes eligible when every release gate is evidenced", () => {
    const result = evaluateGovernanceEnforcementReadiness(completeEvidence);
    expect(result).toEqual({ ready: true, mode: "pronto-para-aprovacao", blockers: [] });
  });
});
