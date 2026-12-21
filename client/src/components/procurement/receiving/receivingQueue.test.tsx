import { describe, expect, it } from "vitest";
import type { AtasWorkspaceData } from "@/lib/atas";
import { buildReceivingQueue, matchesReceivingQueueFilter } from "./receivingQueue";
import { buildReceivingOperationalCenter } from "./receivingOperationalCenter";

function fixture(overrides: Partial<AtasWorkspaceData["pedidos"][number]> = {}): AtasWorkspaceData {
  return {
    atas: [{ id: 1, municipio_id: "m1", numero_ata: "ATA-1", processo_administrativo: null, numero_pregao: null, objeto: "Material", data_assinatura: null, data_inicio_vigencia: null, data_fim_vigencia: null, valor_global: 100, fornecedor_id: 1, situacao: "VIGENTE", observacoes: null, modalidade: null, processo_compras_id: null, orgao_responsavel_id: null }],
    fornecedores: [{ id: 1, razao_social: "Fornecedor A", nome_fantasia: null, cnpj: "00" }],
    orgaos: [], itens: [{ id: 1, ata_id: 1, item_numero: "1", descricao: "Papel", unidade_medida: "cx", quantidade_contratada: 20, valor_unitario: 10, valor_total: 200, saldo_quantidade: 20, saldo_valor: 200, situacao: "ATIVO" }],
    pedidos: [{ id: 1, numero_pedido: "PED-1", ata_id: 1, fornecedor_id: 1, status: "APROVADO", status_aprovacao: "APROVADO", estado_fluxo: "APROVADO", prioridade: null, responsavel_id: null, correlacao_id: null, versao: 1, valor_total: 100, data_solicitacao: "2026-12-01", data_prevista_entrega: "2026-12-10", orgao_solicitante_id: null, unidade_organizacional_id: null, unidade_id: null, created_at: "2026-12-01T10:00:00Z", ...overrides }],
    itensPedidos: [{ id: 11, pedido_id: 1, item_ata_id: 1, quantidade_solicitada: 10, valor_total: 100, valor_unitario: 10 }],
    atasOrgaos: [], historico: [], unidades: [], reservas: [], entregas: [], entregasItens: [], eventos: [], ocorrencias: [], consumos: [], documentos: [], importacoes: [], estornos: [],
  };
}

describe("fila de recebimento e almoxarifado", () => {
  it("transforma pedido aprovado pendente em entrega aguardando conferência", () => {
    const result = buildReceivingQueue(fixture(), "2026-12-15");
    expect(result.summary.awaiting).toBe(1);
    expect(result.rows[0].pendingUnits).toBe(10);
    expect(result.rows[0].late).toBe(true);
  });

  it("classifica recebimento parcial e não inclui pedido integralmente recebido", () => {
    const data = fixture({ estado_fluxo: "PARCIALMENTE_RECEBIDO" });
    data.entregas = [{ id: "e1", pedido_id: 1, numero: 1, data_entrega: "2026-12-03", tipo: "PARCIAL", documento_referencia: null, observacao: null }];
    data.entregasItens = [{ id: "ei1", entrega_id: "e1", pedido_id: 1, item_pedido_id: 11, quantidade: 4, observacao: null }];
    const partial = buildReceivingQueue(data, "2026-12-05");
    expect(partial.summary.partial).toBe(1);
    expect(partial.rows[0].deliveredUnits).toBe(4);

    const complete = fixture({ estado_fluxo: "RECEBIDO" });
    complete.entregas = [{ id: "e1", pedido_id: 1, numero: 1, data_entrega: "2026-12-03", tipo: "FINAL", documento_referencia: null, observacao: null }];
    complete.entregasItens = [{ id: "ei1", entrega_id: "e1", pedido_id: 1, item_pedido_id: 11, quantidade: 10, observacao: null }];
    const received = buildReceivingQueue(complete, "2026-12-05");
    expect(received.rows).toHaveLength(0);
    expect(received.summary.received).toBe(1);
  });

  it("preserva físico, equivalente, saldo e última observação dos itens pendentes", () => {
    const data = fixture({ estado_fluxo: "PARCIALMENTE_RECEBIDO" });
    data.entregas = [{ id: "e1", pedido_id: 1, numero: 1, data_entrega: "2026-12-03", tipo: "PARCIAL", documento_referencia: null, observacao: null }];
    data.entregasItens = [{
      id: "ei1",
      entrega_id: "e1",
      pedido_id: 1,
      item_pedido_id: 11,
      quantidade: 4,
      quantidade_fisica: 2,
      quantidade_equivalente: 4,
      observacao: "Restante previsto para amanhã.",
    }];

    const [row] = buildReceivingQueue(data, "2026-12-05").rows;
    expect(row.pendingItems).toEqual([{
      itemPedidoId: 11,
      requested: 10,
      physicalDelivered: 2,
      equivalentDelivered: 4,
      remaining: 6,
      lastObservation: "Restante previsto para amanhã.",
    }]);
  });

  it("prioriza divergências abertas na fila", () => {
    const data = fixture({ id: 2, numero_pedido: "PED-2" });
    data.pedidos.push({ ...data.pedidos[0], id: 3, numero_pedido: "PED-3" });
    data.itensPedidos.push({ ...data.itensPedidos[0], id: 13, pedido_id: 3 });
    data.ocorrencias = [{ id: 1, municipio_id: "m1", pedido_id: 3, entrega_id: null, tipo: "ATRASO", severidade: "ALTA", descricao: "Fornecedor não entregou", resolvida: false, status: "ABERTA", responsavel_id: null, prazo: null, bloqueante: true, instrucao: null, resolucao: null, registrada_por: 1, resolvida_por: null, resolvida_em: null, created_at: "2026-12-01", updated_at: "2026-12-01" }];
    const result = buildReceivingQueue(data, "2026-12-15");
    expect(result.summary.divergences).toBe(1);
    expect(result.rows[0].pedido.id).toBe(3);
  });

  it("agrega métricas, prioridades e momento da atualização em um contrato único", () => {
    const data = fixture();
    const queue = buildReceivingQueue(data, "2026-12-15");
    const center = buildReceivingOperationalCenter(data, queue.rows, queue.summary, "2026-12-20T20:00:00.000Z");

    expect(center.metrics.map((metric) => metric.key)).toEqual(["awaiting", "late", "partial", "divergences"]);
    expect(center.metrics[0].value).toBe(queue.summary.awaiting);
    expect(center.priorities).toHaveLength(1);
    expect(center.priorities[0].title).toBe("PED-1");
    expect(center.priorities[0].description).toBe("Verificar atraso");
    expect(center.lastUpdatedAt).toBe("2026-12-20T20:00:00.000Z");
    expect(center.rows).toBe(queue.rows);
    expect(center.summary).toBe(queue.summary);
  });

  it("aplica os filtros operacionais sobre a mesma linha da fila", () => {
    const queue = buildReceivingQueue(fixture(), "2026-12-15");
    expect(matchesReceivingQueueFilter(queue.rows[0], "TODOS")).toBe(true);
    expect(matchesReceivingQueueFilter(queue.rows[0], "ATRASO")).toBe(true);
    expect(matchesReceivingQueueFilter(queue.rows[0], "PARCIAL")).toBe(false);
    expect(matchesReceivingQueueFilter(queue.rows[0], "DIVERGENCIA")).toBe(false);
  });
});
