export type GovernanceInviteLifecycleState =
  | "inactive"
  | "awaiting_acceptance"
  | "effective_before_acceptance"
  | "accepted_effective"
  | "accepted_without_effective_access"
  | "no_invite";

export type GovernanceInviteLifecycleInput = {
  userActive: boolean;
  invitationSentAt?: string | null;
  acceptedAt?: string | null;
  hasEffectiveAccess: boolean;
};

/**
 * Separates invitation progress from the server-derived access state.
 * Admin-global invitations may already be effective before acceptance;
 * delegated requests remain governed by their server approval result.
 */
export function deriveGovernanceInviteLifecycle(input: GovernanceInviteLifecycleInput): GovernanceInviteLifecycleState {
  if (!input.userActive) return "inactive";
  const hasInvitation = Boolean(input.invitationSentAt || input.acceptedAt);
  if (!hasInvitation) return "no_invite";
  if (input.acceptedAt) return input.hasEffectiveAccess ? "accepted_effective" : "accepted_without_effective_access";
  if (input.hasEffectiveAccess) return "effective_before_acceptance";
  return "awaiting_acceptance";
}
