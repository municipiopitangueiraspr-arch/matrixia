// Jornadas operacionais de Gestão de Saldos, Pedidos e Entregas.
//
// O módulo é puro: não importa React nem Supabase. Recebe o snapshot autorizado
// do domínio (carregado pela Central), avalia as mesmas pré-condições que as RPCs
// transacionais aplicam e devolve decisões, mensagens, bloqueios e atalhos para o
// console de atendimento. A gravação continua sempre nas RPCs do Supabase.

import type {
  Ata,
  AtasWorkspaceData,
  CompraListaPersistida,
  ItemAta,
  ItemPedido,
  Pedido,
  PedidoOcorrencia,
} from "@/lib/atas";
import { pedidoEstado, pedidoEstadoLabel, type EstadoPedidoNormalizado } from "@/lib/procurementStates";

// ---------------------------------------------------------------------------
// Contrato serializável da jornada
// ---------------------------------------------------------------------------

export type ProcurementJourneyType =
  | "saldo"
  | "ajuste_saldo"
  | "reconciliacao"
  | "pedido"
  | "enviar_pedido"
  | "ajustar_itens"
  | "responder_devolucao"
  | "aprovacao"
  | "entrega"
  | "previsao_entrega"
  | "consumo"
  | "liberacao_reserva"
  | "encerramento"
  | "estorno"
  | "cancelamento"
  | "pendencia";

export type ProcurementJourneyRequest = {
  type: ProcurementJourneyType;
  ids: ProcurementJourneyIds;
};

export type ProcurementJourneyStatus =
  | "active"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled"
  | "expired"
  | "blocked";

export type ProcurementJourneyEventName =
  | "iniciada"
  | "etapa_concluida"
  | "restricao_exibida"
  | "retomada"
  | "confirmacao_exibida"
  | "confirmacao_aceita"
  | "confirmacao_cancelada"
  | "sucesso"
  | "erro"
  | "cancelada";

export type ProcurementJourneyEvent = {
  name: ProcurementJourneyEventName;
  at: string;
  step?: string;
  detail?: string;
};

export type ProcurementJourneyIds = {
  ataId?: number | null;
  itemId?: number | null;
  pedidoId?: number | null;
  estornoId?: number | null;
  ocorrenciaId?: number | null;
  orgaoId?: number | null;
  unidadeId?: string | null;
  reservaId?: string | null;
};

export type ProcurementJourneyData = {
  novoSaldo?: number | null;
  justificativa?: string | null;
  observacao?: string | null;
  decisao?: "aprovar" | "devolver" | "rejeitar" | null;
  respostaDevolucao?: "aceitar" | "contestar" | null;
  itens?: Array<{
    itemPedidoId: number;
    quantidade: number;
    modo?: "COMPLETA" | "PARCIAL" | "COMPOSICAO";
    observacao?: string | null;
    composicao?: {
      quantidadeFisica: number;
      unidadesEsperadas: number;
      medidaEsperada: number;
      unidadesRecebidas: number;
      medidaRecebida: number;
      unidadeMedida?: string | null;
      conteudoEsperado?: number | null;
      conteudoRecebido?: number | null;
      fatorEquivalencia?: number | null;
      quantidadeEquivalente?: number | null;
      saldoEquivalente?: number | null;
      tipoDivergencia?: "EXATA" | "ABAIXO" | "ACIMA" | null;
      diferencaEquivalencia?: number | null;
      percentualVariacao?: number | null;
    } | null;
  }>;
  pedidoItens?: Array<{ itemAtaId: number; quantidade: number }>;
  indiceItemAjuste?: number;
  numeroPedido?: string | null;
  orgaoNome?: string | null;
  unidadeNome?: string | null;
  requestId?: string | null;
  listaCompraId?: string | null;
  snapshotCompleto?: boolean;
  pedidosCriados?: Array<{ id: number; ataId: number; numero: string }>;
  itensPedidoSnapshot?: Array<{
    itemAtaId: number;
    ataId: number;
    quantidade: number;
    descricao: string;
    itemNumero: string;
    unidade: string;
    valorUnitario: number;
    fornecedor: string;
    numeroAta: string;
  }>;
  localEntrega?: string | null;
  dataPrevistaEntrega?: string | null;
  divergencia?: { tipo: string; descricao: string; severidade: string } | null;
  documento?: string | null;
  pendenciaModo?: "resolver" | "abrir" | null;
  pendencia?: { tipo: string; descricao: string; severidade: string } | null;
  resumo?: string | null;
  protocolo?: string | null;
  /** Resultado canônico devolvido pela RPC, preservado para retomada e recibo. */
  resultadoOperacao?: Record<string, unknown> | null;
  /** Identificador de evento somente quando a RPC o devolve explicitamente. */
  eventoId?: string | number | null;
  /** Identificador da entidade criada/alterada quando a RPC o devolve. */
  entidadeId?: string | number | null;
};

export type ProcurementJourneyContext = {
  journeyId: string;
  type: ProcurementJourneyType;
  origin: string;
  operatorId: string | null;
  step: string;
  ids: ProcurementJourneyIds;
  data: ProcurementJourneyData;
  restrictions: string[];
  confirmations: string[];
  status: ProcurementJourneyStatus;
  expiresAt: string;
  events: ProcurementJourneyEvent[];
};

const JOURNEY_TTL_MINUTES = 120;

