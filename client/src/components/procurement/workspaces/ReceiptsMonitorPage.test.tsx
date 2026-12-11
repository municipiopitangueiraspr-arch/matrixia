// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";
import { ReceiptsMonitorPage } from "./ReceiptsMonitorPage";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const emptyData: AtasWorkspaceData = {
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

describe("monitor de recebimentos da Central", () => {
  it("exibe apenas consulta e atualização, sem ação de registrar entrada", () => {
    const onRefresh = vi.fn();
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(<ReceiptsMonitorPage data={emptyData} busy={false} onRefresh={onRefresh} />);
    });

    expect(container.textContent).toContain("Esta tela não registra entrada nem altera estoque");
    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelector("button")?.textContent).toContain("Atualizar registros");
    expect(container.textContent).not.toContain("Registrar entrega");
    expect(container.querySelector("form")).toBeNull();

    act(() => root.unmount());
  });
});
