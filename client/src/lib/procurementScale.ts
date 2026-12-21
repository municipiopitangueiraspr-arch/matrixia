import { callAtaRpc } from "@/lib/atasOperations";
import type {
  Ata,
  Entrega,
  EntregaItem,
  ItemAta,
  ItemPedido,
  Pedido,
  PedidoOcorrencia,
  Reserva,
} from "@/lib/atas";
import type { PageResult } from "@/lib/pagination";

export type ScaleResource = "atas" | "itens" | "pedidos" | "reservas" | "entregas" | "ocorrencias";

export type MesaResumo = {
  drafts: number;
  returned: number;
  approvals: number;
  receipts: number;
  ready_to_close: number;
  blocking_issues: number;
  pending_reversals: number;
  critical_balances: number;
  expiring_minutes: number;
  total_items: number;
  available_units: number;
  late_deliveries: number;
  generated_at?: string;
};

export type ScaleRowMap = {
  atas: Ata;
  itens: ItemAta & { numero_ata?: string };
  pedidos: Pedido;
  reservas: Reserva & { numero_pedido?: string };
  entregas: Entrega & { numero_pedido?: string };
  ocorrencias: PedidoOcorrencia & { numero_pedido?: string };
};

export type OrderDetail = {
  pedido: Pedido;
  itens: ItemPedido[];
  reservas: Reserva[];
  entregas: Array<{ entrega: Entrega; itens: EntregaItem[] }>;
  ocorrencias: PedidoOcorrencia[];
  consumos: Array<Record<string, unknown>>;
};

export type ReceivingHistoryRow = EntregaItem & {
  entrega: Entrega;
  pedido: Pedido;
  fornecedor_nome: string | null;
  unidade_nome: string | null;
  item_descricao: string | null;
};

export type ReceivingOccurrenceRow = PedidoOcorrencia & {
  pedido: Pedido;
  fornecedor_nome: string | null;
  unidade_nome: string | null;
};

export type ReceivingBackofficePage = {
  history: PageResult<ReceivingHistoryRow>;
  occurrences: PageResult<ReceivingOccurrenceRow>;
};

type RpcPage<T> = {
  rows?: T[];
  total?: number;
  page?: number;
  page_size?: number;
  page_count?: number;
  has_previous?: boolean;
  has_next?: boolean;
};

function pageFromRpc<T>(result: RpcPage<T> | null | undefined, fallbackPage: number, fallbackSize: number): PageResult<T> {
  const page = Number(result?.page ?? fallbackPage);
  const pageSize = Number(result?.page_size ?? fallbackSize);
  const total = Number(result?.total ?? 0);
  const pageCount = Math.max(1, Number(result?.page_count ?? Math.ceil(total / pageSize)));
  return {
    rows: Array.isArray(result?.rows) ? result.rows : [],
    page,
    pageSize,
    total,
    pageCount,
    hasPrevious: Boolean(result?.has_previous ?? page > 1),
    hasNext: Boolean(result?.has_next ?? page < pageCount),
  };
}

export async function loadScalePage<K extends ScaleResource>(input: {
  resource: K;
  page?: number;
  pageSize?: number;
  search?: string;
  states?: string[];
  onlyOpen?: boolean;
  supplierId?: number | null;
  onlyLate?: boolean;
  onlyBalanceInsufficient?: boolean;
}): Promise<PageResult<ScaleRowMap[K]>> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const result = await callAtaRpc<RpcPage<ScaleRowMap[K]>>("compras_onda3_pagina", {
    p_recurso: input.resource,
    p_page: page,
    p_page_size: pageSize,
    p_busca: input.search?.trim() || null,
    p_estado: input.states?.length ? input.states.join(",") : null,
    p_only_open: Boolean(input.onlyOpen),
    p_fornecedor_id: input.supplierId ?? null,
    p_only_late: Boolean(input.onlyLate),
    p_only_balance_insufficient: Boolean(input.onlyBalanceInsufficient),
  });
  return pageFromRpc(result, page, pageSize);
}

export async function loadAllScalePages<K extends ScaleResource>(input: {
  resource: K;
  pageSize?: number;
  search?: string;
  states?: string[];
  onlyOpen?: boolean;
}): Promise<ScaleRowMap[K][]> {
  const rows: ScaleRowMap[K][] = [];
  let page = 1;
  let pageCount = 1;
  do {
    const result = await loadScalePage({ ...input, page, pageSize: input.pageSize ?? 100 });
    rows.push(...result.rows);
    pageCount = result.pageCount;
    page += 1;
  } while (page <= pageCount);
  return rows;
}

