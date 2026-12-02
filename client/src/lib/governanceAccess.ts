export type GovernanceAssignmentLike = {
  active?: boolean;
  valid_from?: string | null;
  valid_until?: string | null;
};

export type GovernanceAssignmentStatus = "Vigente" | "Programada" | "Expirada" | "Inativa" | "Inconsistente";

function dateOnly(value: string | Date): Date {
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  return new Date(`${value.slice(0, 10)}T00:00:00`);
}

function referenceDay(referenceDate: Date): Date {
  return new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
}

export function isAssignmentWithinValidity(
  assignment: GovernanceAssignmentLike,
  referenceDate = new Date(),
): boolean {
  if (assignment.active !== true) return false;
  const today = referenceDay(referenceDate);
  const from = assignment.valid_from ? dateOnly(assignment.valid_from) : null;
  const until = assignment.valid_until ? dateOnly(assignment.valid_until) : null;
  return (!from || from <= today) && (!until || until >= today);
}

export function isEffectiveAssignment(issues: readonly string[]): boolean {
  return issues.length === 0;
}

export function getAssignmentStatus(
  assignment: GovernanceAssignmentLike,
  issues: readonly string[],
  referenceDate = new Date(),
): GovernanceAssignmentStatus {
  const today = referenceDay(referenceDate);
  const from = assignment.valid_from ? dateOnly(assignment.valid_from) : null;
  const until = assignment.valid_until ? dateOnly(assignment.valid_until) : null;

  if (assignment.active !== true) return "Inativa";
  if (from && from > today) return "Programada";
  if (until && until < today) return "Expirada";
  return issues.length ? "Inconsistente" : "Vigente";
}

export function daysUntilAssignmentExpiry(
  assignment: GovernanceAssignmentLike,
  referenceDate = new Date(),
): number | null {
  if (!assignment.valid_until) return null;
  const today = referenceDay(referenceDate);
  const until = dateOnly(assignment.valid_until);
  return Math.round((until.getTime() - today.getTime()) / 86_400_000);
}
