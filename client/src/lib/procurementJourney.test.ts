import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AtasWorkspaceData,
  CompraListaPersistida,
  Consumo,
  Entrega,
  EntregaItem,
  Estorno,
  ItemAta,
  ItemPedido,
  Pedido,
  PedidoOcorrencia,
  Reserva,
} from "@/lib/atas";
import {
  activeReservationsOf,
  analyzeBalanceAdjustment,
  canCloseOrder,
  clearProcurementJourney,
  createProcurementJourney,
  daysLate,
  deskSummary,
  formatDateBR,
  friendlyProcurementError,
  hasBlockingIssue,
  isProcurementJourneyExpired,
  itemBalance,
  journeyProgress,
  journeySteps,
  loadProcurementJourney,
  nextQueuedOrder,
  nextStepForOrder,
  orderIssues,
  orderProgress,
  PROCUREMENT_JOURNEY_STORAGE_KEY,
  parseProcurementJourneyUrl,
  procurementJourneyUrl,
  restoreProcurementJourney,
  restorePersistedPurchaseList,
  saveProcurementJourney,
  searchAtas,
  searchItems,
  searchOrders,
  serializeProcurementJourney,
  visibleSteps,
  validateOrderItemAdjustment,
  type ProcurementJourneyType,
} from "@/lib/procurementJourney";

const NOW = new Date("2026-12-10T12:00:00Z");

function item(over: Partial<ItemAta> = {}): ItemAta {
  return {
    id: 1,
    ata_id: 10,
    item_numero: "1",
    descricao: "Papel A4 75g",
    unidade_medida: "caixa",
    quantidade_contratada: 100,
    valor_unitario: 10,
    valor_total: 1000,
    saldo_quantidade: 70,
    saldo_valor: 700,
    situacao: "ATIVO",
    ...over,
  };
}

function pedido(over: Partial<Pedido> = {}): Pedido {
  return {
    id: 1,
    numero_pedido: "PED-0001",
    ata_id: 10,
    fornecedor_id: 1,
    status: "APROVADO",
    status_aprovacao: "APROVADO",
    estado_fluxo: "APROVADO",
    prioridade: null,
    responsavel_id: null,
    correlacao_id: null,
    versao: 1,
    valor_total: 300,
    data_solicitacao: "2026-12-01",
    data_prevista_entrega: "2026-12-05",
    orgao_solicitante_id: 1,
    unidade_organizacional_id: "u1",
    unidade_id: null,
    created_at: "2026-12-01T10:00:00Z",
    ...over,
  };
}

function reserva(over: Partial<Reserva> = {}): Reserva {
  return {
    id: "r1",
    pedido_id: 1,
    item_pedido_id: 11,
    item_ata_id: 1,
    quantidade: 20,
    valor: 200,
    status: "ATIVA",
    criada_em: "2026-12-02T10:00:00Z",
    ...over,
  };
}

function consumo(over: Partial<Consumo> = {}): Consumo {
  return {
    id: 1,
    ata_id: 10,
    item_ata_id: 1,
    orgao_solicitante_id: 1,
    quantidade: 10,
    valor_total: 100,
    data_consumo: "2026-12-06",
    observacao: null,
    pedido_id: 1,
    entrega_id: "e1",
    item_pedido_id: 11,
    entrega_item_id: "ei1",
    ...over,
  };
}

function entrega(over: Partial<Entrega> = {}): Entrega {
  return {
    id: "e1",
    pedido_id: 1,
    numero: 1,
    data_entrega: "2026-12-06",
    tipo: "TOTAL",
    documento_referencia: "NF-123",
    observacao: null,
    ...over,
  };
}

function entregaItem(over: Partial<EntregaItem> = {}): EntregaItem {
  return {
    id: "ei1",
    entrega_id: "e1",
    pedido_id: 1,
    item_pedido_id: 11,
    quantidade: 20,
    observacao: null,
    ...over,
  };
}

