import type { AtasWorkspaceData, Pedido } from "@/lib/atas";
import { pedidoEstado } from "@/lib/procurementStates";
import { orderProgress, todayISO } from "@/lib/procurementJourney";

export const RECEIVING_STATES = [
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
  "COM_DIVERGENCIA",
] as const;

export type ReceivingQueueRow = {
  pedido: Pedido;
  fornecedorNome?: string | null;
  unidadeNome?: string | null;
  estado: string;
  pendingItems: Array<{
    itemPedidoId: number;
    requested: number;
    physicalDelivered: number;
    equivalentDelivered: number;
    remaining: number;
    lastObservation: string | null;
  }>;
  pendingUnits: number;
  deliveredUnits: number;
  requestedUnits: number;
  late: boolean;
  partial: boolean;
  divergence: boolean;
  deliveryCount: number;
};

export type ReceivingQueueSummary = {
  awaiting: number;
  late: number;
  partial: number;
  divergences: number;
  received: number;
};

export type ReceivingQueueFilter = "TODOS" | "PARCIAL" | "ATRASO" | "DIVERGENCIA";

export function matchesReceivingQueueFilter(row: ReceivingQueueRow, filter: ReceivingQueueFilter) {
  if (filter === "PARCIAL") return row.partial;
  if (filter === "ATRASO") return row.late;
  if (filter === "DIVERGENCIA") return row.divergence;
  return true;
}

export function buildReceivingQueue(data: AtasWorkspaceData, referenceDate = todayISO()) {
  const rows: ReceivingQueueRow[] = data.pedidos
    .map((pedido) => {
      const estado = pedidoEstado(pedido);
      const progress = orderProgress(pedido.id, data);
      const requestedUnits = progress.reduce((sum, row) => sum + Number(row.requested || 0), 0);
      const deliveredUnits = progress.reduce((sum, row) => sum + Number(row.delivered || 0), 0);
      const pendingUnits = progress.reduce((sum, row) => sum + Number(row.pendingDelivery || 0), 0);
      const pendingItems = progress
        .filter((row) => Number(row.pendingDelivery || 0) > 0)
        .map((row) => {
          const itemDeliveries = data.entregasItens
            .filter((item) => item.item_pedido_id === row.item.id)
            .sort((a, b) => String(b.id).localeCompare(String(a.id)));
          return {
            itemPedidoId: row.item.id,
            requested: Number(row.requested || 0),
            physicalDelivered: itemDeliveries.reduce((sum, item) => sum + Number(item.quantidade_fisica ?? item.quantidade ?? 0), 0),
            equivalentDelivered: itemDeliveries.reduce((sum, item) => sum + Number(item.quantidade_equivalente ?? item.quantidade ?? 0), 0),
            remaining: Number(row.pendingDelivery || 0),
            lastObservation: itemDeliveries[0]?.observacao ?? null,
          };
        });
      const divergence = estado === "COM_DIVERGENCIA" || data.ocorrencias.some(
        (occurrence) => occurrence.pedido_id === pedido.id && !occurrence.resolvida,
      );
      const late = Boolean(
        pedido.data_prevista_entrega &&
        pedido.data_prevista_entrega < referenceDate &&
        pendingUnits > 0,
      );
      return {
        pedido,
        estado,
        pendingItems,
        pendingUnits,
        deliveredUnits,
        requestedUnits,
        late,
        partial: estado === "PARCIALMENTE_RECEBIDO" || (deliveredUnits > 0 && pendingUnits > 0),
        divergence,
        deliveryCount: data.entregas.filter((delivery) => delivery.pedido_id === pedido.id).length,
      } satisfies ReceivingQueueRow;
    })
    .filter((row) => RECEIVING_STATES.includes(row.estado as (typeof RECEIVING_STATES)[number]) && row.pendingUnits > 0)
    .sort((a, b) => {
      if (a.divergence !== b.divergence) return a.divergence ? -1 : 1;
      if (a.late !== b.late) return a.late ? -1 : 1;
      if (a.pedido.data_prevista_entrega && b.pedido.data_prevista_entrega) {
        return a.pedido.data_prevista_entrega.localeCompare(b.pedido.data_prevista_entrega);
      }
      return a.pedido.id - b.pedido.id;
    });

  const summary: ReceivingQueueSummary = {
    awaiting: rows.length,
    late: rows.filter((row) => row.late).length,
    partial: rows.filter((row) => row.partial).length,
    divergences: rows.filter((row) => row.divergence).length,
    received: data.pedidos.filter((pedido) => pedidoEstado(pedido) === "RECEBIDO").length,
  };

  return { rows, summary };
}
