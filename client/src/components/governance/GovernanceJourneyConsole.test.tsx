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
  const onSaveAssignment = vi.fn(async () => ({ ok: true, assignmentId: "assignment-saved" }));
  const onReviewInvite = vi.fn(async () => true);
  const onCreateUnit = vi.fn(async (data: { name: string; code: string; unit_type: string; parent_id: string }) => ({ id: "unidade-nova", label: data.name, is_active: true }));
  const onSetUserActive = vi.fn(async () => true);
  const onManageAssignments = vi.fn();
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
    scopes={[]}
    catalogReady
    catalogError=""
    invites={[]}
    onUpdate={onUpdate}
    onCancel={onCancel}
    onInvite={onInvite}
    onReviewInvite={onReviewInvite}
    onSaveAssignment={onSaveAssignment}
    onCreateUnit={onCreateUnit}
    onSetUserActive={onSetUserActive}
    onManageAssignments={onManageAssignments}
    onOpenBackoffice={onOpenBackoffice}
    {...props}
  />));
  return { root, container, onUpdate, onInvite, onSaveAssignment, onReviewInvite, onCreateUnit, onSetUserActive, onManageAssignments, onCancel, onOpenBackoffice };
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

  it("seleciona senha provisória sem coletar ou persistir a senha na jornada",async()=>{
    const view=mountConsole();root=view.root;
    setValue(view.container,"Nome completo","Ana Souza");
    setValue(view.container,"E-mail institucional","ana@example.test");
    setValue(view.container,"Como a pessoa receberá o acesso?","TEMPORARIA");
    clickButton(view.container,"Continuar");
    setValue(view.container,"Papel","operador");
    setValue(view.container,"Unidade","administracao");
    toggleCheckbox(view.container,"Gestão de Saldos, Pedidos e Entregas");
    clickButton(view.container,"Revisar");
    clickButton(view.container,"Continuar");
    expect(view.container.textContent).toContain("exibir senha provisória uma única vez");
    clickButton(view.container,"Criar usuário");
    await settle();
    expect(view.onInvite).toHaveBeenCalledWith(expect.objectContaining({creation_mode:"TEMPORARIA",email:"ana@example.test"}));
    expect(view.onInvite).toHaveBeenCalledWith(expect.not.objectContaining({password:expect.anything()}));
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

  it("preserva grants existentes e envia as datas e o estado editados na atribuição geral", async () => {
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
          valid_from: "2026-01-01",
          valid_until: "2026-12-31",
          active: true,
        }],
      }],
    });
    root = view.root;

    clickButton(view.container, "ana@example.test");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Definir lotação e papel");
    clickButton(view.container, "Escolher módulos");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", true);
    toggleCheckbox(view.container, "Aprovar pedido");
    clickButton(view.container, "Definir vigência");
    expect(controlFor(view.container, "Início da vigência")).toHaveProperty("value", "2026-01-01");
    expect(controlFor(view.container, "Fim da vigência")).toHaveProperty("value", "2026-12-31");
    setValue(view.container, "Justificativa", "Atribuição operacional de Compras.");
    clickButton(view.container, "Revisar alterações");
    expect(view.container.textContent).toContain("Consultar fila de alertas → Consultar fila de alertas, Aprovar pedido");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.container.textContent).toContain("Aprovar pedido");
    clickButton(view.container, "Continuar para confirmação");
    expect(view.container.textContent).toContain("Confirmar e salvar alterações");
    clickButton(view.container, "Confirmar e salvar alterações");
    await settle();

    expect(view.onSaveAssignment).toHaveBeenCalledWith(expect.objectContaining({
      id: "assignment-42",
      module_ids: ["compras"],
      task_ids: ["compras.alertas.consultar", "compras.pedidos.aprovar"],
      active: true,
      valid_from: "2026-01-01",
      valid_until: "2026-12-31",
      justification: "Atribuição operacional de Compras.",
    }));
  });

  it("cria nova atribuição e preserva o contexto quando o salvamento falha", async () => {
    const journey = createGovernanceJourney("manage-assignment");
    const saveAttempt = vi.fn(async () => ({ ok: false }));
    const view = mountConsole({
      journey,
      users: [{ user_id: 7, name: "João Lima", email: "joao@example.test", ativo: true, assignments: [] }],
      onSaveAssignment: saveAttempt,
    });
    root = view.root;

    clickButton(view.container, "joao@example.test");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Definir lotação e papel");
    setValue(view.container, "Papel organizacional", "operador");
    setValue(view.container, "Secretaria, departamento ou unidade", "administracao");
    clickButton(view.container, "Escolher módulos");
    toggleCheckbox(view.container, "Gestão de Saldos, Pedidos e Entregas");
    toggleCheckbox(view.container, "Consultar fila de alertas");
    clickButton(view.container, "Definir vigência");
    setValue(view.container, "Início da vigência", "2026-12-17");
    setValue(view.container, "Fim da vigência", "2027-12-17");
    toggleCheckbox(view.container, "Atribuição ativa");
    setValue(view.container, "Justificativa administrativa", "Atribuição de teste operacional.");
    clickButton(view.container, "Revisar alterações");
    expect(view.container.textContent).toContain("Sem atribuição → Operador");
    expect(view.container.textContent).toContain("Sem atribuição anterior → Inativa · 2026-12-17 até 2027-12-17");
    clickButton(view.container, "Continuar para confirmação");
    expect(view.container.textContent).toContain("Papel e lotação");
    expect(view.container.textContent).toContain("Operador · Secretaria de Administração e Finanças");
    expect(view.container.textContent).toContain("Gestão de Saldos, Pedidos e Entregas");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    clickButton(view.container, "Confirmar e criar atribuição");
    await settle();

    expect(view.container.textContent).toContain("Confirmação explícita da alteração");
    clickButton(view.container, "Voltar");
    clickButton(view.container, "Voltar");
    expect(controlFor(view.container, "Justificativa administrativa")).toHaveProperty("value", "Atribuição de teste operacional.");
    expect(saveAttempt).toHaveBeenCalledWith(expect.objectContaining({
      id: "",
      user_id: "7",
      role_id: "operador",
      org_unit_id: "administracao",
      module_ids: ["compras"],
      task_ids: ["compras.alertas.consultar"],
      active: false,
      valid_from: "2026-12-17",
      valid_until: "2027-12-17",
      justification: "Atribuição de teste operacional.",
    }));
  });

  it("cria uma unidade na etapa organizacional e mantém pessoa e papel selecionados", async () => {
    const journey = createGovernanceJourney("manage-assignment");
    const view = mountConsole({ journey, users: [{ user_id: 8, name: "Maria Reis", email: "maria@example.test", ativo: true, assignments: [] }] });
    root = view.root;

    clickButton(view.container, "maria@example.test");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Definir lotação e papel");
    setValue(view.container, "Papel organizacional", "operador");
    clickButton(view.container, "Criar sem sair da jornada");
    setValue(view.container, "Nome da unidade", "Secretaria de Teste");
    setValue(view.container, "Código da unidade", "STESTE");
    expect(view.onUpdate).toHaveBeenCalledWith(expect.objectContaining({
      collectedData: expect.objectContaining({ inlineUnitOpen: true, inlineUnit: expect.objectContaining({ name: "Secretaria de Teste", code: "STESTE" }) }),
    }));
    clickButton(view.container, "Revisar criação da unidade");
    expect(view.container.textContent).toContain("Se a atribuição falhar depois, a unidade continuará cadastrada.");
    expect(view.onCreateUnit).not.toHaveBeenCalled();
    clickButton(view.container, "Confirmar e criar unidade");
    await settle();

    expect(view.onCreateUnit).toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String), name: "Secretaria de Teste", code: "STESTE", unit_type: "SECRETARIA", parent_id: "" }));
    expect(controlFor(view.container, "Secretaria, departamento ou unidade")).toHaveProperty("value", "unidade-nova");
    expect(controlFor(view.container, "Papel organizacional")).toHaveProperty("value", "operador");
    clickButton(view.container, "Escolher módulos");
    expect(view.container.textContent).toContain("Quais módulos, tarefas e áreas serão concedidos?");
    expect(view.onUpdate).toHaveBeenCalledWith(expect.objectContaining({
      collectedData: expect.objectContaining({ roleId: "operador", unitId: "unidade-nova", createdInlineUnitId: "unidade-nova" }),
    }));
  });

  it("marca todas as tarefas ativas dos módulos escolhidos e permite desmarcá-las globalmente", () => {
    const view = mountConsole();
    root = view.root;

    setValue(view.container, "Nome completo", "Ana Souza");
    setValue(view.container, "E-mail institucional", "ana@example.test");
    clickButton(view.container, "Continuar");
    setValue(view.container, "Papel", "operador");
    setValue(view.container, "Unidade", "administracao");
    toggleCheckbox(view.container, "Gestão de Saldos, Pedidos e Entregas");
    toggleCheckbox(view.container, "Gestão da Biblioteca Municipal");

    clickButton(view.container, "Marcar todas as tarefas ativas dos módulos");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", true);
    expect(controlFor(view.container, "Aprovar pedido")).toHaveProperty("checked", true);
    expect(controlFor(view.container, "Consultar livros")).toHaveProperty("checked", true);
    clickButton(view.container, "Desmarcar todas as tarefas ativas dos módulos");
    expect(controlFor(view.container, "Consultar fila de alertas")).toHaveProperty("checked", false);
    expect(controlFor(view.container, "Aprovar pedido")).toHaveProperty("checked", false);
    expect(controlFor(view.container, "Consultar livros")).toHaveProperty("checked", false);
  });

  it("carrega escopos, permite adicionar/remover e exibe a diferença antes de confirmar", async () => {
    const view = mountConsole({
      journey: createGovernanceJourney("manage-assignment"),
      users: [{ user_id: 42, name: "Ana Souza", email: "ana@example.test", ativo: true, assignments: [{ id: "assignment-42", role_id: "operador", org_unit_id: "administracao", module_ids: ["compras"], task_ids: [], active: true, valid_from: "2026-01-01" }] }],
      scopes: [
        { assignment_id: "assignment-42", scope_type: "ORG_UNIT", scope_key: "unidade-antiga" },
        { assignment_id: "assignment-42", scope_type: "SECRETARIAT", scope_key: "secretaria-removida" },
      ],
    });
    root = view.root;

    clickButton(view.container, "ana@example.test");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Definir lotação e papel");
    clickButton(view.container, "Escolher módulos");
    expect(view.container.textContent).toContain("ORG_UNIT · unidade-antiga");
    clickButton(view.container, "Remover da proposta");
    clickButton(view.container, "Remover da proposta");
    setValue(view.container, "Tipo de escopo", "MODULE");
    setValue(view.container, "Chave do escopo", "biblioteca");
    clickButton(view.container, "Adicionar escopo");
    clickButton(view.container, "Definir vigência");
    setValue(view.container, "Justificativa administrativa", "Delimitar atuação da biblioteca.");
    clickButton(view.container, "Revisar alterações");
    expect(view.container.textContent).toContain("ORG_UNIT: unidade-antiga; SECRETARIAT: secretaria-removida → MODULE: biblioteca");
    clickButton(view.container, "Continuar para confirmação");
    expect(view.container.textContent).toContain("Escopos propostos");
    expect(view.container.textContent).toContain("MODULE: biblioteca");
    expect(view.container.textContent).toContain("RPC protegida separada");
    clickButton(view.container, "Confirmar e salvar alterações");
    await settle();

    expect(view.onSaveAssignment).toHaveBeenCalledWith(expect.objectContaining({
      id: "assignment-42",
      scopes: [{ scope_type: "MODULE", scope_key: "biblioteca" }],
      assignmentAlreadySaved: false,
    }));
  });


  it("revisa o estado e as atribuições vinculadas antes de inativar e permite manter vínculos depois", async () => {
    const view = mountConsole({
      journey: createGovernanceJourney("manage-user-state"),
      users: [{ user_id: 42, name: "Ana Souza", email: "ana@example.test", ativo: true, assignments: [
        { id: "assignment-42", role_id: "operador", role_label: "Operador", org_unit_id: "administracao", org_unit_name: "Secretaria de Administração e Finanças", module_ids: ["compras"], task_ids: ["compras.alertas.consultar"], active: true, valid_from: "2026-01-01", valid_until: "2026-12-31" },
        { id: "assignment-43", role_id: "operador", org_unit_id: "administracao", module_ids: ["biblioteca"], active: false },
      ] }],
    });
    root = view.root;

    clickButton(view.container, "ana@example.test");
    clickButton(view.container, "Conferir atribuições");
    expect(view.container.textContent).toContain("Atribuição ativa");
    expect(view.container.textContent).toContain("Atribuição inativa");
    clickButton(view.container, "Revisar mudança de estado");
    expect(view.container.textContent).toContain("2 registro(s); 1 atualmente ativo(s) e 1 inativo(s)");
    clickButton(view.container, "Continuar para confirmação");
    expect(view.container.textContent).toContain("Confirmar e inativar usuário");
    expect(view.onSetUserActive).not.toHaveBeenCalled();
    clickButton(view.container, "Confirmar e inativar usuário");
    await settle();

    expect(view.onSetUserActive).toHaveBeenCalledTimes(1);
    expect(view.onSetUserActive).toHaveBeenCalledWith({ user_id: 42, active: false });
    expect(view.container.textContent).toContain("Estado atualizado pelo servidor");
    clickButton(view.container, "Manter atribuições");
    expect(view.onManageAssignments).toHaveBeenCalledWith(42);
  });

  it("reativa uma conta inativa somente depois da revisão e confirmação explícita", async () => {
    const view = mountConsole({
      journey: createGovernanceJourney("manage-user-state"),
      users: [{ user_id: 43, name: "Bruna Lima", email: "bruna@example.test", ativo: false, assignments: [{ id: "assignment-43", role_id: "operador", role_label: "Operador", org_unit_name: "Administração", module_ids: ["compras"], active: false, valid_from: "2026-01-01" }] }],
    });
    root = view.root;

    clickButton(view.container, "bruna@example.test");
    clickButton(view.container, "Conferir atribuições");
    expect(view.container.textContent).toContain("A conta está inativa");
    clickButton(view.container, "Revisar mudança de estado");
    clickButton(view.container, "Continuar para confirmação");
    expect(view.container.textContent).toContain("Confirmar e reativar usuário");
    expect(view.onSetUserActive).not.toHaveBeenCalled();
    clickButton(view.container, "Confirmar e reativar usuário");
    await settle();

    expect(view.onSetUserActive).toHaveBeenCalledWith({ user_id: 43, active: true });
    expect(view.container.textContent).toContain("Estado atualizado pelo servidor");
  });

  it("retoma a confirmação serializada e não informa sucesso quando a alteração falha", async () => {
    const journey = createGovernanceJourney("manage-user-state");
    journey.step = "console_3";
    journey.selectedIds = { users: ["44"] };
    journey.collectedData = { consoleStep: 3 };
    const onSetUserActive = vi.fn(async () => false);
    const view = mountConsole({ journey, users: [{ user_id: 44, name: "Erro Teste", email: "erro@example.test", ativo: true, assignments: [] }], onSetUserActive });
    root = view.root;

    expect(view.container.textContent).toContain("Confirmação explícita");
    expect(view.container.textContent).toContain("Confirmar e inativar usuário");
    clickButton(view.container, "Confirmar e inativar usuário");
    await settle();
    expect(onSetUserActive).toHaveBeenCalledWith({ user_id: 44, active: false });
    expect(view.container.textContent).not.toContain("Estado atualizado pelo servidor");
  });

  it("cancela a jornada de estado sem chamar a operação server-side", () => {
    const view = mountConsole({ journey: createGovernanceJourney("manage-user-state"), users: [{ user_id: 45, name: "Cancelamento Teste", email: "cancelamento@example.test", ativo: true, assignments: [] }] });
    root = view.root;
    const cancel = view.container.querySelector('[aria-label="Cancelar jornada"]');
    expect(cancel).not.toBeNull();
    act(() => (cancel as HTMLButtonElement).click());
    expect(view.onCancel).toHaveBeenCalledTimes(1);
    expect(view.onSetUserActive).not.toHaveBeenCalled();
  });

  it("permite selecionar conta inativa para manter atribuição existente e bloqueia nova atribuição", () => {
    const view = mountConsole({
      journey: createGovernanceJourney("manage-assignment"),
      users: [{ user_id: 51, name: "Paulo Reis", email: "paulo@example.test", ativo: false, assignments: [
        { id: "assignment-51", role_id: "operador", org_unit_id: "administracao", module_ids: ["compras"], task_ids: [], active: false, valid_from: "2026-01-01" },
      ] }],
    });
    root = view.root;

    clickButton(view.container, "paulo@example.test");
    clickButton(view.container, "Continuar");
    expect(view.container.textContent).toContain("A conta inativa");
    const newAssignment = [...view.container.querySelectorAll("button")].find((button) => button.textContent?.includes("Criar nova atribuição"));
    expect(newAssignment).toHaveProperty("disabled", true);
    clickButton(view.container, "Inativa · 2026-01-01");
    clickButton(view.container, "Definir lotação e papel");
    clickButton(view.container, "Escolher módulos");
    clickButton(view.container, "Definir vigência");
    expect(view.container.textContent).toContain("A conta está inativa.");
  });

  it("preserva o UUID após falha parcial e retry tenta sincronizar sem recriar a atribuição", async () => {
    const saveAttempt = vi.fn()
      .mockResolvedValueOnce({ ok: false, partial: true, assignmentId: "assignment-created" })
      .mockResolvedValueOnce({ ok: true, assignmentId: "assignment-created" });
    const view = mountConsole({
      journey: createGovernanceJourney("manage-assignment"),
      users: [{ user_id: 7, name: "João Lima", email: "joao@example.test", ativo: true, assignments: [] }],
      onSaveAssignment: saveAttempt,
    });
    root = view.root;

    clickButton(view.container, "joao@example.test");
    clickButton(view.container, "Continuar");
    clickButton(view.container, "Definir lotação e papel");
    setValue(view.container, "Papel organizacional", "operador");
    setValue(view.container, "Secretaria, departamento ou unidade", "administracao");
    clickButton(view.container, "Escolher módulos");
    toggleCheckbox(view.container, "Gestão de Saldos, Pedidos e Entregas");
    setValue(view.container, "Chave do escopo", "compras");
    clickButton(view.container, "Adicionar escopo");
    clickButton(view.container, "Definir vigência");
    setValue(view.container, "Início da vigência", "2026-12-17");
    setValue(view.container, "Justificativa administrativa", "Configuração de escopo operacional.");
    clickButton(view.container, "Revisar alterações");
    clickButton(view.container, "Continuar para confirmação");
    clickButton(view.container, "Confirmar e criar atribuição");
    await settle();

    expect(view.onUpdate).toHaveBeenCalledWith(expect.objectContaining({
      collectedData: expect.objectContaining({ savedAssignmentId: "assignment-created" }),
    }));
    clickButton(view.container, "Tentar novamente a sincronização");
    await settle();
    expect(saveAttempt).toHaveBeenCalledTimes(2);
    expect(saveAttempt).toHaveBeenLastCalledWith(expect.objectContaining({
      id: "assignment-created",
      scopes: [{ scope_type: "ORG_UNIT", scope_key: "compras" }],
      assignmentAlreadySaved: true,
    }));
  });

  it("retoma a jornada de atribuição a partir da revisão serializada", () => {
    const journey = createGovernanceJourney("manage-assignment");
    journey.step = "console_5";
    journey.selectedIds = { users: ["42"], assignments: ["assignment-42"] };
    journey.collectedData = {
      consoleStep: 5,
      roleId: "operador",
      unitId: "administracao",
      moduleIds: ["compras"],
      taskIds: ["compras.alertas.consultar"],
      validFrom: "2026-01-01",
      validUntil: "2026-12-31",
      assignmentActive: true,
      assignmentMode: "existing",
      justification: "Retomada de revisão operacional.",
    };
    const view = mountConsole({ journey, users: [{ user_id: 42, name: "Ana Souza", email: "ana@example.test", ativo: true, assignments: [{ id: "assignment-42", role_id: "operador", role_label: "Operador", org_unit_id: "administracao", org_unit_name: "Administração", module_ids: ["compras"], task_ids: ["compras.alertas.consultar"], active: true, valid_from: "2026-01-01", valid_until: "2026-12-31" }] }] });
    root = view.root;

    expect(view.container.textContent).toContain("Compare o estado atual com a alteração proposta");
    expect(view.container.textContent).toContain("Retomada de revisão operacional.");
    expect(view.container.textContent).toContain("Consultar fila de alertas");
    expect(view.onSaveAssignment).not.toHaveBeenCalled();
  });

  it("permite cancelar a jornada de atribuição sem chamar gravação", () => {
    const view = mountConsole({ journey: createGovernanceJourney("manage-assignment"), users: [{ user_id: 42, name: "Ana Souza", email: "ana@example.test", ativo: true, assignments: [] }] });
    root = view.root;
    const cancel = view.container.querySelector('[aria-label="Cancelar jornada"]');
    expect(cancel).not.toBeNull();
    act(() => (cancel as HTMLButtonElement).click());
    expect(view.onCancel).toHaveBeenCalledTimes(1);
    expect(view.onSaveAssignment).not.toHaveBeenCalled();
  });

  it("diagnostica conta inativa, exige confirmação e só então solicita reativação", async () => {
    const view = mountConsole({ journey: createGovernanceJourney("review-access"), users: [{ user_id: 42, name: "Ana Souza", email: "ana@example.test", ativo: false, assignments: [{ id: "assignment-42", role_id: "operador", role_label: "Operador", org_unit_name: "Administração", module_ids: ["compras"], task_ids: ["compras.alertas.consultar"], active: true, valid_from: "2026-01-01", valid_until: "2026-12-31" }] }] });
    root = view.root;
    clickButton(view.container, "ana@example.test");
    clickButton(view.container, "Analisar acesso");
    expect(view.container.textContent).toContain("Conta inativa");
    expect(view.container.textContent).toContain("Módulos: Gestão de Saldos");
    expect(view.container.textContent).toContain("Tarefas: Consultar fila de alertas");
    clickButton(view.container, "Ver próximo passo");
    clickButton(view.container, "Preparar reativação");
    expect(view.container.textContent).toContain("Confirmação explícita");
    expect(view.onSetUserActive).not.toHaveBeenCalled();
    clickButton(view.container, "Confirmar e reativar usuário");
    await settle();
    expect(view.onSetUserActive).toHaveBeenCalledWith({ user_id: 42, active: true });
    expect(view.container.textContent).toContain("Reativação concluída pelo servidor");
  });

  it("encaminha pessoa sem atribuições para a retaguarda sem declarar gravação", () => {
    const view = mountConsole({ journey: createGovernanceJourney("review-access"), users: [{ user_id: 7, name: "João Lima", email: "joao@example.test", ativo: true, assignments: [] }] });
    root = view.root;
    clickButton(view.container, "joao@example.test");
    clickButton(view.container, "Analisar acesso");
    expect(view.container.textContent).toContain("Nenhuma atribuição encontrada");
    clickButton(view.container, "Ver próximo passo");
    clickButton(view.container, "Configurar atribuição");
    expect(view.container.textContent).toContain("Nenhuma alteração será gravada");
    clickButton(view.container, "Abrir manutenção de atribuições");
    expect(view.onManageAssignments).toHaveBeenCalledWith(7);
  });

  it("retoma o diagnóstico no passo serializado e não informa sucesso quando a reativação falha", async () => {
    const journey = createGovernanceJourney("review-access");
    journey.collectedData = { ...journey.collectedData, consoleStep: 3, accessResolution: "reactivate" };
    journey.selectedIds = { ...journey.selectedIds, users: ["9"] };
    const onSetUserActive = vi.fn(async () => false);
    const view = mountConsole({ journey, users: [{ user_id: 9, name: "Falha Teste", email: "falha@example.test", ativo: false, assignments: [] }], onSetUserActive });
    root = view.root;
    expect(view.container.textContent).toContain("Confirmação explícita");
    clickButton(view.container, "Confirmar e reativar usuário");
    await settle();
    expect(view.container.textContent).not.toContain("Reativação concluída pelo servidor");
    expect(onSetUserActive).toHaveBeenCalledWith({ user_id: 9, active: true });
  });
});
