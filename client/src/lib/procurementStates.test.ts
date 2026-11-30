import { describe, expect, it } from "vitest";
import { pedidoEstado, pedidoEstadoLabel } from "@/lib/procurementStates";

const pedido = (overrides: Partial<{ estado_fluxo: string | null; status: string | null; status_aprovacao: string | null }> = {}) => ({
  estado_fluxo: null,
  status: null,
  status_aprovacao: null,
  ...overrides,
});

describe("pedidoEstado", () => {
  it("prioriza o estado canônico em relação aos campos legados", () => {
    expect(pedidoEstado(pedido({ estado_fluxo: "EM_RECEBIMENTO", status_aprovacao: "APROVADO" }))).toBe("EM_RECEBIMENTO");
    expect(pedidoEstado(pedido({ estado_fluxo: "EM_ANALISE", status: "PEDIDO_REALIZADO", status_aprovacao: "AGUARDANDO_APROVACAO" }))).toBe("EM_ANALISE");
  });

  it("mapeia estados legados conhecidos para a fila canônica", () => {
    expect(pedidoEstado(pedido({ status_aprovacao: "AGUARDANDO_APROVACAO" }))).toBe("ENVIADO_PARA_ANALISE");
    expect(pedidoEstado(pedido({ status_aprovacao: "DEVOLVIDO_AJUSTE" }))).toBe("DEVOLVIDO");
    expect(pedidoEstado(pedido({ status: "REPROVADO" }))).toBe("REJEITADO");
  });

  it("preserva como desconhecido qualquer estado que não possa ser mapeado", () => {
    expect(pedidoEstado(pedido({ estado_fluxo: "FUTURO_NOVO_ESTADO", status: "DESCONHECIDO" }))).toBe("ESTADO_DESCONHECIDO");
    expect(pedidoEstadoLabel("ESTADO_DESCONHECIDO")).toBe("Estado não reconhecido");
  });

  it("apresenta rótulos legíveis para a equipe", () => {
    expect(pedidoEstadoLabel("ENVIADO_PARA_ANALISE")).toBe("Enviado para análise");
  });
});