function ocorrencia(over: Partial<PedidoOcorrencia> = {}): PedidoOcorrencia {
  return {
    id: 1,
    municipio_id: "m1",
    pedido_id: 1,
    entrega_id: "e1",
    tipo: "DIVERGENCIA",
    severidade: "ALTA",
    descricao: "Faltaram 10 caixas na conferência.",
    resolvida: false,
    status: "ABERTA",
    responsavel_id: 3,
    prazo: null,
    bloqueante: true,
    instrucao: "Conferir nota fiscal",
    resolucao: null,
    registrada_por: 2,
    resolvida_por: null,
    resolvida_em: null,
    created_at: "2026-12-06T10:00:00Z",
    updated_at: "2026-12-06T10:00:00Z",
    ...over,
  };
}

function estorno(over: Partial<Estorno> = {}): Estorno {
  return {
    id: 1,
    pedido_id: 1,
    status: "PENDENTE",
    justificativa: "Saldo devolvido ao fornecedor",
    solicitado_em: "2026-12-07T10:00:00Z",
    decidido_em: null,
    observacao_decisao: null,
    ...over,
  };
}

function itemPedido(over: Partial<ItemPedido> = {}): ItemPedido {
  return {
    id: 11,
    pedido_id: 1,
    item_ata_id: 1,
    quantidade_solicitada: 30,
    valor_total: 300,
    valor_unitario: 10,
    ...over,
  };
}

function workspace(over: Partial<AtasWorkspaceData> = {}): AtasWorkspaceData {
  return {
    atas: [
      {
        id: 10,
        municipio_id: "m1",
        numero_ata: "045/2026",
        processo_administrativo: "PA-12/2026",
        numero_pregao: "PE-03/2026",
        objeto: "Material de expediente",
        data_assinatura: "2026-01-10",
        data_inicio_vigencia: "2026-01-10",
        data_fim_vigencia: "2026-12-31",
        valor_global: 100000,
        fornecedor_id: 1,
        situacao: "VIGENTE",
        observacoes: null,
        modalidade: "Pregão eletrônico",
        processo_compras_id: null,
        orgao_responsavel_id: 1,
      },
    ],
    fornecedores: [{ id: 1, razao_social: "Papelaria Central", nome_fantasia: null, cnpj: "00.000.000/0001-00" }],
    orgaos: [{ id: 1, nome: "Secretaria de Educação", sigla: "SEMED" }],
    itens: [item()],
    pedidos: [pedido()],
    itensPedidos: [itemPedido()],
    atasOrgaos: [],
    historico: [],
    unidades: [
      {
        id: "u1",
        nome: "Escola Municipal Centro",
        sigla: "EMC",
        legacy_unidade_id: "12",
        legacy_orgao_id: 1,
        ativo: true,
      },
    ],
    reservas: [reserva()],
    entregas: [entrega()],
    entregasItens: [entregaItem()],
    eventos: [],
    ocorrencias: [],
    consumos: [consumo()],
    documentos: [],
    importacoes: [],
    estornos: [],
    ...over,
  };
}

