export type GovernanceInviteAccess = {
  module_id: string;
  module_label?: string | null;
  role_id?: string | null;
  role_label?: string | null;
  org_unit_id?: string | null;
  org_unit_name?: string | null;
};

export type GovernanceInviteTask = {
  id: string;
  label?: string | null;
  description?: string | null;
  module_id?: string | null;
  is_active?: boolean | null;
  request_active?: boolean | null;
  valid?: boolean | null;
  reason?: string | null;
};

export type GovernanceInvite = {
  id: string;
  invitee_name: string;
  invitee_email: string;
  requested_by_name?: string;
  requested_by_email?: string;
  status?: string;
  requested_at: string;
  invitation_sent_at?: string | null;
  accesses: GovernanceInviteAccess[];
  requested_tasks: GovernanceInviteTask[];
  requested_task_count: number;
  valid_task_count: number;
  invalid_task_count: number;
};

type RawRow = Record<string, unknown>;

function records(value: unknown): RawRow[] {
  if (Array.isArray(value)) return value.filter((item): item is RawRow => Boolean(item) && typeof item === "object" && !Array.isArray(item));
  return value && typeof value === "object" ? [value as RawRow] : [];
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asAccess(value: unknown): GovernanceInviteAccess | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as RawRow;
  const moduleId = text(row.module_id);
  if (!moduleId) return null;
  return {
    module_id: moduleId,
    module_label: text(row.module_label),
    role_id: text(row.role_id),
    role_label: text(row.role_label),
    org_unit_id: text(row.org_unit_id),
    org_unit_name: text(row.org_unit_name),
  };
}

function accessKey(access: GovernanceInviteAccess) {
  return [access.module_id, access.role_id || "", access.org_unit_id || ""].join("::");
}

function asTask(value: unknown): GovernanceInviteTask | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as RawRow;
  const id = text(row.id);
  if (!id) return null;
  return {
    id,
    label: text(row.label),
    description: text(row.description),
    module_id: text(row.module_id),
    is_active: typeof row.is_active === "boolean" ? row.is_active : null,
    request_active: typeof row.request_active === "boolean" ? row.request_active : null,
    valid: typeof row.valid === "boolean" ? row.valid : null,
    reason: text(row.reason),
  };
}

/**
 * Accepts the request-level v2 contract and the older one-row-per-access contract.
 * Legacy rows are grouped by request id and task validity is recalculated against the
 * complete access-module set, so a task from a different requested module is not
 * incorrectly presented as invalid.
 */
export function normalizePendingInviteRequests(value: unknown): GovernanceInvite[] {
  const grouped = new Map<string, {
    row: RawRow;
    accesses: Map<string, GovernanceInviteAccess>;
    tasks: Map<string, GovernanceInviteTask>;
  }>();

  for (const row of records(value)) {
    const id = text(row.id);
    if (!id) continue;
    let group = grouped.get(id);
    if (!group) {
      group = { row, accesses: new Map(), tasks: new Map() };
      grouped.set(id, group);
    }

    const explicitAccesses = records(row.requested_accesses)
      .map(asAccess)
      .filter((access): access is GovernanceInviteAccess => access !== null);
    const rowAccess = asAccess(row);
    for (const access of [...explicitAccesses, ...(rowAccess ? [rowAccess] : [])]) {
      const key = accessKey(access);
      const previous = group.accesses.get(key);
      group.accesses.set(key, previous ? { ...previous, ...Object.fromEntries(Object.entries(access).filter(([, item]) => item != null)) } : access);
    }

    for (const taskRow of records(row.requested_tasks)) {
      const task = asTask(taskRow);
      if (!task) continue;
      const previous = group.tasks.get(task.id);
      group.tasks.set(task.id, previous ? {
        ...previous,
        ...Object.fromEntries(Object.entries(task).filter(([, item]) => item != null)),
      } : task);
    }
  }

  return [...grouped.entries()].map(([id, group]) => {
    const row = group.row;
    const accesses = [...group.accesses.values()].sort((a, b) => a.module_id.localeCompare(b.module_id));
    const moduleIds = new Set(accesses.map((access) => access.module_id));
    const requestedTasks = [...group.tasks.values()].map((task) => {
      const active = task.request_active !== false;
      const catalogActive = task.is_active === true || (task.is_active == null && task.valid === true);
      const belongsToRequestedModule = Boolean(task.module_id && moduleIds.has(task.module_id));
      const valid = active && catalogActive && belongsToRequestedModule;
      let reason = task.reason;
      if (valid) reason = undefined;
      else if (!task.module_id || !belongsToRequestedModule) reason = "Tarefa fora dos módulos solicitados";
      else if (!catalogActive) reason = task.reason || "Tarefa inativada desde o pedido";
      return { ...task, valid, reason };
    }).sort((a, b) => (a.module_id || "").localeCompare(b.module_id || "") || (a.label || a.id).localeCompare(b.label || b.id));
    const requestedTaskCount = requestedTasks.length;
    const validTaskCount = requestedTasks.filter((task) => task.valid).length;
    const invalidTaskCount = requestedTaskCount - validTaskCount;

    return {
      id,
      invitee_name: text(row.invitee_name) || "",
      invitee_email: text(row.invitee_email) || "",
      requested_by_name: text(row.requested_by_name),
      requested_by_email: text(row.requested_by_email),
      status: text(row.status),
      requested_at: text(row.requested_at) || "",
      invitation_sent_at: text(row.invitation_sent_at) || null,
      accesses,
      requested_tasks: requestedTasks,
      requested_task_count: requestedTaskCount,
      valid_task_count: validTaskCount,
      invalid_task_count: invalidTaskCount,
    };
  });
}
