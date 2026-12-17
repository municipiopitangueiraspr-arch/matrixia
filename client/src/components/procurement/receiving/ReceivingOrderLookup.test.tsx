// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";
import { ReceivingOrderLookup } from "./ReceivingOrderLookup";

const { loadScalePage } = vi.hoisted(() => ({ loadScalePage: vi.fn() }));
vi.mock("@/lib/procurementScale", () => ({ loadScalePage }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data = {
  atas: [],
  fornecedores: [{ id: 7, razao_social: "Fornecedor Silva", nome_fantasia: "Silva", cnpj: "" }],
  orgaos: [], itens: [], itensPedidos: [], atasOrgaos: [], historico: [], unidades: [], reservas: [],
  entregas: [], entregasItens: [], eventos: [], ocorrencias: [], consumos: [], documentos: [], importacoes: [], estornos: [],
  pedidos: [],
} as unknown as AtasWorkspaceData;

const pedido = {
  id: 11,
  numero_pedido: "PED-11",
  ata_id: 1,
  fornecedor_id: 7,
  status: "APROVADO",
  status_aprovacao: "APROVADO",
  estado_fluxo: "APROVADO",
  prioridade: null,
  responsavel_id: null,
  correlacao_id: null,
  versao: 1,
  valor_total: 100,
  data_solicitacao: "2026-12-01",
  data_prevista_entrega: "2026-12-20",
  local_entrega: "Central do Almoxarifado",
  orgao_solicitante_id: null,
  unidade_organizacional_id: null,
  unidade_id: null,
  created_at: "2026-12-01T10:00:00Z",
};

describe("busca de pedidos para recebimento", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = "";
    root = null;
    loadScalePage.mockReset();
  });

  it("consulta o servidor por número/fornecedor/local e mostra o destino do pedido", async () => {
    loadScalePage.mockResolvedValue({ rows: [pedido], page: 1, pageSize: 8, total: 1, pageCount: 1, hasPrevious: false, hasNext: false });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<ReceivingOrderLookup data={data} onStartReceipt={vi.fn()} />));

    const input = container.querySelector<HTMLInputElement>("#receiving-order-search")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "Central do Almoxarifado");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      container.querySelector<HTMLButtonElement>("button")?.click();
    });

    expect(loadScalePage).toHaveBeenCalledWith(expect.objectContaining({ search: "Central do Almoxarifado", states: expect.arrayContaining(["APROVADO"]) }));
    expect(container.textContent).toContain("Central do Almoxarifado");
    expect(container.textContent).toContain("Conferir neste local");
  });

  it("orienta a busca mínima sem consultar o servidor", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<ReceivingOrderLookup data={data} onStartReceipt={vi.fn()} />));
    await act(async () => container.querySelector<HTMLButtonElement>("button")?.click());
    expect(loadScalePage).not.toHaveBeenCalled();
    expect(container.textContent).toContain("pelo menos 2 caracteres");
  });
});
