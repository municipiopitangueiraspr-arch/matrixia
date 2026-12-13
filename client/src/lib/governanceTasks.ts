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
};

/** Catálogo provisório da interface. Não representa registros persistidos no Supabase. */
export const proposedGovernanceTasks: GovernanceTask[] = [
  { id: "biblioteca.consultar-acervo", module_id: "biblioteca", code: "BIBLIOTECA_CONSULTAR_ACERVO", label: "Consultar acervo", description: "Consultar obras, exemplares e disponibilidade.", status: "EM_REVISAO", risk: "BAIXO" },
  { id: "biblioteca.registrar-emprestimo", module_id: "biblioteca", code: "BIBLIOTECA_REGISTRAR_EMPRESTIMO", label: "Registrar empréstimo", description: "Registrar a saída de exemplar para um leitor.", status: "EM_REVISAO", risk: "MEDIO" },
  { id: "biblioteca.gerenciar-catalogo", module_id: "biblioteca", code: "BIBLIOTECA_GERENCIAR_CATALOGO", label: "Gerenciar catálogo", description: "Cadastrar e revisar itens do catálogo da Biblioteca.", status: "EM_REVISAO", risk: "ALTO" },
];

export function reconcileTaskIds(taskIds: string[], moduleIds: string[], catalog: GovernanceTask[]): string[] {
  const allowed = new Set(moduleIds);
  const known = new Map(catalog.map((task) => [task.id, task]));
  return [...new Set(taskIds)].filter((id) => {
    const task = known.get(id);
    return Boolean(task && task.status !== "INATIVA" && allowed.has(task.module_id));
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
