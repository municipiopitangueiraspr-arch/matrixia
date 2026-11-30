import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

import { callAtaRpcWithRetry, callAtaRpcWithSameArgsRetry } from "@/lib/atasOperations";

describe("callAtaRpcWithRetry", () => {
  beforeEach(() => rpc.mockReset());

  it("reusa a mesma chave em retry automático e em nova tentativa na sessão", async () => {
    rpc
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ data: { entrega_id: "entrega-1" }, error: null });

    const firstArgs = {
      p_pedido_id: 71,
      p_itens: [{ item_pedido_id: 10, quantidade: 2 }],
      p_data_entrega: "2026-11-30",
    };
    await expect(
      callAtaRpcWithRetry("compras_registrar_entrega", firstArgs)
    ).rejects.toThrow("Failed to fetch");

    const result = await callAtaRpcWithRetry("compras_registrar_entrega", {
      p_data_entrega: "2026-11-30",
      p_itens: [{ item_pedido_id: 10, quantidade: 2 }],
      p_pedido_id: 71,
    });

    expect(result).toEqual({ entrega_id: "entrega-1" });
    expect(rpc).toHaveBeenCalledTimes(3);
    const requestIds = rpc.mock.calls.map(([, args]) =>
      (args as Record<string, unknown>).p_request_id
    );
    expect(requestIds[0]).toBeTruthy();
    expect(requestIds[1]).toBe(requestIds[0]);
    expect(requestIds[2]).toBe(requestIds[0]);
    expect(rpc.mock.calls[0]?.[0]).toBe(
      "compras_registrar_entrega_idempotente"
    );
  });

  it("não repete erros de validação retornados pelo backend", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "Quantidade inválida", status: 400 },
    });

    await expect(
      callAtaRpcWithRetry("compras_encerrar_pedido", {
        p_pedido_id: 72,
        p_observacao: "",
      })
    ).rejects.toMatchObject({ status: 400 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("não trata TypeError genérico como falha de transporte", async () => {
    rpc.mockRejectedValueOnce(new TypeError("Invalid array length"));

    await expect(
      callAtaRpcWithRetry("compras_encerrar_pedido", {
        p_pedido_id: 73,
        p_observacao: "",
      })
    ).rejects.toThrow("Invalid array length");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("repete a RPC de auditoria com os mesmos argumentos e request_id", async () => {
    rpc
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ data: "audit-row-1", error: null });
    const args = { p_request_id: "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8", p_status: "CONCLUIDA" };

    await expect(
      callAtaRpcWithSameArgsRetry("compras_finalizar_exportacao_auditada", args)
    ).resolves.toBe("audit-row-1");

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls).toEqual([
      ["compras_finalizar_exportacao_auditada", args],
      ["compras_finalizar_exportacao_auditada", args],
    ]);
  });
});
