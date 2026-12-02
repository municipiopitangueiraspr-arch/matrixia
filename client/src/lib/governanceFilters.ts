export type GovernanceAuditEventType =
  | "all"
  | "access_granted"
  | "access_changed"
  | "access_revoked"
  | "user_changed"
  | "unit_changed"
  | "module_changed"
  | "invite_reviewed";

export type GovernanceAuditFilters = {
  query: string;
  eventType: GovernanceAuditEventType;
  actorId: string;
  targetUserId: string;
  moduleId: string;
  unitId: string;
  from: string;
  to: string;
};

export type GovernanceAccessReviewStatus = "all" | "scheduled" | "expiring" | "expired" | "no_end_date";

export type GovernanceAccessReviewFilters = {
  query: string;
  status: GovernanceAccessReviewStatus;
  unitId: string;
  moduleId: string;
  days: number;
};

export const emptyGovernanceAuditFilters: GovernanceAuditFilters = {
  query: "",
  eventType: "all",
  actorId: "",
  targetUserId: "",
  moduleId: "",
  unitId: "",
  from: "",
  to: "",
};

export const emptyGovernanceAccessReviewFilters: GovernanceAccessReviewFilters = {
  query: "",
  status: "all",
  unitId: "",
  moduleId: "",
  days: 30,
};