export function createProcurementJourney(
  type: ProcurementJourneyType,
  origin: string,
  options: {
    journeyId?: string;
    operatorId?: string | null;
    ids?: ProcurementJourneyIds;
    data?: ProcurementJourneyData;
    now?: Date;
    ttlMinutes?: number;
  } = {}
): ProcurementJourneyContext {
  const now = options.now ?? new Date();
  const ttl = Math.max(5, options.ttlMinutes ?? JOURNEY_TTL_MINUTES);
  const journeyId =
    options.journeyId ??
    `cmp-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  const steps = journeySteps(type);
  const contextualStep: Partial<Record<ProcurementJourneyType, string>> = {
    enviar_pedido: "conferencia",
    previsao_entrega: "nova_data",
    ajustar_itens: "itens",
    responder_devolucao: "decisao",
    aprovacao: "conferencia",
  };
  const contextualItemStep: Partial<Record<ProcurementJourneyType, string>> = {
    saldo: "resultado",
    ajuste_saldo: "novo_saldo",
  };
  const context: ProcurementJourneyContext = {
    journeyId,
    type,
    origin,
    operatorId: options.operatorId ?? null,
    step: options.ids?.itemId && contextualItemStep[type]
      ? contextualItemStep[type]!
      : options.ids?.pedidoId && contextualStep[type]
        ? contextualStep[type]!
        : steps[0]?.id ?? "inicio",
    ids: { ...(options.ids ?? {}) },
    data: { ...(options.data ?? {}) },
    restrictions: [],
    confirmations: [],
    status: "active",
    expiresAt: new Date(now.getTime() + ttl * 60_000).toISOString(),
    events: [],
  };
  return recordProcurementJourneyEvent(context, "iniciada", { at: now });
}

export function recordProcurementJourneyEvent(
  context: ProcurementJourneyContext,
  name: ProcurementJourneyEventName,
  details: { step?: string; detail?: string; at?: Date } = {}
): ProcurementJourneyContext {
  const event: ProcurementJourneyEvent = {
    name,
    at: (details.at ?? new Date()).toISOString(),
    ...(details.step ? { step: details.step } : {}),
    ...(details.detail ? { detail: details.detail } : {}),
  };
  return { ...context, events: [...context.events, event] };
}

export function updateProcurementJourney(
  context: ProcurementJourneyContext,
  patch: Partial<
    Pick<
      ProcurementJourneyContext,
      "step" | "ids" | "data" | "restrictions" | "confirmations" | "status"
    >
  >,
  event?: ProcurementJourneyEventName
): ProcurementJourneyContext {
  const next: ProcurementJourneyContext = {
    ...context,
    ...patch,
    ids: patch.ids ? { ...context.ids, ...patch.ids } : context.ids,
    data: patch.data ? { ...context.data, ...patch.data } : context.data,
  };
  return event
    ? recordProcurementJourneyEvent(next, event, { step: patch.step })
    : next;
}

/** Reabre um recibo concluído exclusivamente a partir do resultado persistido pelo servidor. */
export function restorePersistedPurchaseList(
  list: CompraListaPersistida,
): ProcurementJourneyContext | null {
  const result = list.resultado;
  if (!result || typeof result !== "object") return null;
  const rawOrders = Array.isArray(result.pedidos) ? result.pedidos : [];
  const expectedOrders = Number(result.pedidos_criados);
  if (!rawOrders.length || (Number.isFinite(expectedOrders) && expectedOrders !== rawOrders.length)) return null;
  const orders: NonNullable<ProcurementJourneyData["pedidosCriados"]> = [];
  const snapshots: NonNullable<ProcurementJourneyData["itensPedidoSnapshot"]> = [];

  for (const rawOrder of rawOrders) {
    if (!rawOrder || typeof rawOrder !== "object") return null;
    const order = rawOrder as Record<string, unknown>;
    const id = Number(order.id);
    const ataId = Number(order.ata_id);
    if (!Number.isFinite(id) || !Number.isFinite(ataId)) return null;
    orders.push({
      id,
      ataId,
      numero: String(order.numero_pedido ?? `Pedido ${id}`),
    });
    if (!Array.isArray(order.itensPedidoSnapshot) || !order.itensPedidoSnapshot.length) return null;
    const orderSnapshots: NonNullable<ProcurementJourneyData["itensPedidoSnapshot"]> = [];
    for (const rawItem of order.itensPedidoSnapshot) {
      if (!rawItem || typeof rawItem !== "object") return null;
      const item = rawItem as Record<string, unknown>;
      const itemAtaId = Number(item.itemAtaId);
      const itemAta = Number(item.ataId ?? ataId);
      const quantidade = Number(item.quantidade);
      const valorUnitario = Number(item.valorUnitario);
      if (!Number.isFinite(itemAtaId) || !Number.isFinite(itemAta) ||
          itemAta !== ataId || !Number.isFinite(quantidade) || quantidade <= 0 ||
          !Number.isFinite(valorUnitario) || typeof item.descricao !== "string" ||
          typeof item.numeroAta !== "string") return null;
      orderSnapshots.push({
        itemAtaId,
        ataId: itemAta,
        quantidade,
        descricao: String(item.descricao ?? "Item sem descrição"),
        itemNumero: String(item.itemNumero ?? "—"),
        unidade: String(item.unidade ?? "—"),
        valorUnitario,
        fornecedor: String(item.fornecedor ?? "Fornecedor não informado"),
        numeroAta: String(item.numeroAta ?? "Ata não informada"),
      });
    }
    snapshots.push(...orderSnapshots);
  }
  if (orders.length !== rawOrders.length || !snapshots.length) return null;

  const context = createProcurementJourney("pedido", "lista-persistida", {
    ids: {
      orgaoId: list.orgao_solicitante_id,
      unidadeId: list.unidade_organizacional_id,
    },
    data: {
      numeroPedido: list.numero_lista,
      requestId: list.request_id,
      listaCompraId: list.id,
      orgaoNome: typeof result.orgaoNome === "string" ? result.orgaoNome : null,
      unidadeNome: typeof result.unidadeNome === "string" ? result.unidadeNome : null,
      pedidosCriados: orders,
      itensPedidoSnapshot: snapshots,
      snapshotCompleto: true,
      resumo: `Lista ${list.numero_lista} já gravada com ${orders.length} pedido(s)-filho.`,
      protocolo: `LISTA-${list.id}`,
    },
  });
  return updateProcurementJourney(context, { step: "resultado", status: "completed" });
}

export function isProcurementJourneyExpired(
  context: Pick<ProcurementJourneyContext, "expiresAt">,
  now: Date = new Date()
): boolean {
  return new Date(context.expiresAt).getTime() <= now.getTime();
}

export function serializeProcurementJourney(
  context: ProcurementJourneyContext
): string {
  return JSON.stringify(context);
}

export function restoreProcurementJourney(
  serialized: string,
  now: Date = new Date()
): ProcurementJourneyContext | null {
  try {
    const parsed = JSON.parse(serialized) as ProcurementJourneyContext;
    if (
      !parsed ||
      typeof parsed.journeyId !== "string" ||
      typeof parsed.type !== "string" ||
      !Array.isArray(parsed.events) ||
      parsed.status === "completed" ||
      parsed.status === "cancelled" ||
      isProcurementJourneyExpired(parsed, now)
    ) {
      return null;
    }
    return recordProcurementJourneyEvent(parsed, "retomada", { at: now });
  } catch {
    return null;
  }
}

export const PROCUREMENT_JOURNEY_STORAGE_KEY =
  "matrixia:compras:jornada-ativa";

export function saveProcurementJourney(context: ProcurementJourneyContext): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(
    PROCUREMENT_JOURNEY_STORAGE_KEY,
    serializeProcurementJourney(context)
  );
}

export function loadProcurementJourney(
  now: Date = new Date()
): ProcurementJourneyContext | null {
  if (typeof window === "undefined") return null;
  const serialized = window.sessionStorage.getItem(
    PROCUREMENT_JOURNEY_STORAGE_KEY
  );
  if (!serialized) return null;
  const context = restoreProcurementJourney(serialized, now);
  if (!context)
    window.sessionStorage.removeItem(PROCUREMENT_JOURNEY_STORAGE_KEY);
  return context;
}

export function clearProcurementJourney(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(PROCUREMENT_JOURNEY_STORAGE_KEY);
}

const URL_JOURNEY_TYPES = new Set<ProcurementJourneyType>([
  "saldo", "ajuste_saldo", "reconciliacao", "pedido", "enviar_pedido",
  "ajustar_itens", "responder_devolucao", "aprovacao", "entrega",
  "previsao_entrega", "consumo", "liberacao_reserva", "encerramento", "estorno", "cancelamento", "pendencia",
]);

export function parseProcurementJourneyUrl(
  pathname: string,
  search: string
): ProcurementJourneyRequest | null {
  const match = pathname.match(/(?:^|\/)compras\/([a-z_]+)\/?$/);
  const routeType = match?.[1];
  const type = (routeType === "recebimentos" ? "entrega" : routeType) as
    | ProcurementJourneyType
    | undefined;
  if (!type || !URL_JOURNEY_TYPES.has(type)) return null;
  const params = new URLSearchParams(search);
  const ids: ProcurementJourneyIds = {};
  for (const key of ["pedido", "ata", "item", "estorno", "ocorrencia"] as const) {
    const value = params.get(key);
    if (value === null) continue;
    if (!/^\d+$/.test(value) || Number(value) <= 0) return null;
    const id = Number(value);
    if (key === "pedido") ids.pedidoId = id;
    if (key === "ata") ids.ataId = id;
    if (key === "item") ids.itemId = id;
    if (key === "estorno") ids.estornoId = id;
    if (key === "ocorrencia") ids.ocorrenciaId = id;
  }
  const reserva = params.get("reserva");
  if (reserva !== null) {
    if (!/^[0-9a-f-]{8,}$/i.test(reserva)) return null;
    ids.reservaId = reserva;
  }
  return { type, ids };
}

export function procurementJourneyUrl(
  type: ProcurementJourneyType,
  ids: ProcurementJourneyIds = {},
  basePath = "/matrixia/"
): string {
  const params = new URLSearchParams();
  if (ids.pedidoId) params.set("pedido", String(ids.pedidoId));
  if (ids.ataId) params.set("ata", String(ids.ataId));
  if (ids.itemId) params.set("item", String(ids.itemId));
  if (ids.estornoId) params.set("estorno", String(ids.estornoId));
  if (ids.ocorrenciaId) params.set("ocorrencia", String(ids.ocorrenciaId));
  if (ids.reservaId) params.set("reserva", ids.reservaId);
  const root = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const routeType = type === "entrega" ? "recebimentos" : type;
  const query = params.toString();
  return `${root}compras/${routeType}${query ? `?${query}` : ""}`;
}

// ---------------------------------------------------------------------------
// Catálogo de jornadas e trilha de passos
// ---------------------------------------------------------------------------

export const JOURNEY_LABEL: Record<ProcurementJourneyType, string> = {
  saldo: "Consultar saldo e execução",
  ajuste_saldo: "Ajustar saldo com justificativa",
  reconciliacao: "Reconciliar saldos das atas",
  pedido: "Abrir pedido",
  enviar_pedido: "Enviar pedido para aprovação",
  ajustar_itens: "Ajustar itens do pedido",
  responder_devolucao: "Responder devolução",
  aprovacao: "Decidir pedido",
  entrega: "Registrar entrega",
  previsao_entrega: "Atualizar previsão de entrega",
  consumo: "Conciliar consumo",
  liberacao_reserva: "Liberar reserva",
  encerramento: "Encerrar pedido",
  estorno: "Tratar estorno",
  cancelamento: "Cancelar pedido",
  pendencia: "Tratar pendência",
};

export type JourneyStep = { id: string; label: string };

export function journeySteps(type: ProcurementJourneyType): JourneyStep[] {
  switch (type) {
    case "saldo":
      return [
        { id: "item", label: "Item" },
        { id: "resultado", label: "Execução" },
      ];
    case "ajuste_saldo":
      return [
        { id: "item", label: "Item" },
        { id: "novo_saldo", label: "Novo saldo" },
        { id: "justificativa", label: "Justificativa" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "reconciliacao":
      return [
        { id: "escopo", label: "Escopo" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "pedido":
      return [
        { id: "itens", label: "Itens" },
        { id: "orgao", label: "Órgão" },
        { id: "unidade", label: "Unidade" },
        { id: "prazo", label: "Prazo" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "enviar_pedido":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "conferencia", label: "Conferência" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "ajustar_itens":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "itens", label: "Itens" },
        { id: "revisao", label: "Revisão" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "responder_devolucao":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "decisao", label: "Resposta" },
        { id: "justificativa", label: "Justificativa" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "aprovacao":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "conferencia", label: "Conferência" },
        { id: "decisao", label: "Decisão" },
        { id: "justificativa", label: "Justificativa" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "entrega":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "itens", label: "Conferência" },
        { id: "divergencia", label: "Divergência" },
        { id: "documento", label: "Documento" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "previsao_entrega":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "nova_data", label: "Nova previsão" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "consumo":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "lancamentos", label: "Consumo" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "liberacao_reserva":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "reserva", label: "Reserva" },
        { id: "justificativa", label: "Motivo" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "encerramento":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "conferencia", label: "Conferência" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "estorno":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "itens", label: "Itens" },
        { id: "justificativa", label: "Justificativa" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "cancelamento":
      return [
        { id: "pedido", label: "Pedido" },
        { id: "justificativa", label: "Justificativa" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
    case "pendencia":
      return [
        { id: "selecao", label: "Seleção" },
        { id: "detalhe", label: "Detalhe" },
        { id: "confirmacao", label: "Confirmação" },
        { id: "resultado", label: "Recibo" },
      ];
  }
}

/** Etapas que não coletam dado e por isso não aparecem na trilha. */
const DECISION_STEPS = new Set(["resultado"]);

export function visibleSteps(type: ProcurementJourneyType): JourneyStep[] {
  return journeySteps(type).filter(step => !DECISION_STEPS.has(step.id));
}

// ---------------------------------------------------------------------------
// Saldos
// ---------------------------------------------------------------------------

export type ItemBalance = {
  item: ItemAta;
  ata: Ata | null;
  contracted: number;
  reserved: number;
  consumed: number;
  stored: number | null;
  available: number;
  availablePercent: number;
  critical: boolean;
  divergent: boolean;
};

const ACTIVE_RESERVATION = new Set(["ATIVA", "RESERVADA"]);

function reservationQuantity(
  itemAtaId: number,
  data: AtasWorkspaceData,
  afterDate?: string | null,
): number {
  return data.reservas
    .filter(
      row =>
        Number(row.item_ata_id) === Number(itemAtaId) &&
        ACTIVE_RESERVATION.has(String(row.status ?? "").toUpperCase())
    )
    .reduce((sum, row) => {
      const consumed = afterDate
        ? data.consumos
            .filter(consumption => Number(consumption.item_pedido_id) === Number(row.item_pedido_id))
            .filter(consumption => String(consumption.data_consumo).slice(0, 10) > afterDate)
            .reduce((quantity, consumption) => quantity + Number(consumption.quantidade || 0), 0)
        : 0;
      return sum + Math.max(0, Number(row.quantidade || 0) - consumed);
    }, 0);
}

function consumptionQuantity(
  itemAtaId: number,
  data: AtasWorkspaceData,
  afterDate?: string | null
): number {
  return data.consumos
    .filter(row => Number(row.item_ata_id) === Number(itemAtaId))
    .filter(row => !afterDate || String(row.data_consumo).slice(0, 10) > afterDate)
    .reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
}

export function itemBalance(
  item: ItemAta,
  data: AtasWorkspaceData
): ItemBalance {
  const contracted = Number(item.quantidade_contratada || 0);
  const canonical = data.saldosCanonicos?.find(row => Number(row.item_ata_id) === Number(item.id));
  const opening = item.saldo_abertura_quantidade === null || item.saldo_abertura_quantidade === undefined
    ? contracted
    : Number(item.saldo_abertura_quantidade);
  const openingDate = item.data_saldo_abertura ?? null;
  const reserved = canonical ? Number(canonical.reservado_qtd) : reservationQuantity(item.id, data, openingDate);
  const consumed = canonical ? Number(canonical.consumido_qtd_operacional) : consumptionQuantity(item.id, data, openingDate);
  const stored = canonical
    ? Number(canonical.saldo_armazenado_qtd)
    :
    item.saldo_quantidade === null || item.saldo_quantidade === undefined
      ? null
      : Number(item.saldo_quantidade);
  // A execução agregada legada é metadado histórico, não um movimento a deduzir.
  // O saldo de abertura já reflete essa execução; apenas consumos posteriores à
  // extração e reservas ativas reduzem a disponibilidade operacional.
  const computed = Math.max(0, opening - reserved - consumed);
  const hasOpeningSnapshot = item.saldo_abertura_quantidade !== null && item.saldo_abertura_quantidade !== undefined;
  const expectedStored = hasOpeningSnapshot
    ? Math.max(0, opening - consumed)
    : computed;
  const available = canonical
    ? Math.max(0, Number(canonical.saldo_derivado_qtd))
    : hasOpeningSnapshot ? computed : stored ?? computed;
  const availablePercent = contracted
    ? Math.max(0, Math.min(100, (available / contracted) * 100))
    : 0;
  return {
    item,
    ata: data.atas.find(row => row.id === item.ata_id) ?? null,
    contracted,
    reserved,
    consumed,
    stored,
    available,
    availablePercent,
    critical: contracted > 0 && availablePercent <= 20,
    divergent: canonical
      ? canonical.reconciliacao_status !== "CANDIDATO_RECONCILIADO" || Math.abs(Number(canonical.divergencia_qtd)) > 0.0001
      : stored !== null && Math.abs(stored - expectedStored) > 0.0001,
  };
}

export type BalanceAdjustmentCheck = {
  ok: boolean;
  issues: ProcurementIssue[];
  floor: number;
  ceiling: number;
  suggestion: number;
  delta: number;
};

/**
 * O operador informa o saldo líquido disponível. Reservas e consumo já são
 * descontados na fórmula; não devem ser somados novamente como piso.
 */
export function analyzeBalanceAdjustment(
  item: ItemAta,
  data: AtasWorkspaceData,
  next: number
): BalanceAdjustmentCheck {
  const balance = itemBalance(item, data);
  const opening = item.saldo_abertura_quantidade == null
    ? balance.contracted
    : Number(item.saldo_abertura_quantidade);
  const hasOpening = item.saldo_abertura_quantidade != null;
  const floor = hasOpening ? 0 : balance.reserved;
  const ceiling = hasOpening
    ? Math.max(0, opening - balance.reserved - balance.consumed)
    : balance.contracted;
  const issues: ProcurementIssue[] = [];

  if (!Number.isFinite(next)) {
    issues.push({
      id: "invalido",
      tone: "danger",
      title: "Informe um número para o novo saldo",
      detail: "O ajuste aceita apenas quantidades numéricas.",
      solution: `Digite um valor entre ${floor} e ${ceiling}.`,
      action: null,
    });
  } else if (next < floor) {
    issues.push({
      id: "abaixo_comprometido",
      tone: "danger",
      title: "O saldo disponível não pode ser negativo",
      detail: hasOpening
        ? `O saldo informado é líquido, depois de reservas e consumo. Não pode ser menor que ${floor}.`
        : `O saldo armazenado não pode ficar abaixo das reservas ativas (${floor}).`,
      solution: `Use ${floor} ou mais. Se o saldo real é menor, revise os registros operacionais antes de ajustar.`,
      action: null,
    });
  } else if (next > ceiling) {
    issues.push({
      id: "acima_contratado",
      tone: "danger",
      title: "O novo saldo superaria o limite disponível calculado",
      detail: hasOpening
        ? `O limite é ${ceiling}, depois de considerar a abertura, as reservas ainda não consumidas e o consumo posterior.`
        : `O saldo armazenado não pode superar as ${ceiling} unidades contratadas.`,
      solution: `Use no máximo ${ceiling}. O ajuste será auditado e não alterará os consumos registrados.`,
      action: null,
    });
  }

  return {
    ok: issues.length === 0,
    issues,
    floor,
    ceiling,
    suggestion: Math.max(floor, Math.min(ceiling, balance.available)),
    delta: next - balance.available,
  };
}

// ---------------------------------------------------------------------------
// Pedidos: progresso, riscos e pré-condições
// ---------------------------------------------------------------------------

export type OrderItemProgress = {
  item: ItemPedido;
  ataItem: ItemAta | null;
  requested: number;
  delivered: number;
  consumed: number;
  pendingDelivery: number;
  pendingConsumption: number;
  value: number;
};

export type OrderItemAdjustmentInput = {
  itemPedidoId: number;
  requested: number;
  quantity: number;
  available?: number | null;
};

export type OrderItemAdjustmentCheck = {
  ok: boolean;
  changed: boolean;
  issues: Array<{ id: string; title: string; detail: string }>;
};

export function validateOrderItemAdjustment(
  items: OrderItemAdjustmentInput[],
  draft: boolean,
  justification = ""
): OrderItemAdjustmentCheck {
  const issues: OrderItemAdjustmentCheck["issues"] = [];
  if (!items.length) {
    issues.push({
      id: "sem_itens",
      title: "O pedido não tem itens para ajustar",
      detail: "Atualize os dados do pedido ou encaminhe a inconsistência ao suporte.",
    });
  }
  for (const item of items) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      issues.push({
        id: `quantidade_${item.itemPedidoId}`,
        title: "A quantidade precisa ser maior que zero",
        detail: `Revise a quantidade do item ${item.itemPedidoId}.`,
      });
    } else if (
      item.available !== undefined &&
      item.available !== null &&
      item.quantity > item.available
    ) {
      issues.push({
        id: `saldo_${item.itemPedidoId}`,
        title: "A quantidade proposta supera o saldo disponível",
        detail: `O item ${item.itemPedidoId} tem ${item.available} unidade(s) disponíveis. Reduza a quantidade ou atualize a consulta de saldo.`,
      });
    }
  }
  const changed = items.some(item => item.quantity !== item.requested);
  if (items.length && !changed) {
    issues.push({
      id: "sem_alteracao",
      title: "Nenhuma quantidade foi alterada",
      detail: "Altere ao menos um item ou encerre a jornada sem gravar.",
    });
  }
  if (!draft && justification.trim().length < 10) {
    issues.push({
      id: "justificativa",
      title: "A justificativa está incompleta",
      detail: "Ajustes fora do rascunho exigem justificativa com pelo menos 10 caracteres.",
    });
  }
  return { ok: issues.length === 0, changed, issues };
}

export function orderProgress(
  pedidoId: number,
  data: AtasWorkspaceData
): OrderItemProgress[] {
  return data.itensPedidos
    .filter(item => Number(item.pedido_id) === Number(pedidoId))
    .map(item => {
      const requested = Number(item.quantidade_solicitada || 0);
      const delivered = data.entregasItens
        .filter(row => Number(row.item_pedido_id) === Number(item.id))
        .reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
      const consumed = data.consumos
        .filter(row => Number(row.item_pedido_id) === Number(item.id))
        .reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
      return {
        item,
        ataItem: data.itens.find(row => row.id === item.item_ata_id) ?? null,
        requested,
        delivered,
        consumed,
        pendingDelivery: Math.max(0, requested - delivered),
        pendingConsumption: Math.max(0, delivered - consumed),
        value: Number(item.valor_total || 0),
      };
    });
}

export function activeReservationsOf(
  pedidoId: number,
  data: AtasWorkspaceData
): number {
  return data.reservas
    .filter(
      row =>
        Number(row.pedido_id) === Number(pedidoId) &&
        ACTIVE_RESERVATION.has(String(row.status ?? "").toUpperCase())
    )
    .reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
}

export function blockingOccurrencesOf(
  pedidoId: number,
  data: AtasWorkspaceData
): PedidoOcorrencia[] {
  return data.ocorrencias.filter(
    row => Number(row.pedido_id) === Number(pedidoId) && row.bloqueante && !row.resolvida
  );
}

export function pendingReversalsOf(
  pedidoId: number,
  data: AtasWorkspaceData
) {
  return data.estornos.filter(
    row => Number(row.pedido_id) === Number(pedidoId) && row.status === "PENDENTE"
  );
}

export type ProcurementIssueAction =
  | "resolver_pendencia"
  | "abrir_saldo"
  | "abrir_entrega"
  | "abrir_consumo"
  | "abrir_encerramento"
  | "abrir_saldos"
  | "atualizar"
  | null;

export type ProcurementIssue = {
  id: string;
  tone: "danger" | "warning" | "info";
  title: string;
  detail: string;
  solution: string;
  action: ProcurementIssueAction;
};

const APPROVAL_STATES = ["ENVIADO_PARA_ANALISE", "EM_ANALISE"];
const RECEIPT_STATES = [
  "APROVADO",
  "EM_RECEBIMENTO",
  "PARCIALMENTE_RECEBIDO",
  "COM_DIVERGENCIA",
];
const CONSUMPTION_STATES = [...RECEIPT_STATES, "RECEBIDO"];
const EDITABLE_STATES = ["RASCUNHO", "ENVIADO_PARA_ANALISE", "EM_ANALISE", "DEVOLVIDO"];

export type OrderPurpose =
  | "aprovacao"
  | "entrega"
  | "consumo"
  | "encerramento"
  | "estorno"
  | "cancelamento";

/** Pré-condições que as RPCs do pedido aplicam, traduzidas para o console. */
export function orderIssues(
  pedido: Pedido,
  data: AtasWorkspaceData,
  purpose: OrderPurpose
): ProcurementIssue[] {
  const state = pedidoEstado(pedido);
  const progress = orderProgress(pedido.id, data);
  const blocking = blockingOccurrencesOf(pedido.id, data);
  const reservations = activeReservationsOf(pedido.id, data);
  const issues: ProcurementIssue[] = [];
  const number = orderLabel(pedido);

  if (state === "ESTADO_DESCONHECIDO") {
    issues.push({
      id: "estado",
      tone: "danger",
      title: "O estado deste pedido não é reconhecido",
      detail: `${number} tem um estado fora da máquina de estados canônica.`,
      solution:
        "Atualize os dados e confira o histórico do pedido antes de decidir. Se persistir, encaminhe à TI com o número do pedido.",
      action: "atualizar",
    });
    return issues;
  }

  if (!progress.length) {
    issues.push({
      id: "sem_itens",
      tone: "danger",
      title: "O pedido não tem itens válidos",
      detail: "Sem itens não há saldo a reservar, entregar ou conciliar.",
      solution: "Devolva o pedido ao solicitante para incluir itens antes de continuar.",
      action: null,
    });
  }

  const stateIssues: Partial<Record<OrderPurpose, { allowed: string[]; title: string; solution: string }>> = {
    aprovacao: {
      allowed: APPROVAL_STATES,
      title: "Este pedido não está na fila de aprovação",
      solution:
        "Somente pedidos enviados para análise podem ser aprovados, devolvidos ou rejeitados. Atualize a lista para ver a situação atual.",
    },
    entrega: {
      allowed: RECEIPT_STATES,
      title: "Este pedido não pode receber entrega agora",
      solution:
        "A entrega só é registrada depois da aprovação. Aprove o pedido e volte a conferir o recebimento.",
    },
    consumo: {
      allowed: CONSUMPTION_STATES,
      title: "O consumo só é conciliado em pedido aprovado",
      solution:
        "Aprove o pedido e registre o recebimento antes de conciliar o consumo.",
    },
    encerramento: {
      allowed: ["RECEBIDO"],
      title: "Este pedido ainda não pode ser encerrado",
      solution:
        "O encerramento exige recebimento integral e consumo conciliado. Conclua o recebimento primeiro.",
    },
    estorno: {
      allowed: ["APROVADO"],
      title: "O estorno só é solicitado em pedido aprovado e sem execução",
      solution:
        "Pedidos com entrega exigem devolução formal. Confira a situação do pedido na lista antes de continuar.",
    },
    cancelamento: {
      allowed: EDITABLE_STATES,
      title: "Este pedido não pode mais ser cancelado",
      solution:
        "Pedidos aprovados ou com entrega exigem estorno ou devolução formal. Consulte a situação atual do pedido.",
    },
  };

  const stateIssue = stateIssues[purpose];
  if (stateIssue && !stateIssue.allowed.includes(state)) {
    issues.push({
      id: "estado",
      tone: "danger",
      title: stateIssue.title,
      detail: `${number} está em "${pedidoEstadoLabel(state)}".`,
      solution: stateIssue.solution,
      action: "atualizar",
    });
  }

  if (blocking.length) {
    issues.push({
      id: "pendencia",
      tone: "danger",
      title: `${blocking.length} pendência${blocking.length > 1 ? "s" : ""} bloqueante${blocking.length > 1 ? "s" : ""} em aberto`,
      detail: `O pedido ${number} tem ocorrência que precisa ser resolvida: ${blocking[0].descricao}`,
      solution:
        "Resolva a pendência na jornada de pendências. O estado do pedido é recalculado pelo banco na mesma transação.",
      action: "resolver_pendencia",
    });
  }

  if (purpose === "aprovacao") {
    progress.forEach(row => {
      if (!row.ataItem) {
        issues.push({
          id: `item-${row.item.id}`,
          tone: "danger",
          title: "Item da ata não localizado",
          detail: `O item #${row.item.item_ata_id} do pedido ${number} não está no snapshot autorizado.`,
          solution:
            "Atualize os dados. Se o item continuar ausente, o pedido precisa de correção administrativa antes da decisão.",
          action: "atualizar",
        });
        return;
      }
      const available = itemBalance(row.ataItem, data).available;
      if (row.requested > available) {
        issues.push({
          id: `saldo-${row.item.id}`,
          tone: "danger",
          title: `Saldo insuficiente para ${row.ataItem?.descricao || `item #${row.item.item_ata_id}`}`,
          detail: `Solicitado ${row.requested} · disponível ${available}. A aprovação criaria reserva acima do saldo utilizável.`,
          solution:
            "Devolva o pedido ao solicitante para reduzir a quantidade, ou ajuste o saldo documentalmente antes de aprovar.",
          action: "abrir_saldo",
        });
      }
    });
  }

  if (purpose === "entrega") {
    const pending = progress.filter(row => row.pendingDelivery > 0);
    if (progress.length && !pending.length) {
      issues.push({
        id: "nada_pendente",
        tone: "warning",
        title: "Todos os itens já foram entregues",
        detail: "Não há quantidade pendente de entrega neste pedido.",
        solution:
          "Siga para a conciliação de consumo ou para o encerramento, conforme a situação do pedido.",
        action: "abrir_consumo",
      });
    }
    if (pedido.data_prevista_entrega && daysLate(pedido.data_prevista_entrega) > 0) {
      issues.push({
        id: "atraso",
        tone: "warning",
        title: `Entrega atrasada há ${daysLate(pedido.data_prevista_entrega)} dia(s)`,
        detail: `O prazo previsto era ${formatDateBR(pedido.data_prevista_entrega)}.`,
        solution:
          "Registre a conferência do que chegou e abra divergência de ATRASO quando o saldo pendente continuar.",
        action: null,
      });
    }
  }

  if (purpose === "consumo") {
    if (!progress.some(row => row.delivered > 0)) {
      issues.push({
        id: "sem_entrega",
        tone: "danger",
        title: "Nenhuma entrega registrada neste pedido",
        detail: "O consumo precisa estar vinculado a uma entrega conferida.",
        solution: "Registre o recebimento antes de conciliar o consumo.",
        action: "abrir_entrega",
      });
    } else if (!progress.some(row => row.pendingConsumption > 0)) {
      issues.push({
        id: "conciliado",
        tone: "warning",
        title: "O consumo já está conciliado para todos os itens",
        detail: "Não há quantidade recebida pendente de conciliação.",
        solution: "Se o pedido estiver recebido, siga para o encerramento.",
        action: "abrir_encerramento",
      });
    }
  }

  if (purpose === "encerramento") {
    if (reservations > 0) {
      issues.push({
        id: "reserva",
        tone: "danger",
        title: "Ainda há reserva ativa",
        detail: `${reservations} unidade(s) continuam reservadas. O banco recusa o encerramento enquanto a reserva existir.`,
        solution: "Concilie o consumo para baixar a reserva e depois encerre o pedido.",
        action: "abrir_consumo",
      });
    }
    const pendingConsumption = progress.filter(row => row.pendingConsumption > 0);
    if (pendingConsumption.length) {
      issues.push({
        id: "consumo_pendente",
        tone: "danger",
        title: `${pendingConsumption.length} item(ns) com consumo não conciliado`,
        detail: `Há ${pendingConsumption.reduce((sum, row) => sum + row.pendingConsumption, 0)} unidade(s) entregues sem baixa de consumo.`,
        solution: "Concilie o consumo dos itens entregues antes de encerrar.",
        action: "abrir_consumo",
      });
    }
    const pendingDelivery = progress.filter(row => row.pendingDelivery > 0);
    if (pendingDelivery.length) {
      issues.push({
        id: "entrega_pendente",
        tone: "danger",
        title: `${pendingDelivery.length} item(ns) com entrega pendente`,
        detail: `Faltam ${pendingDelivery.reduce((sum, row) => sum + row.pendingDelivery, 0)} unidade(s) para completar o recebimento.`,
        solution:
          "Registre a entrega restante ou formalize a devolução do saldo pendente antes de encerrar.",
        action: "abrir_entrega",
      });
    }
  }

  return issues;
}

