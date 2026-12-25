export type GovernanceTaskStatus = "ATIVA" | "EM_REVISAO" | "INATIVA";
export type GovernanceTaskRisk = "BAIXO" | "MEDIO" | "ALTO";

export type GovernanceTask = {
  id: string;
  module_id: string;
  code: string;
  label: string;
  description: string;
  status: GovernanceTaskStatus;
  risk: GovernanceTaskRisk;
  surface?: "LEGADO" | "JORNADA" | "RETAGUARDA";
  task_group?: string;
};

export type RemoteGovernanceTask = {
  id?: unknown;
  module_id?: unknown;
  label?: unknown;
  description?: unknown;
  is_active?: unknown;
  risk?: unknown;
  surface?: unknown;
  task_group?: unknown;
};

/** Catálogo provisório da interface. Não representa registros persistidos no Supabase. */
export const proposedGovernanceTasks: GovernanceTask[] = [
  { id: "biblioteca.consultar-acervo", module_id: "biblioteca", code: "BIBLIOTECA_CONSULTAR_ACERVO", label: "Consultar acervo", description: "Consultar obras, exemplares e disponibilidade.", status: "EM_REVISAO", risk: "BAIXO" },
  { id: "biblioteca.registrar-emprestimo", module_id: "biblioteca", code: "BIBLIOTECA_REGISTRAR_EMPRESTIMO", label: "Registrar empréstimo", description: "Registrar a saída de exemplar para um leitor.", status: "EM_REVISAO", risk: "MEDIO" },
  { id: "biblioteca.gerenciar-catalogo", module_id: "biblioteca", code: "BIBLIOTECA_GERENCIAR_CATALOGO", label: "Gerenciar catálogo", description: "Cadastrar e revisar itens do catálogo da Biblioteca.", status: "EM_REVISAO", risk: "ALTO" },
];

function normalizeTaskRisk(value: unknown): GovernanceTaskRisk {
  if (value === "gravacao" || value === "status" || value === "lote") return "MEDIO";
  if (value === "sensivel" || value === "saida_dados") return "ALTO";
  return "BAIXO";
}

/** Converte as linhas da RPC do catálogo para o contrato usado pela interface. */
export function normalizeGovernanceTaskCatalog(value: unknown): GovernanceTask[] {
  const rows = Array.isArray(value) ? value as RemoteGovernanceTask[] : value ? [value as RemoteGovernanceTask] : [];
  const normalized: GovernanceTask[] = [];
  rows.forEach((row) => {
    const id = String(row.id || "").trim();
    const moduleId = String(row.module_id || "").trim();
    if (!id || !moduleId) return;
    normalized.push({
        id,
        module_id: moduleId,
        code: id,
        label: String(row.label || id),
        description: String(row.description || ""),
        status: row.is_active === false ? "INATIVA" : "ATIVA",
        risk: normalizeTaskRisk(row.risk),
        ...(row.surface === "JORNADA" || row.surface === "RETAGUARDA" || row.surface === "LEGADO" ? { surface: row.surface } : {}),
        ...(typeof row.task_group === "string" ? { task_group: row.task_group } : {}),
    });
  });
  return normalized;
}

export function reconcileTaskIds(taskIds: string[], moduleIds: string[], catalog: GovernanceTask[]): string[] {
  const allowed = new Set(moduleIds);
  const known = new Map(catalog.map((task) => [task.id, task]));
  return [...new Set(taskIds)].filter((id) => {
    const task = known.get(id);
    return Boolean(task && task.status !== "INATIVA" && allowed.has(task.module_id));
  });
}

export function reconcileActiveTaskIds(taskIds: string[], moduleIds: string[], catalog: GovernanceTask[]): string[] {
  const allowed = new Set(moduleIds);
  const known = new Map(catalog.map((task) => [task.id, task]));
  return [...new Set(taskIds)].filter((id) => {
    const task = known.get(id);
    return Boolean(task && task.status === "ATIVA" && allowed.has(task.module_id));
  });
}

export function groupGovernanceTasks(tasks: GovernanceTask[]) {
  return tasks.reduce<Record<string, GovernanceTask[]>>((groups, task) => {
    const key = `${task.module_id}::${task.status}::${task.risk}`;
    (groups[key] ||= []).push(task);
    return groups;
  }, {});
}

export function taskStatusLabel(status: GovernanceTaskStatus) {
  return status === "ATIVA" ? "Ativa" : status === "EM_REVISAO" ? "Em revisão" : "Inativa";
}

export function taskRiskLabel(risk: GovernanceTaskRisk) {
  return risk === "ALTO" ? "Alto risco" : risk === "MEDIO" ? "Risco médio" : "Baixo risco";
}
