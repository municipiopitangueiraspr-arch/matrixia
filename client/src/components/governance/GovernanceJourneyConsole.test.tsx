// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGovernanceJourney } from "@/lib/governanceJourneys";
import type { GovernanceTask } from "@/lib/governanceTasks";
import { GovernanceJourneyConsole } from "./GovernanceJourneyConsole";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const modules = [
  { id: "compras", label: "Gestão de Saldos, Pedidos e Entregas", is_ready: true },
  { id: "biblioteca", label: "Gestão da Biblioteca Municipal", is_ready: true },
];
const roles = [{ id: "operador", label: "Operador", is_active: true }];
const units = [{ id: "administracao", label: "Secretaria de Administração e Finanças", is_active: true }];
const tasks: GovernanceTask[] = [
  { id: "compras.alertas.consultar", module_id: "compras", code: "compras.alertas.consultar", label: "Consultar fila de alertas", description: "Consultar alertas de Compras.", status: "ATIVA", risk: "BAIXO" },
  { id: "compras.pedidos.aprovar", module_id: "compras", code: "compras.pedidos.aprovar", label: "Aprovar pedido", description: "Aprovar um pedido.", status: "ATIVA", risk: "ALTO" },
  { id: "biblioteca.livros.consultar", module_id: "biblioteca", code: "biblioteca.livros.consultar", label: "Consultar livros", description: "Consultar o catálogo.", status: "ATIVA", risk: "BAIXO" },
];

function mountConsole(props: Partial<React.ComponentProps<typeof GovernanceJourneyConsole>> = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onUpdate = vi.fn();
  const onInvite = vi.fn(async () => true);
  const onSaveAssignment = vi.fn(async () => true);
  const onReviewInvite = vi.fn(async () => true);
  const onCancel = vi.fn();
  const onOpenBackoffice = vi.fn();
  const journey = props.journey || createGovernanceJourney("invite-user");
  act(() => root.render(<GovernanceJourneyConsole
    journey={journey}
    users={[]}
    roles={roles}
    units={units}
    modules={modules}
    tasks={tasks}
    catalogReady
    catalogError=""
    invites={[]}
    onUpdate={onUpdate}
    onCancel={onCancel}
    onInvite={onInvite}
    onReviewInvite={onReviewInvite}
    onSaveAssignment={onSaveAssignment}
    onOpenBackoffice={onOpenBackoffice}
    {...props}
  />));
  return { root, container, onUpdate, onInvite, onSaveAssignment, onReviewInvite, onCancel, onOpenBackoffice };
}

function clickButton(container: HTMLElement, text: string) {
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`Botão "${text}" não encontrado`);
  act(() => button.click());
}

function controlFor(container: HTMLElement, labelText: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const label = [...container.querySelectorAll("label")].find((item) => item.textContent?.includes(labelText));
  const control = label?.querySelector("input, select, textarea");
  if (!control) throw new Error(`Campo "${labelText}" não encontrado`);
  return control as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}

function setValue(container: HTMLElement, labelText: string, value: string) {
  const control = controlFor(container, labelText);
  act(() => {
    const prototype = control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    setter?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function toggleCheckbox(container: HTMLElement, labelText: string) {
  const checkbox = controlFor(container, labelText);
  if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== "checkbox") throw new Error(`Checkbox "${labelText}" não encontrado`);
  act(() => checkbox.click());
}

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

describe("integração do módulo Compras aos fluxos gerais assistidos", () => {
  let root: Root | null = null;

  beforeEach(() => { document.body.innerHTML = ""; });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
  });

  it("inclui tarefas do módulo Compras no convite geral e envia os IDs escolhidos", async () => {
    const view = mountConsole();
    root = view.root;

    setValue(view.container, "Nome completo", "Ana Souza");
    setValue(view.container, "E-mail institucional", "ana@example.test");
    clickButton(view.container, "Continuar");

    setValue(view.container, "Papel", "operador");
    setValue(view.container, "Unidade", "administracao");
    toggleCheckbox(view.container, "Gestão de Saldos, Pedidos e Entregas");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.container.textContent).toContain("Aprovar pedido");
    clickButton(view.container, "Marcar todas as tarefas ativas");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", true);
    expect(controlFor(view.container, "Aprovar pedido")).toHaveProperty("checked", true);

    clickButton(view.container, "Revisar");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.container.textContent).toContain("Aprovar pedido");
    clickButton(view.container, "Voltar");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", true);
    expect(controlFor(view.container, "Aprovar pedido")).toHaveProperty("checked", true);
    clickButton(view.container, "Revisar");
    clickButton(view.container, "Continuar");
    expect(view.container.textContent).toContain("2 tarefa(s)");
    clickButton(view.container, "Enviar convite");
    await settle();

    expect(view.onInvite).toHaveBeenCalledWith(expect.objectContaining({
      module_ids: ["compras"],
      task_ids: ["compras.alertas.consultar", "compras.pedidos.aprovar"],
    }));
  });

  it("bloqueia o avanço quando o catálogo de módulos/tarefas falha ao carregar", () => {
    const view = mountConsole({ catalogReady: false, catalogError: "Falha ao consultar o catálogo." });
    root = view.root;
    setValue(view.container, "Nome completo", "Ana Souza");
    setValue(view.container, "E-mail institucional", "ana@example.test");
    clickButton(view.container, "Continuar");
    setValue(view.container, "Papel", "operador");
    setValue(view.container, "Unidade", "administracao");
    toggleCheckbox(view.container, "Gestão de Saldos, Pedidos e Entregas");
    expect(view.container.textContent).toContain("Falha ao consultar o catálogo.");
    const reviewButton = [...view.container.querySelectorAll("button")].find((button) => button.textContent?.includes("Revisar"));
    expect(reviewButton).toHaveProperty("disabled", true);
    expect(view.onInvite).not.toHaveBeenCalled();
  });

  it("preserva grants existentes e permite adicionar tarefas de Compras na atribuição geral", async () => {
    const journey = createGovernanceJourney("manage-assignment");
    const view = mountConsole({
      journey,
      users: [{
        user_id: 42,
        name: "Ana Souza",
        email: "ana@example.test",
        ativo: true,
        assignments: [{
          id: "assignment-42",
          role_id: "operador",
          org_unit_id: "administracao",
          module_ids: ["compras"],
          task_ids: ["compras.alertas.consultar"],
        }],
      }],
    });
    root = view.root;

    clickButton(view.container, "ana@example.test");
    clickButton(view.container, "Definir atribuição");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", true);
    toggleCheckbox(view.container, "Aprovar pedido");
    setValue(view.container, "Justificativa", "Atribuição operacional de Compras.");
    clickButton(view.container, "Revisar");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.container.textContent).toContain("Aprovar pedido");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Gravar atribuição");
    await settle();

    expect(view.onSaveAssignment).toHaveBeenCalledWith(expect.objectContaining({
      id: "assignment-42",
      module_ids: ["compras"],
      task_ids: ["compras.alertas.consultar", "compras.pedidos.aprovar"],
    }));
  });
});
