export const PURCHASES_MODULE_ID = "compras";
export const PURCHASES_TASK_PREFIX = "compras.";
export const TASK_GRANTS_RPC = "municipal_governance_save_task_grants";
export const TASK_CATALOG_RPC = "municipal_governance_list_task_catalog";

export type TaskGrantTask = {
  id: string;
  module_id: string;
  label: string;
  description: string;
  operation: string;
  risk: string;
  is_active: boolean;
  sort_order: number;
};

export type AssignmentTaskGrant = {
  task_id: string;
  active: boolean;
  valid_from: string | null;
  valid_until: string | null;
};

type GrantServiceError = { message?: string } | null;
type GrantServiceResult = { data: unknown; error: GrantServiceError };

export type TaskGrantDataClient = {
  rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<GrantServiceResult>;
  from: (table: string) => any;
};

export type TaskGrantService = {
  loadCatalog: () => Promise<TaskGrantTask[]>;
  loadAssignmentGrants: (assignmentId: string) => Promise<AssignmentTaskGrant[]>;
  save: (assignmentId: string, taskIds: string[]) => Promise<unknown>;
};

function asRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  return value && typeof value === "object" ? [value as Record<string, unknown>] : [];
}

function requireSuccess(result: GrantServiceResult, fallback: string): unknown {
  if (result.error) throw new Error(result.error.message || fallback);
  return result.data;
}

export function normalizeTaskGrantCatalog(value: unknown): TaskGrantTask[] {
  return asRows(value)
    .map((row) => ({
      id: String(row.id || "").trim(),
      module_id: String(row.module_id || "").trim(),
      label: String(row.label || row.id || "Tarefa sem rótulo"),
      description: String(row.description || ""),
      operation: String(row.operation || ""),
      risk: String(row.risk || ""),
      is_active: row.is_active === true,
      sort_order: Number(row.sort_order) || 0,
    }))
    .filter((task) => task.id.startsWith(PURCHASES_TASK_PREFIX) && task.module_id === PURCHASES_MODULE_ID)
    .sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label, "pt-BR"));
}

export function normalizeAssignmentTaskGrants(value: unknown): AssignmentTaskGrant[] {
  return asRows(value)
    .map((row) => ({
      task_id: String(row.task_id || "").trim(),
      active: row.active === true,
      valid_from: row.valid_from ? String(row.valid_from).slice(0, 10) : null,
      valid_until: row.valid_until ? String(row.valid_until).slice(0, 10) : null,
    }))
    .filter((grant) => grant.task_id.startsWith(PURCHASES_TASK_PREFIX));
}

export function createTaskGrantService(client: TaskGrantDataClient): TaskGrantService {
  return {
    async loadCatalog() {
      const result = await client.rpc(TASK_CATALOG_RPC, { p_module_id: PURCHASES_MODULE_ID });
      const rows = asRows(requireSuccess(result, "Não foi possível carregar o catálogo de tarefas de Compras."));
      if (rows.length >= 500) throw new Error("O catálogo de Compras atingiu o limite de retorno; não é seguro marcar todas as tarefas sem paginação completa.");
      return normalizeTaskGrantCatalog(rows);
    },
    async loadAssignmentGrants(assignmentId) {
      const result = await client
        .from("municipal_assignment_tasks")
        .select("task_id,active,valid_from,valid_until")
        .eq("assignment_id", assignmentId)
        .like("task_id", `${PURCHASES_TASK_PREFIX}%`)
        .order("task_id", { ascending: true })
        .limit(500);
      return normalizeAssignmentTaskGrants(requireSuccess(result, "Não foi possível carregar as concessões de tarefas."));
    },
    async save(assignmentId, taskIds) {
      const normalizedIds = [...new Set(taskIds.map((id) => String(id).trim()).filter((id) => id.startsWith(PURCHASES_TASK_PREFIX)))].sort();
      const result = await client.rpc(TASK_GRANTS_RPC, {
        p_assignment_id: assignmentId,
        p_task_ids: normalizedIds,
      });
      return requireSuccess(result, "Não foi possível salvar as concessões de tarefas.");
    },
  };
}

export function validateTaskGrantSelection(
  assignmentModuleIds: readonly string[],
  selectedTaskIds: readonly string[],
  catalog: readonly TaskGrantTask[],
): string[] {
  if (!assignmentModuleIds.includes(PURCHASES_MODULE_ID)) {
    throw new Error("Esta atribuição não possui o módulo Gestão de Saldos, Pedidos e Entregas.");
  }
  const activeTaskIds = new Set(catalog.filter((task) => task.module_id === PURCHASES_MODULE_ID && task.is_active).map((task) => task.id));
  const uniqueIds = [...new Set(selectedTaskIds)];
  const invalidIds = uniqueIds.filter((id) => !activeTaskIds.has(id) || !id.startsWith(PURCHASES_TASK_PREFIX));
  if (invalidIds.length) throw new Error(`Há tarefas indisponíveis ou de outro módulo na seleção: ${invalidIds.join(", ")}.`);
  return uniqueIds.sort();
}

export function initialTaskGrantSelection(
  grants: readonly AssignmentTaskGrant[],
  catalog: readonly TaskGrantTask[],
  today = new Date().toISOString().slice(0, 10),
): string[] {
  const activeCatalogIds = new Set(catalog.filter((task) => task.is_active).map((task) => task.id));
  return [...new Set(grants
    .filter((grant) => grant.active && activeCatalogIds.has(grant.task_id) && (!grant.valid_until || grant.valid_until >= today))
    .map((grant) => grant.task_id))].sort();
}

export function taskGrantGroup(taskId: string): string {
  return taskId.split(".")[1] || "outras";
}

export function taskGrantGroupLabel(group: string): string {
  const labels: Record<string, string> = {
    saldos: "Saldos",
    pedidos: "Pedidos",
    entregas: "Entregas",
    relatorios: "Relatórios",
    auditoria: "Auditoria",
    alertas: "Fila de alertas",
  };
  return labels[group] || group.replaceAll("_", " ").replace(/^./, (value) => value.toUpperCase());
}

export function taskGrantStatus(
  taskId: string,
  grants: readonly AssignmentTaskGrant[],
  today = new Date().toISOString().slice(0, 10),
): string {
  const grant = grants.find((item) => item.task_id === taskId);
  if (!grant?.active) return "Sem concessão ativa";
  if (grant.valid_from && grant.valid_from > today) return `Programada para ${grant.valid_from}`;
  if (grant.valid_until && grant.valid_until < today) return `Vigência encerrada em ${grant.valid_until}`;
  if (grant.valid_until) return `Vigente até ${grant.valid_until}`;
  return "Concessão ativa · sem data final";
}

export function compareTaskGrantIds(before: readonly string[], after: readonly string[]) {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return {
    added: [...afterSet].filter((id) => !beforeSet.has(id)).sort(),
    removed: [...beforeSet].filter((id) => !afterSet.has(id)).sort(),
  };
}
