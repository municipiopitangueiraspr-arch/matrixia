// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";
import { ProcurementRegistrationPage } from "./ProcurementRegistrationPage";
import { callAtaRpc, callAtaRpcWithRetry } from "@/lib/atasOperations";

const { rpc, retryRpc, upload } = vi.hoisted(() => ({
  rpc: vi.fn(),
  retryRpc: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/lib/atasOperations", () => ({
  callAtaRpc: rpc,
  callAtaRpcWithRetry: retryRpc,
  uploadPurchaseDocument: upload,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const baseData: AtasWorkspaceData = {
  atas: [],
  fornecedores: [{ id: 1, razao_social: "Fornecedor Local", nome_fantasia: null, cnpj: "00.000.000/0001-00" }],
  orgaos: [{ id: 2, nome: "Secretaria de Educação", sigla: "SEMED" }],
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

function renderPage(data: AtasWorkspaceData = baseData) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onFeedback = vi.fn();
  const onRefresh = vi.fn();
  act(() => {
    root.render(
      <ProcurementRegistrationPage
        data={data}
        busy={false}
        onRefresh={onRefresh}
        onFeedback={onFeedback}
      />
    );
  });
  return { container, root, onFeedback, onRefresh };
}

function buttonByText(container: HTMLElement, text: string) {
  const button = [...container.querySelectorAll<HTMLButtonElement>("button")]
    .find(candidate => candidate.textContent?.includes(text));
  if (!button) throw new Error(`Botão não encontrado: ${text}`);
  return button;
}

function clickByText(container: HTMLElement, text: string) {
  act(() => buttonByText(container, text).click());
}

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

let root: Root | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = "";
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe("cadastro assistido de Ata", () => {
  it("cria staging a partir de JSON e não grava uma Ata oficial diretamente", async () => {
    retryRpc.mockResolvedValueOnce("staging-1");
    const rendered = renderPage();
    root = rendered.root;
    const file = new File(["{}"], "ata.json", { type: "application/json" });
    Object.defineProperty(file, "text", {
      value: async () => JSON.stringify({
        $schema_version: "1.0",
        metadata: { data_extracao: "2026-10-01" },
        cabecalho: {
          numero_ata: "ARP-01/2026",
          objeto: "Materiais de expediente",
          vigencia_inicio: "2026-01-01",
          vigencia_fim: "2026-12-31",
        },
        fornecedor: { razao_social: "Fornecedor origem", cnpj: "00.000.000/0001-00" },
        itens: [{
          numero: "1",
          descricao: "Papel A4",
          unidade_medida: "RESMA",
          quantidade_contratada: 10,
          valor_unitario: 20,
          quantidade_saldo: 8,
          quantidade_executada: 2,
        }],
      }),
    });
    const input = rendered.container.querySelector<HTMLInputElement>('input[accept="application/json,.json"]');
    expect(input).not.toBeNull();
    await act(async () => {
      Object.defineProperty(input!, "files", { configurable: true, value: [file] });
      input!.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });

    const selects = rendered.container.querySelectorAll("select");
    act(() => {
      const supplierSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      supplierSetter?.call(selects[2], "1");
      selects[2].dispatchEvent(new Event("change", { bubbles: true }));
      supplierSetter?.call(selects[3], "2");
      selects[3].dispatchEvent(new Event("change", { bubbles: true }));
    });
    clickByText(rendered.container, "Criar rascunho para revisão");
    await settle();

    expect(retryRpc).toHaveBeenCalledWith(
      "compras_criar_rascunho_nova_ata",
      expect.objectContaining({
        p_modo: "JSON",
        p_source_file_name: "ata.json",
        p_source_json: expect.objectContaining({ $schema_version: "1.0" }),
      })
    );
    expect(rpc).not.toHaveBeenCalledWith("compras_criar_ata_com_itens", expect.anything());
    expect(rendered.onFeedback).toHaveBeenCalledWith(
      expect.stringContaining("Rascunho criado em staging"),
    );
  });

  it("mostra a confirmação e só chama publicação após ação explícita", async () => {
    const stagedData: AtasWorkspaceData = {
      ...baseData,
      importacoes: [{
        id: "stage-2",
        municipio_id: "municipio-1",
        documento_id: null,
        ata_id: null,
        modo: "MANUAL",
        status: "VALIDADO",
        dados: { numero_ata: "ARP-02/2026", objeto: "Materiais", fornecedor_id: 1, orgao_responsavel_id: 2 },
        itens: [{ item_numero: "1", descricao: "Papel", unidade_medida: "RESMA", quantidade_contratada: 10 }],
        pendencias: [],
        source_json: null,
        source_file_name: null,
        criado_por: 7,
        revisado_por: 7,
        created_at: "2026-12-10T00:00:00Z",
        updated_at: "2026-12-10T00:00:00Z",
        revisado_em: "2026-12-10T00:00:00Z",
      }],
    };
    rpc.mockResolvedValueOnce({ ok: true, conflitos: [] });
    retryRpc.mockResolvedValueOnce({ ok: true, ata_id: 12 });
    const rendered = renderPage(stagedData);
    root = rendered.root;

    clickByText(rendered.container, "Analisar e publicar");
    await settle();
    expect(rendered.container.textContent).toContain("Confirmação de publicação");
    expect(retryRpc).not.toHaveBeenCalled();

    clickByText(rendered.container, "Confirmar publicação");
    await settle();
    expect(retryRpc).toHaveBeenCalledWith(
      "compras_publicar_ata_importacao",
      expect.objectContaining({ p_importacao_id: "stage-2", p_confirmar: true }),
    );
  });
});