export function hasBlockingIssue(issues: ProcurementIssue[]): boolean {
  return issues.some(issue => issue.tone === "danger");
}

export function canCloseOrder(pedido: Pedido, data: AtasWorkspaceData): boolean {
  return !hasBlockingIssue(orderIssues(pedido, data, "encerramento"));
}

// ---------------------------------------------------------------------------
// Situação do dia
// ---------------------------------------------------------------------------

export type DeskSummary = {
  criticalBalances: number;
  totalItems: number;
  availableUnits: number;
  approvals: number;
  receipts: number;
  lateDeliveries: number;
  blockingIssues: number;
  readyToClose: number;
  pendingReversals: number;
};

export function deskSummary(
  data: AtasWorkspaceData,
  today: string = todayISO()
): DeskSummary {
  const balances = data.itens.map(item => itemBalance(item, data));
  const pedidos = data.pedidos;
  const lateDeliveries = pedidos.filter(
    pedido =>
      pedido.data_prevista_entrega &&
      pedido.data_prevista_entrega < today &&
      RECEIPT_STATES.includes(pedidoEstado(pedido)) &&
      orderProgress(pedido.id, data).some(row => row.pendingDelivery > 0)
  ).length;
  const receipts = pedidos.filter(pedido =>
    RECEIPT_STATES.includes(pedidoEstado(pedido))
  ).length;
  return {
    criticalBalances: balances.filter(row => row.critical).length,
    totalItems: balances.length,
    availableUnits: balances.reduce((sum, row) => sum + row.available, 0),
    approvals: pedidos.filter(pedido =>
      APPROVAL_STATES.includes(pedidoEstado(pedido))
    ).length,
    receipts,
    lateDeliveries,
    blockingIssues: data.ocorrencias.filter(row => row.bloqueante && !row.resolvida)
      .length,
    readyToClose: pedidos.filter(
      pedido => pedidoEstado(pedido) === "RECEBIDO" && canCloseOrder(pedido, data)
    ).length,
    pendingReversals: data.estornos.filter(row => row.status === "PENDENTE").length,
  };
}

