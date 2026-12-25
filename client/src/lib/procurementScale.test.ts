import { describe, expect, it, vi } from "vitest";
import { callAtaRpc } from "@/lib/atasOperations";
import { loadApprovalQueuePage, loadOrderDetail, loadReceivingBackofficePage, loadScalePage } from "./procurementScale";

vi.mock("@/lib/atasOperations", () => ({
  callAtaRpc: vi.fn(),
}));

const rpc = vi.mocked(callAtaRpc);

describe("contrato das consultas de escala de Compras", () => {
  it("mapeia uma página com busca por número e estados", async () => {
    rpc.mockResolvedValueOnce({
      rows: [{ id: 7, numero_pedido: "PED-0007" }],
      total: 1,
      page: 1,
      page_size: 25,
      page_count: 1,
      has_previous: false,
      has_next: false,
    });

    const result = await loadScalePage({
      resource: "pedidos",
      page: 1,
      pageSize: 25,
      search: "PED-0007",
      states: ["APROVADO", "EM_RECEBIMENTO"],
      supplierId: 9,
      onlyLate: true,
      onlyBalanceInsufficient: true,
    });

    expect(result).toMatchObject({ rows: [{ numero_pedido: "PED-0007" }], total: 1, pageCount: 1 });
    expect(rpc).toHaveBeenCalledWith("compras_onda3_pagina", expect.objectContaining({
      p_recurso: "pedidos",
      p_busca: "PED-0007",
      p_estado: "APROVADO,EM_RECEBIMENTO",
      p_fornecedor_id: 9,
      p_only_late: true,
      p_only_balance_insufficient: true,
    }));
  });

  it("representa página vazia e limita o tamanho solicitado", async () => {
    rpc.mockResolvedValueOnce({ rows: [], total: 0, page: 3, page_size: 100, page_count: 1 });
    const result = await loadScalePage({ resource: "atas", page: 3, pageSize: 500 });
    expect(result.rows).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.pageSize).toBe(100);
    expect(result.hasNext).toBe(false);
  });

  it("propaga erro de RPC para a tela tratar autorização ou indisponibilidade", async () => {
    rpc.mockRejectedValueOnce(new Error("permission denied"));
    await expect(loadScalePage({ resource: "ocorrencias", onlyOpen: true })).rejects.toThrow("permission denied");
    expect(rpc).toHaveBeenCalledWith("compras_onda3_pagina", expect.objectContaining({ p_only_open: true }));
  });

  it("carrega a fila de aprovação dedicada com filtros e ações autorizadas", async () => {
    rpc.mockResolvedValueOnce({
      rows: [{ id: 40, approval_actions: ["aprovar"] }],
      total: 1,
      page: 2,
      page_size: 100,
      page_count: 1,
    });

    const result = await loadApprovalQueuePage({
      page: 2,
      pageSize: 200,
      search: "  SSVS  ",
      state: " EM_ANALISE ",
      supplierId: 9,
      onlyLate: true,
      onlyBalanceInsufficient: true,
    });

    expect(result).toMatchObject({
      rows: [{ id: 40, approval_actions: ["aprovar"] }],
      total: 1,
      page: 2,
      pageSize: 100,
    });
    expect(rpc).toHaveBeenCalledWith("compras_aprovacao_fila_pagina", {
      p_page: 2,
      p_page_size: 100,
      p_busca: "SSVS",
      p_estado: "EM_ANALISE",
      p_fornecedor_id: 9,
      p_only_late: true,
      p_only_balance_insufficient: true,
    });
  });

  it("propaga erro da fila de aprovação sem retornar dados alternativos", async () => {
    rpc.mockRejectedValueOnce(new Error("fila não autorizada"));
    await expect(loadApprovalQueuePage({ page: 1 })).rejects.toThrow("fila não autorizada");
    expect(rpc).toHaveBeenCalledWith("compras_aprovacao_fila_pagina", expect.any(Object));
  });

  it("normaliza o detalhe server-side com reservas e entregas aninhadas", async () => {
    rpc.mockResolvedValueOnce({
      pedido: { id: 46, numero_pedido: "PED-0046" },
      ata: { id: 10, numero_ata: "045/2026" },
      fornecedor: { id: 3, razao_social: "Fornecedor Teste" },
      itens_ata: [{ id: 9, ata_id: 10, item_numero: "1", descricao: "Item", quantidade_contratada: 10 }],
      itens: [{ id: 1, pedido_id: 46, item_ata_id: 9, quantidade_solicitada: 2 }],
      reservas: [{ id: "r1", pedido_id: 46, item_pedido_id: 1, item_ata_id: 9, quantidade: 2, valor: 10, status: "ATIVA", criada_em: "2026-12-01" }],
      entregas: [{ entrega: { id: "e1", pedido_id: 46, numero: 1, data_entrega: "2026-12-10", tipo: "TOTAL" }, itens: [{ id: "ei1", entrega_id: "e1", pedido_id: 46, item_pedido_id: 1, quantidade: 2 }] }],
      ocorrencias: [],
      consumos: [],
    });
    const result = await loadOrderDetail(46);
    expect(result.pedido.numero_pedido).toBe("PED-0046");
    expect(result.ata?.numero_ata).toBe("045/2026");
    expect(result.fornecedor?.razao_social).toBe("Fornecedor Teste");
    expect(result.itensAta).toHaveLength(1);
    expect(result.reservas).toHaveLength(1);
    expect(result.entregas[0].itens[0].quantidade).toBe(2);
    expect(rpc).toHaveBeenCalledWith("compras_onda3_detalhe_pedido", { p_pedido_id: 46 });
  });

  it("recusa detalhe sem pedido autorizado", async () => {
    rpc.mockResolvedValueOnce({ itens: [], reservas: [], entregas: [] });
    await expect(loadOrderDetail(999999)).rejects.toThrow("não foi localizado");
  });

  it("normaliza histórico paginado com filtros server-side", async () => {
    rpc.mockResolvedValueOnce({ rows: [{ item_id: "ei-1", pedido_id: 46, numero_pedido: "PED-46" }], total: 1, page: 2, page_size: 25, page_count: 2, has_previous: true, has_next: false });

    const result = await loadReceivingBackofficePage({ resource: "HISTORICO", page: 2, search: "Papelaria", periodDays: 30, filter: "TODOS" });

    expect(result.rows[0].item_id).toBe("ei-1");
    expect(result.page).toBe(2);
    expect(rpc).toHaveBeenCalledWith("compras_recebimento_retaguarda_pagina", expect.objectContaining({ p_recurso: "HISTORICO", p_page: 2, p_busca: "Papelaria", p_periodo_dias: 30 }));
  });

  it("propaga indisponibilidade da retaguarda server-side", async () => {
    rpc.mockRejectedValueOnce(new Error("retaguarda indisponível"));
    await expect(loadReceivingBackofficePage({ resource: "OCORRENCIAS", page: 1 })).rejects.toThrow("retaguarda indisponível");
  });
});
