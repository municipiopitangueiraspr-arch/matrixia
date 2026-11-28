import type { Pedido } from "@/lib/atas";

export const PEDIDO_ESTADOS = [
  "RASCUNHO",
  "ENVIADO_PARA_ANALISE",
  "EM_ANALISE",
  "DEVOLVIDO",
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
  "COM_DIVERGENCIA",
  "RECEBIDO",
  "ENCERRADO",
  "REJEITADO",
  "CANCELADO",
] as const;

export type PedidoEstado = (typeof PEDIDO_ESTADOS)[number];
export type EstadoPedidoNormalizado = PedidoEstado | "ESTADO_DESCONHECIDO";

const estadoSet = new Set<string>(PEDIDO_ESTADOS);

const labels: Record<PedidoEstado, string> = {
  RASCUNHO: "Rascunho",
  ENVIADO_PARA_ANALISE: "Enviado para análise",
  EM_ANALISE: "Em análise",
  DEVOLVIDO: "Devolvido para correção",
  APROVADO: "Aprovado",
  EM_RECEBIMENTO: "Em recebimento",
  PARCIALMENTE_RECEBIDO: "Parcialmente recebido",
  COM_DIVERGENCIA: "Com divergência",
  RECEBIDO: "Recebido",
  ENCERRADO: "Encerrado",
  REJEITADO: "Rejeitado",
  CANCELADO: "Cancelado",
};

/**
 * Estado canônico tem precedência. O fallback replica a função
 * compras_mapear_estado_pedido já aplicada no Supabase. Valores não mapeados
 * permanecem explícitos para não habilitar ações de rascunho indevidamente.
 */
export function pedidoEstado(pedido: Pick<Pedido, "estado_fluxo" | "status" | "status_aprovacao">): EstadoPedidoNormalizado {
  const canonical = pedido.estado_fluxo?.trim().toUpperCase();
  if (canonical && estadoSet.has(canonical)) return canonical as PedidoEstado;

  const legacy = (pedido.status_aprovacao ?? pedido.status ?? "").trim().toUpperCase();
  if (legacy === "RASCUNHO") return "RASCUNHO";
  if (["AGUARDANDO_APROVACAO", "PEDIDO_REALIZADO"].includes(legacy)) return "ENVIADO_PARA_ANALISE";
  if (legacy === "EM_ANALISE") return "EM_ANALISE";
  if (["DEVOLVIDO_AJUSTE", "DEVOLVIDO"].includes(legacy)) return "DEVOLVIDO";
  if (legacy === "APROVADO") return "APROVADO";
  if (["REPROVADO", "REJEITADO"].includes(legacy)) return "REJEITADO";
  if (["CANCELADO", "CANCELADA"].includes(legacy)) return "CANCELADO";
  if (["ENCERRADO", "ENCERRADA", "CONCLUIDO", "CONCLUÍDO"].includes(legacy)) return "ENCERRADO";
  return "ESTADO_DESCONHECIDO";
}

export function pedidoEstadoLabel(value: EstadoPedidoNormalizado | string | null | undefined): string {
  const state = value?.trim().toUpperCase();
  if (state === "ESTADO_DESCONHECIDO") return "Estado não reconhecido";
  if (state && estadoSet.has(state)) return labels[state as PedidoEstado];
  return state ? state.replaceAll("_", " ").toLocaleLowerCase("pt-BR") : "Estado não informado";
}

export function pedidoEstadoTom(state: EstadoPedidoNormalizado): "success" | "warning" | "danger" | "neutral" {
  if (state === "ESTADO_DESCONHECIDO") return "neutral";
  if (["APROVADO", "RECEBIDO", "ENCERRADO"].includes(state)) return "success";
  if (["ENVIADO_PARA_ANALISE", "EM_ANALISE", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO"].includes(state)) return "warning";
  if (["COM_DIVERGENCIA", "REJEITADO", "CANCELADO"].includes(state)) return "danger";
  return "neutral";
}

export function pedidoEstaAbertoParaEntrega(state: EstadoPedidoNormalizado): boolean {
  return ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA"].includes(state);
}