/** Próximo passo recomendado para o pedido, em linguagem de tarefa. */
export function nextStepForOrder(
  pedido: Pedido,
  data: AtasWorkspaceData
): { label: string; journey: ProcurementJourneyType | null } {
  const state = pedidoEstado(pedido);
  const blocking = blockingOccurrencesOf(pedido.id, data);
  if (blocking.length) return { label: "Resolver pendência", journey: "pendencia" };
  switch (state) {
    case "RASCUNHO":
      return { label: "Revisar e enviar", journey: null };
    case "DEVOLVIDO":
      return { label: "Corrigir solicitação", journey: null };
    case "ENVIADO_PARA_ANALISE":
    case "EM_ANALISE":
      return { label: "Decidir pedido", journey: "aprovacao" };
    case "APROVADO":
    case "EM_RECEBIMENTO":
    case "PARCIALMENTE_RECEBIDO":
    case "COM_DIVERGENCIA":
      return { label: "Acompanhar recebimento no módulo do almoxarifado", journey: null };
    case "RECEBIDO":
      return canCloseOrder(pedido, data)
        ? { label: "Encerrar pedido", journey: "encerramento" }
        : { label: "Conciliar consumo", journey: "consumo" };
    default:
      return { label: "Consultar situação", journey: null };
  }
}