export async function loadMesaResumo(): Promise<MesaResumo> {
  const result = await callAtaRpc<MesaResumo>("compras_mesa_resumo");
  return {
    drafts: Number(result?.drafts ?? 0),
    returned: Number(result?.returned ?? 0),
    approvals: Number(result?.approvals ?? 0),
    receipts: Number(result?.receipts ?? 0),
    ready_to_close: Number(result?.ready_to_close ?? 0),
    blocking_issues: Number(result?.blocking_issues ?? 0),
    pending_reversals: Number(result?.pending_reversals ?? 0),
    critical_balances: Number(result?.critical_balances ?? 0),
    expiring_minutes: Number(result?.expiring_minutes ?? 0),
    total_items: Number(result?.total_items ?? 0),
    available_units: Number(result?.available_units ?? 0),
    late_deliveries: Number(result?.late_deliveries ?? 0),
    generated_at: result?.generated_at,
  };
}

export async function loadOrderDetail(pedidoId: number): Promise<OrderDetail> {
  const result = await callAtaRpc<Partial<OrderDetail> & {
    entregas?: Array<{ entrega?: Entrega; itens?: EntregaItem[] }>;
  }>("compras_onda3_detalhe_pedido", { p_pedido_id: pedidoId });
  if (!result?.pedido) throw new Error("O pedido não foi localizado no município autorizado.");
  return {
    pedido: result.pedido,
    itens: Array.isArray(result.itens) ? result.itens : [],
    reservas: Array.isArray(result.reservas) ? result.reservas : [],
    entregas: Array.isArray(result.entregas)
      ? result.entregas.flatMap(row => row.entrega ? [{ entrega: row.entrega, itens: Array.isArray(row.itens) ? row.itens : [] }] : [])
      : [],
    ocorrencias: Array.isArray(result.ocorrencias) ? result.ocorrencias : [],
    consumos: Array.isArray(result.consumos) ? result.consumos : [],
  };
}

export async function loadReceivingBackofficePage(input: {
  page?: number;
  pageSize?: number;
  search?: string;
  historyFrom?: string | null;
  historyTo?: string | null;
  historySituation?: "TODOS" | "DIVERGENCIA" | "COMPOSICAO";
  filter?: "TODOS" | "PARCIAL" | "ATRASO" | "DIVERGENCIA";
}): Promise<ReceivingBackofficePage> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const periodDays = input.historyFrom
    ? Math.max(1, Math.ceil((Date.now() - new Date(`${input.historyFrom}T00:00:00Z`).getTime()) / 86_400_000))
    : null;
  const [historyResult, occurrenceResult] = await Promise.all([
    callAtaRpc<RpcPage<Record<string, unknown>>>("compras_recebimento_retaguarda_pagina", {
      p_recurso: "HISTORICO", p_page: page, p_page_size: pageSize, p_busca: input.search?.trim() || null, p_periodo_dias: periodDays, p_filtro: "TODOS",
    }),
    callAtaRpc<RpcPage<Record<string, unknown>>>("compras_recebimento_retaguarda_pagina", {
      p_recurso: "OCORRENCIAS", p_page: page, p_page_size: pageSize, p_busca: input.search?.trim() || null, p_periodo_dias: periodDays, p_filtro: input.filter && input.filter !== "TODOS" ? input.filter : "TODOS",
    }),
  ]);
  const historyRows = (historyResult?.rows ?? []).map(row => ({
    ...row,
    id: String(row.item_id ?? row.id),
    entrega: { id: String(row.entrega_id), pedido_id: Number(row.pedido_id), numero: Number(row.numero ?? 0), data_entrega: String(row.data_entrega ?? ""), tipo: String(row.tipo ?? ""), documento_referencia: (row.documento_referencia as string | null) ?? null, observacao: (row.observacao_entrega as string | null) ?? null },
    pedido: { id: Number(row.pedido_id), numero_pedido: (row.numero_pedido as string | null) ?? null, local_entrega: (row.local_entrega as string | null) ?? null } as Pedido,
    fornecedor_nome: (row.fornecedor as string | null) ?? null,
    unidade_nome: null,
    item_descricao: (row.item_descricao as string | null) ?? null,
  })) as ReceivingHistoryRow[];
  const occurrenceRows = (occurrenceResult?.rows ?? []).map(row => ({
    ...row,
    id: Number(row.id),
    pedido_id: Number(row.pedido_id),
    pedido: { id: Number(row.pedido_id), numero_pedido: (row.numero_pedido as string | null) ?? null, local_entrega: (row.local_entrega as string | null) ?? null } as Pedido,
    fornecedor_nome: (row.fornecedor as string | null) ?? null,
    unidade_nome: null,
  })) as ReceivingOccurrenceRow[];
  return {
    history: { ...pageFromRpc({ ...historyResult, rows: historyRows }, page, pageSize), rows: historyRows },
    occurrences: { ...pageFromRpc({ ...occurrenceResult, rows: occurrenceRows }, page, pageSize), rows: occurrenceRows },
  };
}
