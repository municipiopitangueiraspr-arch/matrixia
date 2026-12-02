import type { GovernanceAssignmentLike } from "./governanceAccess";

export type GovernanceAssignmentMetric = GovernanceAssignmentLike & {
  user_id: number | string;
  issues: readonly string[];
  effective: boolean;
  status: string;
  module_ids?: readonly string[];
};

export type GovernanceUserMetric = {
  user_id: number | string;
  ativo?: boolean;
};

export type GovernanceUnitMetric = {
  is_active: boolean;
};

export type GovernanceSummary = {
  activeUsers: number;
  activeUnits: number;
  effectiveAccesses: number;
  usersWithoutEffectiveAccess: number;
  assignmentsWithoutModules: number;
  invalidAssignments: number;
  validityAlerts: number;
  expiringAssignments: number;
  pendingInvites: number;
  recentAuditEvents: number;
};

export type GovernanceSummaryInput = {
  users: readonly GovernanceUserMetric[];
  units: readonly GovernanceUnitMetric[];
  assignments: readonly GovernanceAssignmentMetric[];
  effectiveAccesses?: number;
  pendingInvites: number;
  auditEvents: number;
  referenceDate?: Date;
  expiryWindowDays?: number;
};

function day(value: string | Date): Date {
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  return new Date(`${value.slice(0, 10)}T00:00:00`);
}

export function isExpiringWithin(
  assignment: GovernanceAssignmentLike,
  referenceDate = new Date(),
  windowDays = 30,
): boolean {
  if (assignment.active !== true || !assignment.valid_until) return false;
  const today = day(referenceDate);
  const until = day(assignment.valid_until);
  const days = Math.round((until.getTime() - today.getTime()) / 86_400_000);
  return days >= 0 && days <= windowDays;
}

export function calculateGovernanceSummary(input: GovernanceSummaryInput): GovernanceSummary {
  const activeUsers = input.users.filter((user) => user.ativo !== false);
  const effectiveAssignments = input.assignments.filter((assignment) => assignment.effective);
  const assignmentsWithoutModules = input.assignments.filter((assignment) => !assignment.module_ids?.length).length;
  const invalidAssignments = input.assignments.filter((assignment) => assignment.issues.some((issue) => issue !== "Atribuição sem módulos")).length;
  const validityAlerts = input.assignments.filter((assignment) => ["Programada", "Expirada", "Inativa"].includes(assignment.status)).length;
  const expiringAssignments = input.assignments.filter((assignment) => isExpiringWithin(assignment, input.referenceDate, input.expiryWindowDays ?? 30)).length;
  const userIdsWithEffectiveAccess = new Set(effectiveAssignments.map((assignment) => String(assignment.user_id)));

  return {
    activeUsers: activeUsers.length,
    activeUnits: input.units.filter((unit) => unit.is_active).length,
    effectiveAccesses: input.effectiveAccesses ?? effectiveAssignments.length,
    usersWithoutEffectiveAccess: activeUsers.filter((user) => !userIdsWithEffectiveAccess.has(String(user.user_id))).length,
    assignmentsWithoutModules,
    invalidAssignments,
    validityAlerts,
    expiringAssignments,
    pendingInvites: input.pendingInvites,
    recentAuditEvents: input.auditEvents,
  };
}

export type AssignmentSnapshot = {
  role_id?: string | null;
  org_unit_id?: string | null;
  module_ids?: readonly string[] | null;
  active?: boolean;
  valid_from?: string | null;
  valid_until?: string | null;
  scope_keys?: readonly string[] | null;
};

export type AssignmentChange = {
  field: "role" | "unit" | "modules" | "active" | "validity" | "scope";
  label: string;
  before: string;
  after: string;
};

function sortedUnique(values?: readonly string[] | null): string[] {
  return [...new Set((values || []).map(String).filter(Boolean))].sort();
}

function listValue(values: readonly string[]): string {
  return values.length ? values.join(", ") : "Nenhum";
}

export function compareAssignmentSnapshots(previous: AssignmentSnapshot | null, next: AssignmentSnapshot): AssignmentChange[] {
  if (!previous) {
    return [{ field: "active", label: "Permissão", before: "Não cadastrada", after: next.active === false ? "Inativa" : "Criada" }];
  }

  const changes: AssignmentChange[] = [];
  if ((previous.role_id || "") !== (next.role_id || "")) changes.push({ field: "role", label: "Papel", before: previous.role_id || "Não definido", after: next.role_id || "Não definido" });
  if ((previous.org_unit_id || "") !== (next.org_unit_id || "")) changes.push({ field: "unit", label: "Unidade", before: previous.org_unit_id || "Não definida", after: next.org_unit_id || "Não definida" });
  const beforeModules = sortedUnique(previous.module_ids);
  const afterModules = sortedUnique(next.module_ids);
  if (JSON.stringify(beforeModules) !== JSON.stringify(afterModules)) changes.push({ field: "modules", label: "Módulos", before: listValue(beforeModules), after: listValue(afterModules) });
  if ((previous.active !== false) !== (next.active !== false)) changes.push({ field: "active", label: "Estado", before: previous.active === false ? "Inativa" : "Ativa", after: next.active === false ? "Inativa" : "Ativa" });
  if ((previous.valid_from || "") !== (next.valid_from || "") || (previous.valid_until || "") !== (next.valid_until || "")) changes.push({ field: "validity", label: "Validade", before: `${previous.valid_from || "Sem início"} — ${previous.valid_until || "Sem fim"}`, after: `${next.valid_from || "Sem início"} — ${next.valid_until || "Sem fim"}` });
  const beforeScopes = sortedUnique(previous.scope_keys);
  const afterScopes = sortedUnique(next.scope_keys);
  if (JSON.stringify(beforeScopes) !== JSON.stringify(afterScopes)) changes.push({ field: "scope", label: "Escopo", before: listValue(beforeScopes), after: listValue(afterScopes) });
  return changes;
}
