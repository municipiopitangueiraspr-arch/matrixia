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
  ata?: Ata | null;
  fornecedor?: import("@/lib/atas").Fornecedor | null;
  orgao?: import("@/lib/atas").Orgao | null;
  unidade?: import("@/lib/atas").Unidade | null;
  itensAta?: ItemAta[];
  itens: ItemPedido[];
  reservas: Reserva[];
  entregas: Array<{ entrega: Entrega; itens: EntregaItem[] }>;
  ocorrencias: PedidoOcorrencia[];
  consumos: Array<Record<string, unknown>>;
};

export type ReceivingHistoryRow = {
  entrega_id: string; pedido_id: number; numero: number; data_entrega: string; tipo: string;
  documento_referencia?: string | null; observacao_entrega?: string | null; item_id: string;
  item_pedido_id: number; quantidade: number; observacao?: string | null;
  quantidade_fisica?: number | null; quantidade_equivalente?: number | null;
  divergencia_composicao?: string | null; diferenca_equivalencia?: number | null;
  numero_pedido?: string | null; local_entrega?: string | null; fornecedor?: string | null;
  item_numero?: string | null; item_descricao?: string | null;
};

export type ReceivingOccurrenceRow = PedidoOcorrencia & {
  numero_pedido?: string | null; local_entrega?: string | null; fornecedor?: string | null;
};

export type ReceivingServerQueueRow = {
  pedido: Pedido;
  fornecedor_nome?: string | null;
  unidade_nome?: string | null;
  estado: string;
  pending_units: number;
  delivered_units: number;
  requested_units: number;
  late: boolean;
  partial: boolean;
  divergence: boolean;
  delivery_count: number;
};

export type ReceivingDeskSummary = {
  awaiting: number;
  late: number;
  partial: number;
  divergences: number;
  received: number;
};

export type ReceivingQueuePage = PageResult<ReceivingServerQueueRow> & {
  summary: ReceivingDeskSummary;
};

export type ReceivingOrderLookupRow = Pedido & {
  fornecedor_nome?: string | null;
  unidade_nome?: string | null;
  requested_units?: number;
  delivered_units?: number;
  pending_units?: number;
};

export type ApprovalQueueRow = Pedido & {
  approval_actions?: Array<"aprovar" | "devolver" | "rejeitar">;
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

export async function loadApprovalQueuePage(input: {
  page?: number;
  pageSize?: number;
  search?: string;
  state?: string | null;
  supplierId?: number | null;
  onlyLate?: boolean;
  onlyBalanceInsufficient?: boolean;
}): Promise<PageResult<ApprovalQueueRow>> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const result = await callAtaRpc<RpcPage<ApprovalQueueRow>>(
    "compras_aprovacao_fila_pagina",
    {
      p_page: page,
      p_page_size: pageSize,
      p_busca: input.search?.trim() || null,
      p_estado: input.state?.trim() || null,
      p_fornecedor_id: input.supplierId ?? null,
      p_only_late: Boolean(input.onlyLate),
      p_only_balance_insufficient: Boolean(input.onlyBalanceInsufficient),
    },
  );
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

export async function loadReceivingBackofficePage(input: {
  resource: "HISTORICO" | "OCORRENCIAS";
  page?: number; pageSize?: number; search?: string; periodDays?: number | null; filter?: string;
}): Promise<PageResult<ReceivingHistoryRow | ReceivingOccurrenceRow>> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const result = await callAtaRpc<RpcPage<ReceivingHistoryRow | ReceivingOccurrenceRow>>(
    "compras_recebimento_retaguarda_pagina",
    { p_recurso: input.resource, p_page: page, p_page_size: pageSize,
      p_busca: input.search?.trim() || null, p_periodo_dias: input.periodDays ?? null,
      p_filtro: input.filter ?? "TODOS" },
  );
  return pageFromRpc(result, page, pageSize);
}

export async function loadReceivingQueuePage(input: {
  page?: number;
  pageSize?: number;
  search?: string;
  filter?: "TODOS" | "PARCIAL" | "ATRASO" | "DIVERGENCIA";
}): Promise<ReceivingQueuePage> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(input.pageSize ?? 25)));
  const result = await callAtaRpc<RpcPage<ReceivingServerQueueRow> & { summary?: Partial<ReceivingDeskSummary> }>(
    "compras_recebimento_fila_pagina",
    { p_page: page, p_page_size: pageSize, p_busca: input.search?.trim() || null, p_filtro: input.filter ?? "TODOS" },
  );
  return {
    ...pageFromRpc(result, page, pageSize),
    summary: {
      awaiting: Number(result?.summary?.awaiting ?? 0),
      late: Number(result?.summary?.late ?? 0),
      partial: Number(result?.summary?.partial ?? 0),
      divergences: Number(result?.summary?.divergences ?? 0),
      received: Number(result?.summary?.received ?? 0),
    },
  };
}

export async function loadReceivingOrderPage(input: { page?: number; pageSize?: number; search: string }): Promise<PageResult<ReceivingOrderLookupRow>> {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.floor(input.pageSize ?? 8)));
  const result = await callAtaRpc<RpcPage<ReceivingOrderLookupRow>>(
    "compras_recebimento_pedidos_pagina",
    { p_page: page, p_page_size: pageSize, p_busca: input.search.trim() || null },
  );
  return pageFromRpc(result, page, pageSize);
}

export async function loadOrderDetail(pedidoId: number): Promise<OrderDetail> {
  const result = await callAtaRpc<Partial<OrderDetail> & {
    entregas?: Array<{ entrega?: Entrega; itens?: EntregaItem[] }>;
    itens_ata?: ItemAta[];
  }>("compras_onda3_detalhe_pedido", { p_pedido_id: pedidoId });
  if (!result?.pedido) throw new Error("O pedido não foi localizado no município autorizado.");
  return {
    pedido: result.pedido,
    ata: result.ata ?? null,
    fornecedor: result.fornecedor ?? null,
    orgao: result.orgao ?? null,
    unidade: result.unidade ?? null,
    itensAta: Array.isArray(result.itens_ata) ? result.itens_ata : [],
    itens: Array.isArray(result.itens) ? result.itens : [],
    reservas: Array.isArray(result.reservas) ? result.reservas : [],
    entregas: Array.isArray(result.entregas)
      ? result.entregas.flatMap(row => row.entrega ? [{ entrega: row.entrega, itens: Array.isArray(row.itens) ? row.itens : [] }] : [])
      : [],
    ocorrencias: Array.isArray(result.ocorrencias) ? result.ocorrencias : [],
    consumos: Array.isArray(result.consumos) ? result.consumos : [],
  };
}