export function nextQueuedOrder(
  data: AtasWorkspaceData,
  currentOrderId: number,
  journeyType: ProcurementJourneyType,
  allowedOrderIds: number[] = [],
  completedOrderIds: number[] = []
): Pedido | null {
  if (journeyType !== "aprovacao" || allowedOrderIds.length === 0) return null;
  return data.pedidos
    .filter(pedido =>
      pedido.id !== currentOrderId &&
      !completedOrderIds.includes(pedido.id) &&
      allowedOrderIds.includes(pedido.id) &&
      APPROVAL_STATES.includes(pedidoEstado(pedido))
    )
    .sort((a, b) => {
      const left = a.created_at ?? a.data_solicitacao ?? "";
      const right = b.created_at ?? b.data_solicitacao ?? "";
      return left.localeCompare(right) || a.id - b.id;
    })[0] ?? null;
}

// ---------------------------------------------------------------------------
// Rótulos e buscas
// ---------------------------------------------------------------------------

export function normalizeText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function orderLabel(pedido: Pedido): string {
  return pedido.numero_pedido?.trim() || `Pedido #${pedido.id}`;
}

export function ataLabel(ata: Ata | null | undefined): string {
  return ata?.numero_ata ? `Ata ${ata.numero_ata}` : "Ata não localizada";
}