describe("contrato da jornada de compras", () => {
  it("abre links diretos válidos e recusa IDs malformados", () => {
    expect(procurementJourneyUrl("aprovacao", { pedidoId: 12 })).toBe(
      "/matrixia/compras/aprovacao?pedido=12"
    );
    expect(procurementJourneyUrl("entrega", { pedidoId: 12 })).toBe(
      "/matrixia/compras/recebimentos?pedido=12"
    );
    expect(parseProcurementJourneyUrl("/matrixia/compras/aprovacao", "?pedido=12")).toEqual({
      type: "aprovacao",
      ids: { pedidoId: 12 },
    });
    expect(parseProcurementJourneyUrl("/matrixia/compras/recebimentos", "?pedido=12")).toEqual({
      type: "entrega",
      ids: { pedidoId: 12 },
    });
    expect(parseProcurementJourneyUrl("/compras/entrega", "?pedido=12")).toEqual({
      type: "entrega",
      ids: { pedidoId: 12 },
    });
    expect(parseProcurementJourneyUrl("/compras/entrega/", "?pedido=abc")).toBeNull();
    expect(parseProcurementJourneyUrl("/matrixia/compras/nao_existe", "")).toBeNull();
  });

  it("cria a jornada no primeiro passo, ativa e com prazo de retomada", () => {
    const journey = createProcurementJourney("entrega", "mesa", {
      journeyId: "cmp-1",
      operatorId: "7",
      ids: { pedidoId: 1 },
      data: { observacao: "NF-123" },
      now: NOW,
    });

    expect(journey.journeyId).toBe("cmp-1");
    expect(journey.step).toBe(journeySteps("entrega")[0].id);
    expect(journey.status).toBe("active");
    expect(journey.operatorId).toBe("7");
    expect(journey.ids.pedidoId).toBe(1);
    expect(journey.data.observacao).toBe("NF-123");
    expect(journey.events.map(event => event.name)).toEqual(["iniciada"]);
    expect(isProcurementJourneyExpired(journey, NOW)).toBe(false);
    expect(journey.expiresAt).toBe("2026-12-10T14:00:00.000Z");
  });

  it("expira e recusa retomada de jornada vencida, concluída ou corrompida", () => {
    const journey = createProcurementJourney("aprovacao", "mesa", {
      journeyId: "cmp-2",
      now: NOW,
      ttlMinutes: 10,
    });
    const later = new Date(NOW.getTime() + 11 * 60_000);

    expect(isProcurementJourneyExpired(journey, later)).toBe(true);
    expect(restoreProcurementJourney(serializeProcurementJourney(journey), later)).toBeNull();
    expect(
      restoreProcurementJourney(
        serializeProcurementJourney({ ...journey, status: "completed" }),
        NOW
      )
    ).toBeNull();
    expect(restoreProcurementJourney("{nao é json", NOW)).toBeNull();
  });

  it("retoma jornada ativa registrando o evento de retomada", () => {
    const journey = createProcurementJourney("saldo", "mesa", { now: NOW });
    const restored = restoreProcurementJourney(
      serializeProcurementJourney(journey),
      new Date(NOW.getTime() + 60_000)
    );

    expect(restored).not.toBeNull();
    expect(restored?.journeyId).toBe(journey.journeyId);
    expect(restored?.events.at(-1)?.name).toBe("retomada");
  });

  it("guarda e limpa a jornada na sessão do navegador", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    });
    try {
      const journey = createProcurementJourney("pedido", "mesa", { now: NOW });
      saveProcurementJourney(journey);
      expect(store.has(PROCUREMENT_JOURNEY_STORAGE_KEY)).toBe(true);

      const loaded = loadProcurementJourney(NOW);
      expect(loaded?.type).toBe("pedido");
      expect(loaded?.events.at(-1)?.name).toBe("retomada");

      clearProcurementJourney();
      expect(loadProcurementJourney(NOW)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("descreve a trilha de todas as jornadas e o progresso", () => {
    const types: ProcurementJourneyType[] = [
      "saldo",
      "ajuste_saldo",
      "reconciliacao",
      "pedido",
      "enviar_pedido",
      "ajustar_itens",
      "responder_devolucao",
      "aprovacao",
      "entrega",
      "previsao_entrega",
      "consumo",
      "liberacao_reserva",
      "encerramento",
      "estorno",
      "cancelamento",
      "pendencia",
    ];
    for (const type of types) {
      const steps = journeySteps(type);
      expect(steps.length).toBeGreaterThanOrEqual(2);
      expect(visibleSteps(type).length).toBeGreaterThan(0);
    }
    expect(journeySteps("pedido")[0].id).toBe("itens");

    const journey = createProcurementJourney("aprovacao", "mesa", { now: NOW });
    const progress = journeyProgress(journey);
    expect(progress.current).toBe(0);
    expect(progress.total).toBe(visibleSteps("aprovacao").length);
  });

  it("modela a jornada de liberação com reserva no deep-link", () => {
    const journey = createProcurementJourney("liberacao_reserva", "mesa", {
      ids: { pedidoId: 1, reservaId: "550e8400-e29b-41d4-a716-446655440000" },
    });
    expect(journeySteps("liberacao_reserva").map(step => step.id)).toEqual([
      "pedido", "reserva", "justificativa", "confirmacao", "resultado",
    ]);
    const url = procurementJourneyUrl("liberacao_reserva", journey.ids, "/matrixia/");
    expect(parseProcurementJourneyUrl("/matrixia/compras/liberacao_reserva", new URL(url, "https://example.test").search)).toMatchObject({
      type: "liberacao_reserva",
      ids: { pedidoId: 1, reservaId: "550e8400-e29b-41d4-a716-446655440000" },
    });
  });

  it("abre a etapa de ação ao receber um pedido da retaguarda", () => {
    expect(
      createProcurementJourney("enviar_pedido", "retaguarda", { ids: { pedidoId: 1 } }).step
    ).toBe("conferencia");
    expect(
      createProcurementJourney("ajustar_itens", "retaguarda", { ids: { pedidoId: 1 } }).step
    ).toBe("itens");
    expect(
      createProcurementJourney("responder_devolucao", "retaguarda", { ids: { pedidoId: 1 } }).step
    ).toBe("decisao");
  });
});

describe("saldo do item", () => {
  it("usa o saldo armazenado e sinaliza divergência com a fórmula", () => {
    const data = workspace();
    const balanced = itemBalance(data.itens[0], data);
    expect(balanced.contracted).toBe(100);
    expect(balanced.reserved).toBe(20);
    expect(balanced.consumed).toBe(10);
    expect(balanced.available).toBe(70);
    expect(balanced.divergent).toBe(false);
    expect(balanced.critical).toBe(false);
    expect(balanced.ata?.numero_ata).toBe("045/2026");

    const divergent = itemBalance({ ...data.itens[0], saldo_quantidade: 80 }, data);
    expect(divergent.available).toBe(80);
    expect(divergent.divergent).toBe(true);
  });

  it("calcula o saldo pela fórmula quando não há saldo armazenado e marca item crítico", () => {
    const data = workspace({
      itens: [item({ saldo_quantidade: null as unknown as number, quantidade_contratada: 30 })],
    });
    const balance = itemBalance(data.itens[0], data);
    expect(balance.stored).toBeNull();
    expect(balance.available).toBe(0);
    expect(balance.critical).toBe(true);
  });

  it("recusa ajuste abaixo das reservas ativas e acima do contratado para item legado", () => {
    const data = workspace();
    const below = analyzeBalanceAdjustment(data.itens[0], data, 10);
    expect(below.ok).toBe(false);
    expect(below.floor).toBe(20);
    expect(below.ceiling).toBe(100);
    expect(below.issues.map(issue => issue.id)).toContain("abaixo_comprometido");

    const above = analyzeBalanceAdjustment(data.itens[0], data, 120);
    expect(above.ok).toBe(false);
    expect(above.issues.map(issue => issue.id)).toContain("acima_contratado");

    const ok = analyzeBalanceAdjustment(data.itens[0], data, 60);
    expect(ok.ok).toBe(true);
    expect(ok.delta).toBe(-10);
    expect(ok.suggestion).toBe(70);
  });

  it("parte do saldo de abertura e desconta apenas reservas e consumos posteriores à extração", () => {
    const data = workspace({
      itens: [item({
        quantidade_contratada: 20,
        saldo_quantidade: 5,
        saldo_abertura_quantidade: 8,
        data_saldo_abertura: "2026-09-22",
        quantidade_executada_legada: 12,
      })],
      reservas: [reserva({ quantidade: 2 })],
      consumos: [consumo({ quantidade: 3, data_consumo: "2026-10-03" })],
    });
    const result = itemBalance(data.itens[0], data);
    expect(result.consumed).toBe(3);
    expect(result.available).toBe(5);
    expect(result.divergent).toBe(false);
    expect(data.consumos).toHaveLength(1);
  });

  it("não desconta duas vezes o consumo parcial de uma reserva na abertura", () => {
    const data = workspace({
      itens: [item({
        quantidade_contratada: 20,
        saldo_quantidade: 16,
        saldo_abertura_quantidade: 20,
        data_saldo_abertura: "2026-12-01",
        quantidade_executada_legada: 0,
      })],
      reservas: [reserva({ quantidade: 10 })],
      consumos: [consumo({ quantidade: 4, data_consumo: "2026-12-06" })],
    });
    const result = itemBalance(data.itens[0], data);
    expect(result.consumed).toBe(4);
    expect(result.reserved).toBe(6);
    expect(result.available).toBe(10);
    expect(result.divergent).toBe(false);
  });

  it("prioriza saldo derivado e reconciliação do servidor após ajuste auditado", () => {
    const data = workspace({
      itens: [item({
        saldo_quantidade: 15,
        saldo_abertura_quantidade: 20,
        data_saldo_abertura: "2026-12-01",
      })],
      saldosCanonicos: [{
        item_ata_id: 1,
        saldo_armazenado_qtd: 15,
        reservado_qtd: 3,
        consumido_qtd_operacional: 2,
        saldo_derivado_qtd: 12,
        divergencia_qtd: 0,
        reconciliacao_status: "CANDIDATO_RECONCILIADO",
      }],
    });
    const result = itemBalance(data.itens[0], data);
    expect(result.available).toBe(12);
    expect(result.reserved).toBe(3);
    expect(result.consumed).toBe(2);
    expect(result.divergent).toBe(false);
  });
});

describe("recuperação de listas de compra persistidas", () => {
  const list: CompraListaPersistida = {
    id: "list-1",
    numero_lista: "LC-2026-01",
    request_id: "request-1",
    orgao_solicitante_id: 7,
    unidade_id: "unit-1",
    unidade_organizacional_id: "org-unit-1",
    local_entrega: "Almoxarifado",
    data_prevista_entrega: "2026-12-20",
    created_at: "2026-12-10T12:00:00Z",
    resultado: {
      orgaoNome: "Secretaria",
      unidadeNome: "Almoxarifado Central",
      pedidos: [{
        id: 21,
        ata_id: 11,
        numero_pedido: "LC-2026-01-01",
        itensPedidoSnapshot: [{
          itemAtaId: 31,
          ataId: 11,
          quantidade: 3,
          descricao: "Papel A4",
          itemNumero: "1",
          unidade: "caixa",
          valorUnitario: 20,
          fornecedor: "Fornecedor Ltda.",
          numeroAta: "045/2026",
        }],
      }],
    },
  };

  it("reconstrói recibo e snapshots sem depender do estado da sessão", () => {
    const receipt = restorePersistedPurchaseList(list);
    expect(receipt?.step).toBe("resultado");
    expect(receipt?.status).toBe("completed");
    expect(receipt?.data.pedidosCriados).toEqual([
      { id: 21, ataId: 11, numero: "LC-2026-01-01" },
    ]);
    expect(receipt?.data.itensPedidoSnapshot?.[0]).toMatchObject({
      itemAtaId: 31,
      quantidade: 3,
      numeroAta: "045/2026",
      fornecedor: "Fornecedor Ltda.",
    });
    expect(receipt?.data.orgaoNome).toBe("Secretaria");
  });

  it("não inventa recibo/PDF quando o resultado não tem snapshots recuperáveis", () => {
    expect(restorePersistedPurchaseList({ ...list, resultado: { pedidos: [] } })).toBeNull();
    expect(restorePersistedPurchaseList({
      ...list,
      resultado: {
        pedidos_criados: 2,
        pedidos: [
          (list.resultado as { pedidos: unknown[] }).pedidos[0],
          { id: 22, ata_id: 12, numero_pedido: "LC-2026-01-02", itensPedidoSnapshot: [] },
        ],
      },
    })).toBeNull();
  });
});

describe("execução do pedido", () => {
  it("valida diff, saldo e justificativa para ajuste de itens", () => {
    const proposal = [{ itemPedidoId: 11, requested: 10, quantity: 20, available: 30 }];
    expect(validateOrderItemAdjustment(proposal, true).ok).toBe(true);

    const missingReason = validateOrderItemAdjustment(proposal, false);
    expect(missingReason.ok).toBe(false);
    expect(missingReason.issues.map(issue => issue.id)).toContain("justificativa");

    const excess = validateOrderItemAdjustment(
      [{ ...proposal[0], quantity: 40 }],
      true
    );
    expect(excess.issues.map(issue => issue.id)).toContain("saldo_11");

    const unchanged = validateOrderItemAdjustment(
      [{ ...proposal[0], quantity: 10 }],
      true
    );
    expect(unchanged.issues.map(issue => issue.id)).toContain("sem_alteracao");

    const justified = validateOrderItemAdjustment(
      proposal,
      false,
      "Ajuste por correção de quantitativo solicitado"
    );
    expect(justified.ok).toBe(true);
  });

  it("calcula pendências de entrega e de consumo por item", () => {
    const data = workspace();
    const [row] = orderProgress(1, data);
    expect(row.requested).toBe(30);
    expect(row.delivered).toBe(20);
    expect(row.consumed).toBe(10);
    expect(row.pendingDelivery).toBe(10);
    expect(row.pendingConsumption).toBe(10);
    expect(row.ataItem?.id).toBe(1);
  });

  it("bloqueia a aprovação quando o saldo utilizável não cobre o pedido", () => {
    const data = workspace({
      pedidos: [pedido({ estado_fluxo: "ENVIADO_PARA_ANALISE" })],
      itens: [item({ quantidade_contratada: 20, saldo_quantidade: 20 })],
      itensPedidos: [itemPedido({ quantidade_solicitada: 40 })],
      reservas: [],
      consumos: [],
    });
    const issues = orderIssues(data.pedidos[0], data, "aprovacao");
    expect(issues.map(issue => issue.id)).toContain("saldo-11");
    expect(hasBlockingIssue(issues)).toBe(true);
  });

  it("sinaliza pendência bloqueante e impede decisão e encerramento", () => {
    const data = workspace({ ocorrencias: [ocorrencia()] });
    const issues = orderIssues(data.pedidos[0], data, "aprovacao");
    expect(issues.map(issue => issue.id)).toContain("pendencia");

    const closing = orderIssues(data.pedidos[0], data, "encerramento");
    expect(hasBlockingIssue(closing)).toBe(true);
    expect(canCloseOrder(data.pedidos[0], data)).toBe(false);
  });

  it("explica a reserva ativa e o consumo pendente no encerramento", () => {
    const data = workspace({
      pedidos: [pedido({ estado_fluxo: "RECEBIDO" })],
      entregasItens: [entregaItem({ quantidade: 30 })],
    });
    const issues = orderIssues(data.pedidos[0], data, "encerramento");
    const ids = issues.map(issue => issue.id);
    expect(ids).toContain("reserva");
    expect(ids).toContain("consumo_pendente");
    expect(activeReservationsOf(1, data)).toBe(20);
    expect(canCloseOrder(data.pedidos[0], data)).toBe(false);

    const closed = workspace({
      pedidos: [pedido({ estado_fluxo: "RECEBIDO" })],
      reservas: [reserva({ status: "CONCILIADA" })],
      entregasItens: [entregaItem({ quantidade: 30 })],
      consumos: [consumo({ quantidade: 30 })],
    });
    expect(orderIssues(closed.pedidos[0], closed, "encerramento")).toEqual([]);
    expect(canCloseOrder(closed.pedidos[0], closed)).toBe(true);
  });

  it("recusa entrega em pedido não aprovado e alerta atraso no recebimento", () => {
    const draft = workspace({ pedidos: [pedido({ estado_fluxo: "RASCUNHO" })] });
    const blocked = orderIssues(draft.pedidos[0], draft, "entrega");
    expect(blocked.map(issue => issue.id)).toContain("estado");

    const late = workspace({
      pedidos: [pedido({ data_prevista_entrega: "2026-12-01" })],
    });
    const issues = orderIssues(late.pedidos[0], late, "entrega");
    expect(issues.map(issue => issue.id)).toContain("atraso");
    expect(daysLate("2026-12-01", NOW)).toBe(9);
  });

  it("recomenda o próximo passo conforme o estado do pedido", () => {
    const data = workspace();
    expect(nextStepForOrder(data.pedidos[0], data)).toEqual({
      label: "Acompanhar recebimento no módulo do almoxarifado",
      journey: null,
    });

    const approvedToReceive = workspace({
      pedidos: [pedido({ estado_fluxo: "RECEBIDO" })],
      entregasItens: [entregaItem({ quantidade: 30 })],
    });
    expect(nextStepForOrder(approvedToReceive.pedidos[0], approvedToReceive)).toEqual({
      label: "Conciliar consumo",
      journey: "consumo",
    });

    const withIssue = workspace({ ocorrencias: [ocorrencia()] });
    expect(nextStepForOrder(withIssue.pedidos[0], withIssue).journey).toBe("pendencia");
  });
});

describe("mesa de trabalho", () => {
  it("seleciona o próximo pedido pendente da mesma fila em ordem cronológica", () => {
    const data = workspace({
      pedidos: [
        pedido({ id: 1, estado_fluxo: "ENVIADO_PARA_ANALISE", created_at: "2026-12-02T10:00:00Z" }),
        pedido({ id: 2, estado_fluxo: "EM_ANALISE", created_at: "2026-12-03T10:00:00Z" }),
        pedido({ id: 3, estado_fluxo: "APROVADO", created_at: "2026-12-01T10:00:00Z" }),
      ],
    });
    expect(nextQueuedOrder(data, 1, "aprovacao", [1, 2])?.id).toBe(2);
    expect(nextQueuedOrder(data, 1, "aprovacao", [1, 3])).toBeNull();
    expect(nextQueuedOrder(data, 1, "pedido")).toBeNull();
  });

  it("avança por dez decisões sem repetir pedidos já concluídos", () => {
    const pedidos = Array.from({ length: 10 }, (_, index) =>
      pedido({
        id: index + 1,
        estado_fluxo: "EM_ANALISE",
        created_at: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00Z`,
      })
    );
    const data = workspace({ pedidos });
    const allowed = pedidos.map(row => row.id);
    const completed = [1];
    let current = 1;

    for (let decisions = 1; decisions < 10; decisions += 1) {
      const next = nextQueuedOrder(data, current, "aprovacao", allowed, completed);
      expect(next).not.toBeNull();
      current = next!.id;
      completed.push(current);
    }

    expect(current).toBe(10);
    expect(nextQueuedOrder(data, current, "aprovacao", allowed, completed)).toBeNull();
  });

  it("resume saldos críticos, filas e pendências do dia", () => {
    const data = workspace({
      itens: [
        item({ id: 1, quantidade_contratada: 100 }),
        item({ id: 2, descricao: "Caneta azul", quantidade_contratada: 100, saldo_quantidade: 5 }),
      ],
      pedidos: [
        pedido({ id: 1, estado_fluxo: "ENVIADO_PARA_ANALISE", data_prevista_entrega: null }),
        pedido({
          id: 2,
          numero_pedido: "PED-0002",
          estado_fluxo: "APROVADO",
          data_prevista_entrega: "2026-12-01",
        }),
      ],
      itensPedidos: [
        itemPedido({ id: 11, pedido_id: 1 }),
        itemPedido({ id: 12, pedido_id: 2, item_ata_id: 2 }),
      ],
      reservas: [],
      consumos: [],
      entregas: [],
      entregasItens: [],
      ocorrencias: [ocorrencia({ pedido_id: 2 })],
      estornos: [estorno({ pedido_id: 2 })],
    });
    const summary = deskSummary(data, "2026-12-10");

    expect(summary.totalItems).toBe(2);
    expect(summary.criticalBalances).toBe(1);
    expect(summary.approvals).toBe(1);
    expect(summary.receipts).toBe(1);
    expect(summary.lateDeliveries).toBe(1);
    expect(summary.blockingIssues).toBe(1);
    expect(summary.pendingReversals).toBe(1);
    expect(summary.readyToClose).toBe(0);
  });
});

describe("buscas e rótulos", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); });

  it("não oferece itens de ata vencida após a virada do ano", () => {
    vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
    expect(searchItems(workspace(), "papel", null)).toHaveLength(0);
  });
  it("encontra atas, itens e pedidos ignorando acentos", () => {
    const data = workspace();
    expect(searchAtas(data.atas, "expediente")).toHaveLength(1);
    expect(searchItems(data, "papel", null)).toHaveLength(1);
    expect(searchItems(data, "papel", 99)).toHaveLength(0);
    expect(searchOrders(data, "ped-0001", null)).toHaveLength(1);
    expect(searchAtas(data.atas, "inexistente")).toHaveLength(0);
  });

  it("formata datas vazias e inválidas sem quebrar", () => {
    expect(formatDateBR(null)).toBe("Não informada");
    expect(formatDateBR("2026-12-10")).toBe("10/12/2026");
    expect(formatDateBR("invalida")).toBe("Data inválida");
  });

  it("busca variantes globais por especificação, fornecedor e Ata sem selecionar uma Ata", () => {
    const base = workspace();
    const data = workspace({
      atas: [
        ...base.atas,
        { ...base.atas[0], id: 11, numero_ata: "046/2026", fornecedor_id: 2 },
      ],
      fornecedores: [
        ...base.fornecedores,
        { id: 2, razao_social: "Distribuidora Vale", nome_fantasia: null, cnpj: "11.111.111/0001-11" },
      ],
      itens: [
        item({ id: 1, ata_id: 10, descricao_detalhada: "folha dupla de 30 metros" }),
        item({ id: 2, ata_id: 11, descricao: "Papel higiênico", especificacao_tecnica: "folha dupla, 30 m", saldo_quantidade: 40 }),
      ],
      reservas: [],
      consumos: [],
    });
    expect(searchItems(data, "folha dupla", null).map(row => row.id)).toEqual([1, 2]);
    expect(searchItems(data, "distribuidora vale", null).map(row => row.id)).toEqual([2]);
    expect(searchItems(data, "046/2026", null).map(row => row.id)).toEqual([2]);
  });
});

describe("tradução dos erros das RPCs", () => {
  it("explica o piso e o teto do saldo com atalho para a jornada", () => {
    const floor = friendlyProcurementError(
      "Saldo novo não pode ser menor que reservas ativas mais consumo conciliado"
    );
    expect(floor.title).toBe("O novo saldo ficaria abaixo do que já está comprometido");
    expect(floor.action).toBe("abrir_saldo");
    expect(floor.permission).toBe(false);

    const ceiling = friendlyProcurementError(
      "Saldo novo não pode superar a quantidade contratada"
    );
    expect(ceiling.action).toBe("abrir_saldo");
  });

  it("aponta a pendência bloqueante e a reserva ativa com o próximo passo", () => {
    const blocking = friendlyProcurementError(
      "Pedido possui pendência bloqueante em aberto"
    );
    expect(blocking.title).toBe("Há uma pendência bloqueante em aberto");
    expect(blocking.action).toBe("resolver_pendencia");

    const reservaAtiva = friendlyProcurementError(
      "Pedido ainda possui reserva ativa; concilie o consumo antes do encerramento."
    );
    expect(reservaAtiva.action).toBe("abrir_consumo");
  });

  it("reconhece restrição de perfil, estorno próprio e queda de rede", () => {
    expect(
      friendlyProcurementError("Usuário ou tenant não identificado").permission
    ).toBe(true);
    expect(
      friendlyProcurementError("Solicitante não pode aprovar o próprio estorno")
        .title
    ).toBe("Quem solicitou o estorno não pode aprová-lo");
    expect(friendlyProcurementError("Failed to fetch").title).toBe(
      "Perdemos a conexão com o sistema"
    );
  });

  it("tem fallback acionável para mensagens desconhecidas", () => {
    const fallback = friendlyProcurementError("erro inesperado do banco");
    expect(fallback.title).toBe("Não consegui concluir esta etapa");
    expect(fallback.detail).toContain("erro inesperado do banco");
    expect(fallback.solution).toContain("Revise os dados");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
