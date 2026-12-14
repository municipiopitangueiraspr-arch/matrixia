import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProcurementJourney, updateProcurementJourney } from "./procurementJourney";
import {
  cancelProcurementJourneyServer,
  loadProcurementJourneyServer,
  saveProcurementJourneyServer,
} from "./procurementJourneyServer";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

function row(overrides: Record<string, unknown> = {}) {
  return {
    journey_id: "cmp-server-1",
    type: "ajuste_saldo",
    origin: "mesa-de-trabalho",
    step: "justificativa",
    ids: { itemId: 12 },
    data: {
      justificativa: "Revisão documental",
      __matrixiaJourney: {
        operatorId: "operador-1",
        restrictions: ["saldo_conferido"],
        confirmations: ["confirmar_ajuste"],
      },
    },
    status: "active",
    expires_at: "2030-01-01T00:00:00.000Z",
    events: [{ name: "iniciada", at: "2029-12-31T22:00:00.000Z" }],
    ...overrides,
  };
}

describe("procurementJourneyServer", () => {
  beforeEach(() => rpc.mockReset());

  it("mapeia o retorno snake_case e retira o envelope técnico", async () => {
    rpc.mockResolvedValue({ data: row(), error: null });
    const result = await loadProcurementJourneyServer();
    expect(result).toMatchObject({
      journeyId: "cmp-server-1",
      type: "ajuste_saldo",
      step: "justificativa",
      operatorId: "operador-1",
      ids: { itemId: 12 },
      data: { justificativa: "Revisão documental" },
      restrictions: ["saldo_conferido"],
      confirmations: ["confirmar_ajuste"],
      expiresAt: "2030-01-01T00:00:00.000Z",
    });
    expect(result?.data).not.toHaveProperty("__matrixiaJourney");
    expect(rpc).toHaveBeenCalledWith("compras_obter_jornada_ativa");
  });

  it("envia o contexto completo para a RPC de salvamento", async () => {
    const context = updateProcurementJourney(
      createProcurementJourney("pedido", "mesa-de-trabalho", { journeyId: "cmp-save-1" }),
      {
        step: "confirmacao",
        ids: { pedidoId: 44 },
        data: { justificativa: "Conferência final" },
        restrictions: ["saldo_ok"],
        confirmations: ["gravar_pedido"],
      },
    );
    rpc.mockResolvedValue({ data: row({ journey_id: "cmp-save-1", type: "pedido" }), error: null });
    await saveProcurementJourneyServer(context);
    expect(rpc).toHaveBeenCalledWith("compras_salvar_jornada", expect.objectContaining({
      p_journey_id: "cmp-save-1",
      p_type: "pedido",
      p_step: "confirmacao",
      p_ids: expect.objectContaining({ pedidoId: 44 }),
      p_data: expect.objectContaining({
        justificativa: "Conferência final",
        __matrixiaJourney: expect.objectContaining({
          restrictions: ["saldo_ok"],
          confirmations: ["gravar_pedido"],
        }),
      }),
    }));
  });

  it("propaga erro de RPC sem apagar o contexto local", async () => {
    const error = new Error("offline");
    rpc.mockResolvedValue({ data: null, error });
    await expect(cancelProcurementJourneyServer("cmp-offline")).rejects.toBe(error);
  });

  it("cancela a jornada com estado final explícito", async () => {
    rpc.mockResolvedValue({ data: row({ status: "cancelled" }), error: null });
    const result = await cancelProcurementJourneyServer("cmp-server-1");
    expect(result?.status).toBe("cancelled");
    expect(rpc).toHaveBeenCalledWith("compras_cancelar_jornada", {
      p_journey_id: "cmp-server-1",
      p_status: "cancelled",
    });
  });
});
