import { beforeEach, describe, expect, it, vi } from "vitest";

const { callAtaRpcWithRetry } = vi.hoisted(() => ({
  callAtaRpcWithRetry: vi.fn(),
}));

vi.mock("./atasOperations", () => ({
  callAtaRpc: vi.fn(),
  callAtaRpcWithRetry,
}));

import { supabaseProcurementService } from "./procurementService";

describe("serviço de recebimento", () => {
  beforeEach(() => callAtaRpcWithRetry.mockReset());

  it("envia composição física em snake_case para a RPC idempotente", async () => {
    callAtaRpcWithRetry.mockResolvedValue({ entrega_id: "entrega-1" });

    await supabaseProcurementService.registrarEntrega({
      pedidoId: 71,
      requestId: "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8",
      tipo: "PARCIAL",
      dataEntrega: "2026-12-20",
      itens: [{
        item_pedido_id: 10,
        quantidade: 0.6,
        observacao: "Embalagem recebida com rolos menores.",
        composicao: {
          quantidadeFisica: 1,
          unidadesEsperadas: 8,
          medidaEsperada: 50,
          unidadesRecebidas: 8,
          medidaRecebida: 30,
          unidadeMedida: "pacote",
          conteudoEsperado: 400,
          conteudoRecebido: 240,
          fatorEquivalencia: 0.6,
          quantidadeEquivalente: 0.6,
          tipoDivergencia: "ABAIXO",
          diferencaEquivalencia: -0.4,
          percentualVariacao: -40,
        },
      }],
    });

    expect(callAtaRpcWithRetry).toHaveBeenCalledTimes(1);
    const [rpcName, rpcArgs] = callAtaRpcWithRetry.mock.calls[0] as [string, Record<string, unknown>];
    expect(rpcName).toBe("compras_registrar_entrega_idempotente");
    expect(rpcArgs).toEqual(expect.objectContaining({
        p_request_id: "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8",
        p_pedido_id: 71,
        p_itens: [{
          item_pedido_id: 10,
          quantidade: 0.6,
          observacao: "Embalagem recebida com rolos menores.",
          composicao: {
            quantidade_fisica: 1,
            unidades_esperadas: 8,
            medida_esperada: 50,
            unidades_recebidas: 8,
            medida_recebida: 30,
            unidade_medida: "pacote",
            conteudo_esperado: 400,
            conteudo_recebido: 240,
            fator_equivalencia: 0.6,
            quantidade_equivalente: 0.6,
            tipo_divergencia: "ABAIXO",
            diferenca_equivalencia: -0.4,
            percentual_variacao: -40,
          },
        }],
      }));
  });
});
