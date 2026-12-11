// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";
import { ProcurementBalancesPage } from "./ProcurementBalancesPage";

const { callAtaRpcMock } = vi.hoisted(() => ({ callAtaRpcMock: vi.fn() }));

vi.mock("@/lib/atasOperations", () => ({
  callAtaRpc: callAtaRpcMock,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: { from: vi.fn() },
}));

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const data = {
  atas: [
    {
      id: 10,
      municipio_id: "municipio",
      numero_ata: "001/2026",
      processo_administrativo: null,
      numero_pregao: null,
      objeto: null,
      data_assinatura: null,
      data_inicio_vigencia: null,
      data_fim_vigencia: null,
      valor_global: null,
      fornecedor_id: null,
      situacao: "ATIVA",
      observacoes: null,
      modalidade: null,
      processo_compras_id: null,
      orgao_responsavel_id: null,
    },
  ],
  itens: [
    {
      id: 1,
      ata_id: 10,
      item_numero: "1",
      descricao: "Papel sulfite",
      unidade_medida: "RESMA",
      quantidade_contratada: 100,
      valor_unitario: 10,
      valor_total: 1000,
      saldo_quantidade: 40,
      saldo_valor: 400,
      situacao: "DISPONIVEL",
    },
  ],
  orgaos: [],
} as unknown as AtasWorkspaceData;

function pageResult(page: number) {
  return {
    status: "CANDIDATO_RECONCILIADO",
    itens: [
      {
        item_ata_id: page,
        ata_id: 10,
        numero_ata: "001/2026",
        item_numero: String(page),
        descricao: `Item da página ${page}`,
        unidade_medida: "UN",
        contratado_qtd: 100,
        valor_unitario: 10,
        saldo_armazenado_qtd: 40,
        saldo_armazenado_valor: 400,
        reservado_qtd: 20,
        reservado_qtd_consulta: 20,
        reservas_ativas: 1,
        consumido_qtd: 40,
        consumido_qtd_consulta: 40,
        consumo_periodo_qtd: 40,
        consumo_periodo_valor: 400,
        consumos_periodo: 2,
        divergencia_qtd: 0,
        divergencia_valor: 0,
        reconciliacao_status: "CANDIDATO_RECONCILIADO",
        formula_aplicada: "teste",
      },
    ],
    resumo: {
      itens_total: 9310,
      itens_pendentes: 2,
      itens_divergentes: 1,
      itens_criticos: 3,
      contratado_qtd: 1000,
      saldo_armazenado_qtd: 400,
      reservado_qtd: 200,
      consumido_qtd: 400,
      consumo_periodo_qtd: 400,
      consumo_periodo_valor: 4000,
    },
  };
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function flushEffects() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("ProcurementBalancesPage com paginação server-side", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callAtaRpcMock.mockImplementation(
      (_name: string, args: { p_page: number }) =>
        Promise.resolve(pageResult(args.p_page))
    );
  });

  it("envia tamanho e número da página ao servidor e mostra o total completo do recorte", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <ProcurementBalancesPage
          data={data}
          busy={false}
          onRefresh={vi.fn()}
          onFeedback={vi.fn()}
        />
      );
    });
    await flushEffects();

    expect(container.textContent).toContain("Item da página 1");
    expect(callAtaRpcMock).toHaveBeenCalledWith(
      "gestao_atas_consulta_saldos_paginado",
      expect.objectContaining({ p_page: 1, p_page_size: 25 })
    );
    expect(container.textContent).toContain("9310 itens no recorte completo");
    expect(container.textContent).toContain("1.000");
    expect(container.textContent).toContain("Mostrando 1–25 de 9310 itens");
    expect(container.textContent).toContain("Página 1 de 373");

    const nextPage = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Próxima página"]'
    );
    expect(nextPage).not.toBeNull();
    await act(async () => {
      nextPage?.click();
    });
    await flushEffects();

    expect(container.textContent).toContain("Item da página 2");
    expect(callAtaRpcMock).toHaveBeenLastCalledWith(
      "gestao_atas_consulta_saldos_paginado",
      expect.objectContaining({ p_page: 2, p_page_size: 25 })
    );
  });
});