export function itemLabel(item: ItemAta | null | undefined): string {
  if (!item) return "Item não localizado";
  return `${item.item_numero} · ${item.descricao}`;
}

export function searchAtas(
  atas: Ata[],
  term: string,
  limit = 6
): Ata[] {
  const needle = normalizeText(term);
  const rows = atas.filter(ata => {
    if (ata.situacao && /encerrad|cancelad|suspens/i.test(ata.situacao)) return false;
    if (!needle) return true;
    return normalizeText(
      `${ata.numero_ata} ${ata.objeto ?? ""} ${ata.processo_administrativo ?? ""} ${ata.numero_pregao ?? ""}`
    ).includes(needle);
  });
  return rows.slice(0, limit);
}

export function searchItems(
  data: AtasWorkspaceData,
  term: string,
  ataId: number | null | undefined,
  limit = 8
): ItemAta[] {
  const needle = normalizeText(term);
  const rows = data.itens.filter(item => {
    if (ataId && item.ata_id !== ataId) return false;
    const balance = itemBalance(item, data);
    if (balance.available <= 0) return false;
    const ata = data.atas.find(row => row.id === item.ata_id);
    if (!ata) return false;
    if (ata.situacao && /encerrad|cancelad|suspens|vencid/i.test(ata.situacao)) return false;
    if (ata.data_fim_vigencia && ata.data_fim_vigencia < todayISO()) return false;
    if (!needle) return true;
    const supplier = data.fornecedores.find(row => row.id === ata.fornecedor_id);
    return normalizeText(
      `${item.item_numero} ${item.descricao} ${item.descricao_detalhada ?? ""} ${item.especificacao_tecnica ?? ""} ${ata.numero_ata} ${ata.numero_contratacao ?? ""} ${supplier?.razao_social ?? ""} ${supplier?.nome_fantasia ?? ""}`
    ).includes(needle);
  });
  return rows.slice(0, limit);
}

