// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskGrantPanel, type TaskGrantAssignmentOption } from "./TaskGrantPanel";
import type { AssignmentTaskGrant, TaskGrantService, TaskGrantTask } from "@/lib/governanceTaskGrants";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const assignment: TaskGrantAssignmentOption = {
  id: "assignment-1",
  userLabel: "Ana Souza",
  email: "ana@example.test",
  roleLabel: "Operadora",
  unitLabel: "Secretaria de Administração e Finanças",
  status: "Vigente",
  validUntil: null,
  moduleIds: ["compras"],
  active: true,
};

const tasks: TaskGrantTask[] = [
  { id: "compras.alertas.consultar", module_id: "compras", label: "Consultar fila de alertas", description: "Consultar alertas persistidos.", operation: "consulta", risk: "consulta", is_active: true, sort_order: 1 },
  { id: "compras.alertas.resolver", module_id: "compras", label: "Resolver alerta", description: "Resolver com observação.", operation: "gravacao", risk: "sensivel", is_active: true, sort_order: 2 },
];

const initialGrants: AssignmentTaskGrant[] = [
  { task_id: "compras.alertas.consultar", active: true, valid_from: "2026-12-01", valid_until: null },
];

function makeService(overrides: Partial<TaskGrantService> = {}): TaskGrantService {
  return {
    loadCatalog: vi.fn(async () => tasks),
    loadAssignmentGrants: vi.fn(async () => initialGrants),
    save: vi.fn(async () => ({ assignment_id: assignment.id, task_ids: [] })),
    ...overrides,
  };
}

function mountPanel(props: Partial<React.ComponentProps<typeof TaskGrantPanel>> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const service = props.service || makeService();
  act(() => {
    root.render(<TaskGrantPanel assignments={[assignment]} moduleLabel="Gestão de Saldos, Pedidos e Entregas" service={service} {...props} />);
  });
  return { container, root, service };
}

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

function clickButton(container: HTMLElement, text: string) {
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`Botão "${text}" não encontrado`);
  act(() => button.click());
  return button;
}

function findTaskCheckbox(container: HTMLElement, labelText: string) {
  const label = [...container.querySelectorAll<HTMLLabelElement>("label.task-grants-task")]
    .find((item) => item.textContent?.includes(labelText));
  const input = label?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) throw new Error(`Checkbox da tarefa "${labelText}" não encontrado`);
  return input;
}

describe("painel de grants granulares da Governança", () => {
  let root: Root | null = null;

  beforeEach(() => { document.body.innerHTML = ""; });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
  });

  it("carrega tarefas e grants da atribuição ativa vinculada a Compras", async () => {
    const service = makeService();
    const view = mountPanel({ service });
    root = view.root;
    await settle();

    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.container.textContent).toContain("Resolver alerta");
    expect(view.container.textContent).toContain("1 de 2 tarefa(s) ativa(s) selecionada(s)");
    expect(findTaskCheckbox(view.container, "Consultar fila de alertas").checked).toBe(true);
    expect(findTaskCheckbox(view.container, "Resolver alerta").checked).toBe(false);
    expect(service.loadAssignmentGrants).toHaveBeenCalledWith("assignment-1");
  });

  it("revisa mudanças e grava o conjunto selecionado para a atribuição via serviço da RPC", async () => {
    const updatedGrants = [
      ...initialGrants,
      { task_id: "compras.alertas.resolver", active: true, valid_from: "2026-12-16", valid_until: null },
    ];
    const loadAssignmentGrants = vi.fn().mockResolvedValueOnce(initialGrants).mockResolvedValueOnce(updatedGrants);
    const save = vi.fn(async () => ({ assignment_id: assignment.id, task_ids: ["compras.alertas.consultar", "compras.alertas.resolver"] }));
    const service = makeService({ loadAssignmentGrants, save });
    const view = mountPanel({ service });
    root = view.root;
    await settle();

    act(() => findTaskCheckbox(view.container, "Resolver alerta").click());
    expect(findTaskCheckbox(view.container, "Resolver alerta").checked).toBe(true);
    clickButton(view.container, "Revisar alterações");
    expect(view.container.textContent).toContain("Confirmar grants de tarefas");
    expect(view.container.textContent).toContain("Tarefas selecionadas");

    clickButton(view.container, "Confirmar e salvar");
    await settle();

    expect(save).toHaveBeenCalledWith("assignment-1", ["compras.alertas.consultar", "compras.alertas.resolver"]);
    expect(view.container.textContent).toContain("Concessões atualizadas para Ana Souza.");
    expect(loadAssignmentGrants).toHaveBeenCalledTimes(2);
  });

  it("mantém a seleção na tela e mantém a confirmação aberta quando a RPC falha", async () => {
    const save = vi.fn(async () => { throw new Error("Apenas administradores podem conceder tarefas."); });
    const service = makeService({ save });
    const view = mountPanel({ service });
    root = view.root;
    await settle();

    act(() => findTaskCheckbox(view.container, "Resolver alerta").click());
    clickButton(view.container, "Revisar alterações");
    clickButton(view.container, "Confirmar e salvar");
    await settle();

    expect(view.container.textContent).toContain("Apenas administradores podem conceder tarefas.");
    expect(view.container.textContent).toContain("Confirmar grants de tarefas");
    expect(findTaskCheckbox(view.container, "Resolver alerta").checked).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("explica a ausência de atribuições de Compras e não carrega grants de outro módulo", async () => {
    const service = makeService();
    const otherAssignment = { ...assignment, moduleIds: ["biblioteca"] };
    const view = mountPanel({ assignments: [otherAssignment], service });
    root = view.root;
    await settle();

    expect(view.container.textContent).toContain("Nenhuma atribuição ativa vinculada ao módulo");
    expect(service.loadAssignmentGrants).not.toHaveBeenCalled();
  });

  it("apresenta estado vazio quando o catálogo ativo de Compras não contém tarefas", async () => {
    const service = makeService({ loadCatalog: vi.fn(async () => []), loadAssignmentGrants: vi.fn(async () => []) });
    const view = mountPanel({ service });
    root = view.root;
    await settle();

    expect(view.container.textContent).toContain("O catálogo não possui tarefas para este módulo");
    expect(view.container.textContent).toContain("0 de 0 tarefa(s) ativa(s) selecionada(s)");
    const reviewButton = [...view.container.querySelectorAll("button")].find((button) => button.textContent?.includes("Revisar alterações"));
    expect(reviewButton?.disabled).toBe(true);
  });

  it("distingue grant vencido encerrado de grant vencido reativado explicitamente", async () => {
    const expiredGrant: AssignmentTaskGrant = {
      task_id: "compras.alertas.resolver",
      active: true,
      valid_from: "2026-11-01",
      valid_until: "2026-12-01",
    };
    const service = makeService({ loadAssignmentGrants: vi.fn(async () => [expiredGrant]) });
    const view = mountPanel({ service });
    root = view.root;
    await settle();

    expect(findTaskCheckbox(view.container, "Resolver alerta").checked).toBe(false);
    act(() => findTaskCheckbox(view.container, "Resolver alerta").click());
    clickButton(view.container, "Revisar alterações");

    expect(view.container.textContent).toContain("Grants expirados/inativos para encerrar: 0");
    expect(view.container.textContent).toContain("remove a data final dos grants selecionados");
  });
});
