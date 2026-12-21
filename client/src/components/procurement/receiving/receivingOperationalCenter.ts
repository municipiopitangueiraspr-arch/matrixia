import { orderLabel } from "@/lib/procurementJourney";
import type { ReceivingQueueRow, ReceivingQueueSummary } from "./receivingQueue";

export type ReceivingOperationalMetric = {
  key: "awaiting" | "late" | "partial" | "divergences" | "received";
  label: string;
  value: number;
  detail: string;
  tone: "blue" | "orange" | "purple" | "red" | "green";
};

export type ReceivingPriorityItem = {
  row: ReceivingQueueRow;
  title: string;
  description: string;
  tone: "normal" | "late" | "divergence";
  actionLabel: string;
};

export type ReceivingOperationalCenter = {
  metrics: ReceivingOperationalMetric[];
  priorities: ReceivingPriorityItem[];
  rows: ReceivingQueueRow[];
  summary: ReceivingQueueSummary;
  lastUpdatedAt: string;
};

function priorityFor(row: ReceivingQueueRow): Pick<ReceivingPriorityItem, "description" | "tone" | "actionLabel"> {
  if (row.divergence) return { description: "Resolver divergência", tone: "divergence", actionLabel: "Tratar" };
  if (row.late) return { description: "Verificar atraso", tone: "late", actionLabel: "Conferir" };
  if (row.partial) return { description: "Retomar recebimento parcial", tone: "normal", actionLabel: "Retomar" };
  return { description: "Conferir entrega pendente", tone: "normal", actionLabel: "Conferir" };
}

export function buildReceivingOperationalCenter(
  rows: ReceivingQueueRow[],
  summary: ReceivingQueueSummary,
  lastUpdatedAt = new Date().toISOString(),
): ReceivingOperationalCenter {
  const metrics: ReceivingOperationalMetric[] = [
    { key: "awaiting", label: "Aguardando recebimento", value: summary.awaiting, detail: "pedidos com saldo pendente", tone: "blue" },
    { key: "late", label: "Atrasados", value: summary.late, detail: "cobrar ou confirmar previsão", tone: "orange" },
    { key: "partial", label: "Recebimentos parciais", value: summary.partial, detail: "continuam com saldo aberto", tone: "purple" },
    { key: "divergences", label: "Divergências", value: summary.divergences, detail: "exigem tratamento", tone: "red" },
  ];

  const priorities = rows.slice(0, 3).map((row) => ({
    row,
    title: orderLabel(row.pedido),
    ...priorityFor(row),
  }));

  return { metrics, priorities, rows, summary, lastUpdatedAt };
}