export function searchOrders(
  data: AtasWorkspaceData,
  term: string,
  states: string[] | null,
  limit = 8
): Pedido[] {
  const needle = normalizeText(term);
  return data.pedidos
    .filter(pedido => {
      if (states && !states.includes(pedidoEstado(pedido))) return false;
      if (!needle) return true;
      const ata = data.atas.find(row => row.id === pedido.ata_id);
      return normalizeText(
        `${pedido.numero_pedido ?? ""} ${pedido.id} ${ata?.numero_ata ?? ""}`
      ).includes(needle);
    })
    .sort((a, b) => b.id - a.id)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Datas e números
// ---------------------------------------------------------------------------

export function todayISO(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function daysLate(
  date: string | null | undefined,
  now: Date = new Date()
): number {
  if (!date) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date));
  if (!match) return 0;
  const due = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    12
  );
  const reference = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12
  );
  const diff = reference.getTime() - due.getTime();
  return diff > 0 ? Math.round(diff / 86_400_000) : 0;
}

export function formatDateBR(value: string | null | undefined): string {
  if (!value) return "Não informada";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return "Data inválida";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

// ---------------------------------------------------------------------------
// Tradução dos erros das RPCs
// ---------------------------------------------------------------------------

export type ProcurementFriendlyError = {
  title: string;
  detail: string;
  solution: string;
  action: ProcurementIssueAction;
  permission: boolean;
};

type ErrorRule = {
  test: RegExp;
  error: ProcurementFriendlyError;
};

const ERROR_RULES: ErrorRule[] = [
  {
    test: /sem permiss[aã]o|n[aã]o autorizado|usu[aá]rio ou tenant n[aã]o identificado|sess[aã]o autenticada obrigat[oó]ria|sem acesso ao tenant|usu[aá]rio autenticado n[aã]o encontrado|usu[aá]rio ou munic[ií]pio n[aã]o identificado/i,
    error: {
      title: "Seu perfil não pode executar esta operação",
      detail:
        "A Central de Compras restringe saldos, aprovações e recebimentos aos perfis autorizados do município.",
      solution:
        "Peça ao responsável pela Central para liberar seu acesso em Governança. A jornada pode continuar quando a permissão for concedida.",
      action: null,
      permission: true,
    },
  },
  {
    test: /^(?:SQLSTATE[ :])?(?:40001|40P01|23505|55P03)$/i,
    error: {
      title: "A operação encontrou uma alteração concorrente",
      detail: "Outro usuário ou processo alterou este registro enquanto a jornada estava aberta.",
      solution: "Atualize a Mesa para carregar a situação atual. Não repita a gravação automaticamente; confira o pedido antes de tentar de novo.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /fora do escopo organizacional|sem escopo para/i,
    error: {
      title: "O pedido está fora do seu escopo organizacional",
      detail:
        "O pedido pertence a outra unidade ou secretaria e não pode ser tratado por este usuário.",
      solution:
        "Peça ao responsável pela unidade dona do pedido para concluir a etapa ou transferir o tratamento.",
      action: null,
      permission: true,
    },
  },
  {
    test: /saldo novo n[aã]o pode ser menor que reservas ativas mais consumo/i,
    error: {
      title: "O novo saldo ficaria abaixo do que já está comprometido",
      detail:
        "O banco recusa saldo menor que reservas ativas somadas ao consumo já conciliado.",
      solution:
        "Ajuste para o menor saldo permitido ou trate primeiro as reservas e o consumo que o justificam.",
      action: "abrir_saldo",
      permission: false,
    },
  },
  {
    test: /saldo novo n[aã]o pode superar a quantidade contratada/i,
    error: {
      title: "O novo saldo superaria a quantidade contratada",
      detail: "Saldo acima do contratado exigiria aditivo ou nova ata.",
      solution: "Informe um saldo menor ou igual à quantidade contratada do item.",
      action: "abrir_saldo",
      permission: false,
    },
  },
  {
    test: /saldo (utiliz[aá]vel )?insuficiente|saldo insuficiente para a quantidade sugerida/i,
    error: {
      title: "O saldo do item não cobre esta quantidade",
      detail:
        "O saldo utilizável considera o contratado menos reservas ativas e consumo conciliado.",
      solution:
        "Reduza a quantidade, escolha outro item da ata ou regularize o saldo antes de gravar.",
      action: "abrir_saldo",
      permission: false,
    },
  },
  {
    test: /pend[eê]ncia bloqueante em aberto|resolva as pend[eê]ncias bloqueantes/i,
    error: {
      title: "Há uma pendência bloqueante em aberto",
      detail:
        "O pedido não avança enquanto a ocorrência bloqueante não for resolvida.",
      solution:
        "Resolva a pendência na jornada de pendências; o estado do pedido é recalculado na sequência.",
      action: "resolver_pendencia",
      permission: false,
    },
  },
  {
    test: /reserva ativa; concilie o consumo/i,
    error: {
      title: "O pedido ainda tem reserva ativa",
      detail: "O encerramento só acontece depois que a reserva é baixada.",
      solution: "Concilie o consumo do que foi entregue e encerre o pedido em seguida.",
      action: "abrir_consumo",
      permission: false,
    },
  },
  {
    test: /consumo n[aã]o conciliado/i,
    error: {
      title: "Falta conciliar o consumo",
      detail: "Há quantidade entregue sem baixa de consumo.",
      solution: "Concilie o consumo dos itens entregues e tente novamente.",
      action: "abrir_consumo",
      permission: false,
    },
  },
  {
    test: /entrega pendente|recebimento final incompleto/i,
    error: {
      title: "O recebimento ainda está incompleto",
      detail: "Existem itens com quantidade pendente de entrega.",
      solution:
        "Registre a entrega restante ou formalize a devolução do saldo pendente.",
      action: "abrir_entrega",
      permission: false,
    },
  },
  {
    test: /consumo do item excede a quantidade recebida/i,
    error: {
      title: "O consumo passa do que foi recebido",
      detail: "Só é possível consumir até a quantidade efetivamente entregue.",
      solution: "Reduza a quantidade conciliada ou registre a entrega que falta.",
      action: "abrir_consumo",
      permission: false,
    },
  },
  {
    test: /consumo do item excede a quantidade solicitada|quantidade de consumo inv[aá]lida/i,
    error: {
      title: "A quantidade de consumo é inválida",
      detail: "O consumo não pode passar do que foi solicitado no pedido.",
      solution: "Revise as quantidades conciliadas antes de confirmar.",
      action: "abrir_consumo",
      permission: false,
    },
  },
  {
    test: /entrega excede quantidade do item/i,
    error: {
      title: "A entrega passa da quantidade do item",
      detail: "O recebimento não pode exceder o que foi pedido.",
      solution: "Reduza a quantidade entregue ou registre a diferença como divergência.",
      action: "abrir_entrega",
      permission: false,
    },
  },
  {
    test: /pedido com entrega n[aã]o pode ser cancelado sem estorno/i,
    error: {
      title: "Pedido com entrega exige estorno formal",
      detail: "O cancelamento direto não é permitido depois do recebimento.",
      solution: "Solicite o estorno das quantidades entregues e aguarde a decisão.",
      action: "abrir_consumo",
      permission: false,
    },
  },
  {
    test: /pedido com entrega registrada n[aã]o pode ter seus itens editados|reserva ativa; ajuste deve ocorrer/i,
    error: {
      title: "Os itens não podem mais ser ajustados",
      detail:
        "Depois da entrega ou com reserva ativa, a correção precisa seguir o fluxo de devolução ou estorno.",
      solution:
        "Use a jornada de estorno ou a devolução formal para corrigir o pedido.",
      action: null,
      permission: false,
    },
  },
  {
    test: /somente pedidos aprovados podem receber entrega/i,
    error: {
      title: "O pedido precisa estar aprovado",
      detail: "O recebimento só é registrado em pedido aprovado.",
      solution: "Conclua a decisão de aprovação antes de registrar a entrega.",
      action: null,
      permission: false,
    },
  },
  {
    test: /somente pedidos aprovados podem ter consumo conciliado/i,
    error: {
      title: "O consumo só é conciliado em pedido aprovado",
      detail: "O pedido ainda não foi aprovado.",
      solution: "Aprove o pedido e registre a entrega antes de conciliar o consumo.",
      action: null,
      permission: false,
    },
  },
  {
    test: /somente pedidos aprovados podem ser encerrados/i,
    error: {
      title: "O pedido ainda não pode ser encerrado",
      detail: "O encerramento depende da aprovação e da execução integral.",
      solution: "Conclua o recebimento e a conciliação do consumo.",
      action: "abrir_encerramento",
      permission: false,
    },
  },
  {
    test: /somente pedidos aprovados podem ter estorno solicitado/i,
    error: {
      title: "O estorno só vale para pedido aprovado",
      detail: "O pedido ainda não foi aprovado.",
      solution: "Conclua a aprovação antes de solicitar o estorno.",
      action: null,
      permission: false,
    },
  },
  {
    test: /somente rascunhos ou pedidos devolvidos podem ser enviados/i,
    error: {
      title: "O pedido não está em condição de envio",
      detail: "Somente rascunhos ou pedidos devolvidos seguem para aprovação.",
      solution: "Atualize a lista e confira o estado atual do pedido.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /n[aã]o est[aá] aguardando aprova[cç][aã]o|n[aã]o possui itens para aprova[cç][aã]o/i,
    error: {
      title: "O pedido não está mais aguardando aprovação",
      detail:
        "O pedido foi alterado por outra pessoa ou já recebeu decisão.",
      solution: "Atualize os dados e escolha o pedido na fila atual.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /somente o solicitante do pedido pode envi[aá]-lo/i,
    error: {
      title: "Só o solicitante pode enviar este pedido",
      detail: "O envio para análise é restrito a quem abriu o pedido.",
      solution: "Peça ao solicitante para enviar ou peça ao administrador para corrigir a responsabilidade.",
      action: null,
      permission: true,
    },
  },
  {
    test: /solicitante n[aã]o pode aprovar o pr[oó]prio estorno/i,
    error: {
      title: "Quem solicitou o estorno não pode aprová-lo",
      detail: "A decisão precisa de outro responsável autorizado.",
      solution: "Peça a outro usuário com permissão de aprovação para decidir o estorno.",
      action: null,
      permission: true,
    },
  },
  {
    test: /estorno j[aá] decidid[oa]|solicita[cç][aã]o de estorno j[aá] decidida/i,
    error: {
      title: "Este estorno já foi decidido",
      detail: "Outra pessoa pode ter aprovado ou recusado a solicitação.",
      solution: "Atualize a lista de estornos para ver a decisão registrada.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /estorno excede a quantidade do item/i,
    error: {
      title: "O estorno passa da quantidade do item",
      detail: "Só é possível estornar até o que foi solicitado no pedido.",
      solution: "Reduza a quantidade estornada antes de confirmar.",
      action: null,
      permission: false,
    },
  },
  {
    test: /justificativa (deve ter|obrigat[oó]ria)/i,
    error: {
      title: "A justificativa é obrigatória",
      detail: "Operações sensíveis exigem justificativa registrada na auditoria.",
      solution: "Descreva o motivo com pelo menos 10 caracteres e confirme novamente.",
      action: null,
      permission: false,
    },
  },
  {
    test: /informe uma resolu[cç][aã]o|descri[cç][aã]o da ocorr[eê]ncia/i,
    error: {
      title: "Descreva a resolução da pendência",
      detail: "A resolução fica registrada na auditoria do pedido.",
      solution: "Explique o que foi corrigido com pelo menos 5 caracteres.",
      action: null,
      permission: false,
    },
  },
  {
    test: /nenhuma devolu[cç][aã]o pendente encontrada/i,
    error: {
      title: "Não há devolução pendente neste pedido",
      detail: "A devolução já foi respondida ou nunca existiu.",
      solution: "Atualize a lista de pedidos para ver a situação atual.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /pedido .* n[aã]o encontrado|pedido inexistente|pedido n[aã]o encontrado/i,
    error: {
      title: "O pedido não foi localizado",
      detail: "O registro pode ter sido alterado por outra pessoa.",
      solution: "Atualize os dados e selecione o pedido novamente.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /ocorr[eê]ncia inexistente|pend[eê]ncia n[aã]o encontrada/i,
    error: {
      title: "A pendência não foi localizada",
      detail: "Ela pode ter sido resolvida em outro atendimento.",
      solution: "Atualize a fila de pendências e escolha a ocorrência correta.",
      action: "atualizar",
      permission: false,
    },
  },
  {
    test: /nada foi encontrado|nenhum item|carrinho precisa|informe os grupos do carrinho/i,
    error: {
      title: "Os dados do pedido estão incompletos",
      detail: "O carrinho ou a lista de itens não tem o mínimo necessário.",
      solution: "Revise os itens, órgão e unidade antes de confirmar.",
      action: null,
      permission: false,
    },
  },
];

const NETWORK_PATTERN =
  /failed to fetch|fetch failed|network|load failed|timeout|timed out|socket hang up|econn/i;

/** Traduz a mensagem técnica da RPC em um cartão com causa, solução e atalho. */
export function friendlyProcurementError(
  raw: unknown
): ProcurementFriendlyError {
  const message =
    typeof raw === "string"
      ? raw
      : String((raw as { message?: unknown } | null)?.message ?? "");
  const code = typeof (raw as { code?: unknown } | null)?.code === "string"
    ? String((raw as { code: string }).code)
    : "";
  const ruleByCode = ERROR_RULES.find(entry => entry.test.test(code));
  if (ruleByCode) return ruleByCode.error;
  const rule = ERROR_RULES.find(entry => entry.test.test(message));
  if (rule) return rule.error;
  if (NETWORK_PATTERN.test(message)) {
    return {
      title: "Perdemos a conexão com o sistema",
      detail:
        "Não foi possível confirmar o resultado. A operação pode ter sido gravada antes da perda de conexão.",
      solution:
        "Atualize o pedido e confira a situação antes de tentar novamente. Se o problema continuar, avise a TI com o horário da operação.",
      action: "atualizar",
      permission: false,
    };
  }
  return {
    title: "Não consegui concluir esta etapa",
    detail: message
      ? `O sistema respondeu: ${message}`
      : "A operação não foi concluída e nada foi gravado.",
    solution:
      "Revise os dados da jornada e tente novamente. Se persistir, acione o suporte com o horário e o número do pedido.",
    action: null,
    permission: false,
  };
}

// ---------------------------------------------------------------------------
// Resumo textual da jornada (ficha lateral e conversa)
// ---------------------------------------------------------------------------

export function journeyProgress(
  context: ProcurementJourneyContext
): { current: number; total: number; steps: JourneyStep[] } {
  const steps = visibleSteps(context.type);
  const index = steps.findIndex(step => step.id === context.step);
  return {
    current: index >= 0 ? index : steps.length,
    total: steps.length,
    steps,
  };
}

export function isJourneyTerminal(
  context: ProcurementJourneyContext
): boolean {
  return ["completed", "cancelled", "expired"].includes(context.status);
}

export function orderStateLabel(pedido: Pedido): string {
  return pedidoEstadoLabel(pedidoEstado(pedido) as EstadoPedidoNormalizado);
}
