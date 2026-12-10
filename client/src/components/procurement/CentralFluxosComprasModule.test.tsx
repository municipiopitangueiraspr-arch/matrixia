// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";

const workspace: AtasWorkspaceData = {
  atas: [],
  fornecedores: [],
  orgaos: [],
  itens: [],
  pedidos: [],
  itensPedidos: [],
  atasOrgaos: [],
  historico: [],
  unidades: [],
  reservas: [],
  entregas: [],
  entregasItens: [],
  eventos: [],
  ocorrencias: [],
  consumos: [],
  documentos: [],
  importacoes: [],
  estornos: [],
};

vi.mock("@/lib/atas", async () => {
  const actual = await vi.importActual<typeof import("@/lib/atas")>("@/lib/atas");
  return { ...actual, loadAtasWorkspace: vi.fn(async () => workspace) };
});

import { CentralFluxosComprasModule } from "./CentralFluxosComprasModule";
import { procurementNav } from "./central/CentralSidebar";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const user = {
  id: "u1",
  email: "ana@semed.pitangueiras.pr.gov.br",
  user_metadata: { full_name: "Ana Souza" },
} as unknown as React.ComponentProps<typeof CentralFluxosComprasModule>["user"];

async function settle(ms = 0) {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
}

function buttonByText(container: HTMLElement, text: string) {
  const target = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    element => element.textContent?.includes(text)
  );
  if (!target) throw new Error(`Botão com texto "${text}" não encontrado`);
  return target;
}

describe("entrada da Central de Compras", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    window.sessionStorage.clear();
    document.body.innerHTML = "";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    container = null;
  });

  function render(
    props: Partial<React.ComponentProps<typeof CentralFluxosComprasModule>> = {}
  ) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <CentralFluxosComprasModule
          user={user}
          onBack={vi.fn()}
          onLogout={vi.fn()}
          {...props}
        />
      );
    });
    return container;
  }

  it("abre na Mesa de trabalho, não na Visão geral", async () => {
    const rendered = render();
    await settle(30);

    expect(rendered.textContent).toContain("Escolha a tarefa que você quer concluir");
    expect(rendered.textContent).toContain("Saldos críticos");
    expect(rendered.textContent).not.toContain("Fluxos de compras e execução");
    expect(procurementNav[0]).toMatchObject({ id: "balcao", label: "Mesa de trabalho" });
  });

  it("trata uma entrada antiga em 'inicio' como Mesa de trabalho", async () => {
    const rendered = render({ initialScreen: "inicio" });
    await settle(30);

    expect(rendered.textContent).toContain("Escolha a tarefa que você quer concluir");
    expect(rendered.textContent).not.toContain("Fluxos de compras e execução");
  });

  it("mantém a Visão geral acessível pela navegação de retaguarda", async () => {
    const rendered = render();
    await settle(30);

    act(() => {
      buttonByText(rendered, "Visão geral").click();
    });
    await settle();

    expect(rendered.textContent).toContain("Fluxos de compras e execução");
    expect(rendered.textContent).not.toContain(
      "Escolha a tarefa que você quer concluir"
    );
  });
});
