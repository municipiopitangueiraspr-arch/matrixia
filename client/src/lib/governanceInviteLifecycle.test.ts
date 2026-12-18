import { describe, expect, it } from "vitest";
import { deriveGovernanceInviteLifecycle } from "./governanceInviteLifecycle";

describe("deriveGovernanceInviteLifecycle", () => {
  it("mostra convite global efetivo antes do aceite quando o servidor já retorna acesso", () => {
    expect(deriveGovernanceInviteLifecycle({
      userActive: true,
      invitationSentAt: "2026-12-18T12:00:00Z",
      acceptedAt: null,
      hasEffectiveAccess: true,
    })).toBe("effective_before_acceptance");
  });

  it("mantém o aceite e a efetividade como estados distintos", () => {
    expect(deriveGovernanceInviteLifecycle({
      userActive: true,
      invitationSentAt: "2026-12-18T12:00:00Z",
      acceptedAt: "2026-12-19T12:00:00Z",
      hasEffectiveAccess: false,
    })).toBe("accepted_without_effective_access");
    expect(deriveGovernanceInviteLifecycle({
      userActive: true,
      invitationSentAt: "2026-12-18T12:00:00Z",
      acceptedAt: "2026-12-19T12:00:00Z",
      hasEffectiveAccess: true,
    })).toBe("accepted_effective");
  });

  it("não apresenta usuário inativo como tendo acesso efetivo", () => {
    expect(deriveGovernanceInviteLifecycle({
      userActive: false,
      invitationSentAt: "2026-12-18T12:00:00Z",
      acceptedAt: null,
      hasEffectiveAccess: true,
    })).toBe("inactive");
  });

  it("não inventa um convite para uma identidade sem evento de envio ou aceite", () => {
    expect(deriveGovernanceInviteLifecycle({
      userActive: true,
      invitationSentAt: null,
      acceptedAt: null,
      hasEffectiveAccess: false,
    })).toBe("no_invite");
  });
});
