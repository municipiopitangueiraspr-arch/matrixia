// Camada única de acesso às RPCs transacionais usadas pelas jornadas da Central
// de Gestão de Saldos, Pedidos e Entregas. A interface permite injetar uma versão
// simulada em testes e na prévia visual, sem duplicar regra de negócio.

import { callAtaRpc, callAtaRpcWithRetry } from "./atasOperations";

export type BalanceSnapshotItem = {
  item_ata_id: number;
  ata_id: number;
  contratado_qtd: number;
  saldo_armazenado_qtd: number;
  saldo_armazenado_valor: number;
  reservado_qtd: number;
  consumido_qtd: number;
  consumido_valor: number;
  reservado_qtd_consulta: number;
  consumido_qtd_consulta: number;
  consumo_periodo_qtd: number;
  consumo_periodo_valor: number;
  consumos_periodo: number;
  divergencia_qtd: number;
  divergencia_valor: number;
  reconciliacao_status: string;
  formula_aplicada: string;
};

export type BalanceSnapshot = {
  status?: string;
  itens?: BalanceSnapshotItem[];
  resumo?: {
    itens_total?: number;
    itens_pendentes?: number;
    itens_divergentes?: number;
    consumo_periodo_qtd?: number;
    consumo_periodo_valor?: number;
  };
  formula?: string;
};

export type OrderDecision = "aprovar" | "devolver" | "rejeitar";

export type DeliveryInput = {
  pedidoId: number;
  requestId?: string | null;
  itens: Array<{
    item_pedido_id: number;
    quantidade: number;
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
      tipoDivergencia?: "EXATA" | "ABAIXO" | "ACIMA" | null;
      diferencaEquivalencia?: number | null;
      percentualVariacao?: number | null;
    } | null;
  }>;
  tipo?: "PARCIAL" | "FINAL";
  dataEntrega?: string | null;
  documento?: string | null;
  observacao?: string | null;
  ocorrencia?: {
    tipo: string;
    descricao: string;
    severidade: string;
    bloqueante: boolean;
  } | null;
};

export type ConsumptionInput = {
  pedidoId: number;
  lancamentos: Array<{
    item_pedido_id: number;
    quantidade: number;
    entrega_item_id: string | null;
  }>;
  observacao?: string | null;
  dataConsumo?: string | null;
  requestId?: string | null;
};

export type NewOrderInput = {
  numero: string;
  ataId: number;
  fornecedorId: number | null;
  orgaoId: number;
  unidadeId: string;
  unidadeLegado?: string | null;
  localEntrega?: string | null;
  dataPrevistaEntrega?: string | null;
  itens: Array<{ item_ata_id: number; quantidade: number }>;
};

export type NewOrderResult = {
  ok?: boolean;
  lista_id?: string;
  numero_lista?: string;
  orgaoNome?: string;
  unidadeNome?: string;
  pedidos?: Array<{
    id: number;
    numero_pedido?: string;
    ata_id?: number;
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
  }>;
  pedidos_criados?: number;
};

export type NewPurchaseListInput = {
  requestId: string;
  numero: string;
  orgaoId: number;
  unidadeId: string;
  unidadeLegado?: string | null;
  localEntrega?: string | null;
  dataPrevistaEntrega?: string | null;
  groups: Array<{
    ataId: number;
    fornecedorId: number | null;
    itens: Array<{ item_ata_id: number; quantidade: number }>;
  }>;
};

export type ProcurementService = {
  consultarSaldos: (filters: {
    ataId: number | null;
    itemId: number | null;
    orgaoId: number | null;
    periodoInicio: string | null;
    periodoFim: string | null;
    limite?: number;
  }) => Promise<BalanceSnapshot>;
  ajustarSaldo: (
    itemId: number,
    novoSaldo: number,
    justificativa: string,
    requestId?: string | null
  ) => Promise<Record<string, unknown>>;
  reconciliar: (ataId: number | null) => Promise<BalanceSnapshot>;
  pedidosAprovaveis: (pedidoIds: number[]) => Promise<number[]>;
  enviarAprovacao: (pedidoId: number) => Promise<unknown>;
  ajustarItensPedido: (
    pedidoId: number,
    rascunho: boolean,
    itens: Array<{
      itemPedidoId: number;
      itemAtaId: number;
      quantidade: number;
    }>,
    justificativa?: string | null,
    requestId?: string | null
  ) => Promise<unknown>;
  responderDevolucao: (
    pedidoId: number,
    aceitar: boolean,
    justificativa?: string | null,
    requestId?: string | null
  ) => Promise<unknown>;
  decidirPedido: (
    pedidoId: number,
    decisao: OrderDecision,
    input: {
      justificativa?: string | null;
      itens?: Array<{ item_pedido_id: number; quantidade_sugerida: number }>;
      requestId?: string | null;
    }
  ) => Promise<unknown>;
  registrarEntrega: (input: DeliveryInput) => Promise<Record<string, unknown>>;
  atualizarDataPrevistaEntrega: (pedidoId: number, data: string | null) => Promise<Record<string, unknown>>;
  conciliarConsumo: (
    input: ConsumptionInput
  ) => Promise<Record<string, unknown>>;
  encerrarPedido: (
    pedidoId: number,
    observacao: string | null,
    requestId?: string | null
  ) => Promise<Record<string, unknown>>;
  solicitarEstorno: (input: {
    pedidoId: number;
    itens: Array<{ item_pedido_id: number; quantidade: number }>;
    justificativa: string;
    requestId?: string | null;
  }) => Promise<unknown>;
  decidirEstorno: (
    estornoId: number,
    aprovar: boolean,
    observacao: string | null,
    requestId?: string | null
  ) => Promise<unknown>;
  registrarOcorrencia: (input: {
    pedidoId: number;
    tipo: string;
    descricao: string;
    severidade: string;
    entregaId?: string | null;
  }) => Promise<unknown>;
  resolverOcorrencia: (
    ocorrenciaId: number,
    resolucao: string
  ) => Promise<unknown>;
  cancelarPedido: (
    pedidoId: number,
    justificativa: string
  ) => Promise<unknown>;
  criarPedido: (input: NewOrderInput) => Promise<NewOrderResult>;
  criarListaCompra: (input: NewPurchaseListInput) => Promise<NewOrderResult>;
  liberarReserva?: (reservaId: string, motivo: string, requestId?: string | null) => Promise<Record<string, unknown>>;
};

export class ProcurementServiceError extends Error {
  code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = "ProcurementServiceError";
    this.code = code;
  }
}

function unwrap<T>(
  result: { data: T | null; error: { message?: string; code?: string } | null },
  fallback: string
): T {
  if (result.error)
    throw new ProcurementServiceError(
      result.error.message || fallback,
      result.error.code ?? null
    );
  return result.data as T;
}

async function run<T>(
  name: string,
  args: Record<string, unknown>,
  fallback: string,
  options: { retry?: boolean } = {}
): Promise<T> {
  try {
    return options.retry
      ? await callAtaRpcWithRetry<T>(name, args)
      : await callAtaRpc<T>(name, args);
  } catch (error) {
    const failure = error as { message?: unknown; code?: unknown } | null;
    throw new ProcurementServiceError(
      typeof failure?.message === "string" ? failure.message : fallback,
      typeof failure?.code === "string" ? failure.code : null
    );
  }
}

export const supabaseProcurementService: ProcurementService = {
  pedidosAprovaveis(pedidoIds) {
    if (!pedidoIds.length) return Promise.resolve([]);
    return run<number[]>(
      "compras_pedidos_aprovaveis",
      { p_pedido_ids: pedidoIds },
      "Não foi possível verificar a autorização para decidir pedidos."
    ).then(result => result ?? []);
  },

  consultarSaldos(filters) {
    return run<BalanceSnapshot>(
      "gestao_atas_consulta_saldos",
      {
        p_ata_id: filters.ataId,
        p_item_ata_id: filters.itemId,
        p_orgao_id: filters.orgaoId,
        p_periodo_inicio: filters.periodoInicio,
        p_periodo_fim: filters.periodoFim,
        p_limite: filters.limite ?? 2000,
      },
      "Não foi possível consultar o saldo canônico."
    ).then(result => result ?? {});
  },

  ajustarSaldo(itemId, novoSaldo, justificativa, requestId) {
    return run<Record<string, unknown>>(
      "gestao_atas_ajustar_saldo_idempotente",
      {
        p_request_id: requestId || crypto.randomUUID(),
        p_item_ata_id: itemId,
        p_saldo_novo: novoSaldo,
        p_justificativa: justificativa,
      },
      "O ajuste de saldo foi recusado."
    );
  },

  reconciliar(ataId) {
    return run<BalanceSnapshot>(
      "gestao_atas_reconciliacao",
      { p_ata_id: ataId, p_limite: 2000 },
      "A reconciliação foi recusada."
    ).then(result => result ?? {});
  },

  enviarAprovacao(pedidoId) {
    return run(
      "compras_enviar_pedido_aprovacao",
      { p_pedido_id: pedidoId },
      "O envio para aprovação foi recusado."
    );
  },

  ajustarItensPedido(pedidoId, rascunho, itens, justificativa, requestId) {
    return run(
      rascunho
        ? "compras_substituir_itens_pedido_idempotente"
        : "compras_ajustar_itens_pedido_idempotente",
      {
        p_request_id: requestId || crypto.randomUUID(),
        p_pedido_id: pedidoId,
        p_itens: itens.map(item =>
          rascunho
            ? {
                item_ata_id: item.itemAtaId,
                quantidade: item.quantidade,
                lote_numero: null,
              }
            : {
                item_pedido_id: item.itemPedidoId,
                quantidade: item.quantidade,
              }
        ),
        ...(rascunho ? {} : { p_justificativa: justificativa?.trim() ?? null }),
      },
      "O ajuste dos itens foi recusado."
    );
  },

  responderDevolucao(pedidoId, aceitar, justificativa, requestId) {
    return run(
      "compras_responder_devolucao_idempotente",
      {
        p_request_id: requestId || crypto.randomUUID(),
        p_pedido_id: pedidoId,
        p_aceitar: aceitar,
        p_justificativa: aceitar ? null : justificativa?.trim() ?? null,
      },
      "A resposta à devolução foi recusada."
    );
  },

  decidirPedido(pedidoId, decisao, input) {
    if (decisao === "aprovar")
      return run(
        "compras_aprovar_pedido",
        { p_pedido_id: pedidoId },
        "A aprovação foi recusada."
      );
    if (decisao === "devolver")
      return run(
        "compras_devolver_pedido_idempotente",
        {
          p_request_id: input.requestId || crypto.randomUUID(),
          p_pedido_id: pedidoId,
          p_itens: input.itens ?? [],
          p_justificativa: input.justificativa ?? "",
        },
        "A devolução foi recusada."
      );
    return run(
      "compras_rejeitar_pedido",
      {
        p_pedido_id: pedidoId,
        p_justificativa: input.justificativa ?? "",
      },
      "A rejeição foi recusada."
    );
  },

  atualizarDataPrevistaEntrega(pedidoId, data) {
    return run<Record<string, unknown>>(
      "compras_atualizar_data_prevista_entrega",
      { p_pedido_id: pedidoId, p_data_prevista_entrega: data },
      "A previsão de entrega não pôde ser atualizada."
    );
  },

  registrarEntrega(input) {
    return run<Record<string, unknown>>(
      "compras_registrar_entrega_idempotente",
      {
        p_request_id: input.requestId || crypto.randomUUID(),
        p_pedido_id: input.pedidoId,
        p_itens: input.itens.map(item => ({
          item_pedido_id: item.item_pedido_id,
          quantidade: item.quantidade,
          observacao: item.observacao ?? null,
          ...(item.composicao ? {
            composicao: {
              quantidade_fisica: item.composicao.quantidadeFisica,
              unidades_esperadas: item.composicao.unidadesEsperadas,
              medida_esperada: item.composicao.medidaEsperada,
              unidades_recebidas: item.composicao.unidadesRecebidas,
              medida_recebida: item.composicao.medidaRecebida,
              unidade_medida: item.composicao.unidadeMedida ?? null,
              conteudo_esperado: item.composicao.conteudoEsperado ?? null,
              conteudo_recebido: item.composicao.conteudoRecebido ?? null,
              fator_equivalencia: item.composicao.fatorEquivalencia ?? null,
              quantidade_equivalente: item.composicao.quantidadeEquivalente ?? null,
              tipo_divergencia: item.composicao.tipoDivergencia ?? null,
              diferenca_equivalencia: item.composicao.diferencaEquivalencia ?? null,
              percentual_variacao: item.composicao.percentualVariacao ?? null,
            },
          } : {}),
        })),
        p_tipo: input.tipo ?? "PARCIAL",
        p_data_entrega: input.dataEntrega ?? null,
        p_documento: input.documento ?? null,
        p_observacao: input.observacao ?? null,
        p_ocorrencia: input.ocorrencia ?? null,
      },
      "A entrega foi recusada.",
      { retry: true }
    );
  },

  conciliarConsumo(input) {
    return run<Record<string, unknown>>(
      "compras_conciliar_consumo_pedido_idempotente",
      {
        p_request_id: input.requestId || crypto.randomUUID(),
        p_pedido_id: input.pedidoId,
        p_lancamentos: input.lancamentos,
        p_observacao: input.observacao ?? null,
        p_data_consumo: input.dataConsumo ?? null,
      },
      "A conciliação de consumo foi recusada.",
      { retry: true }
    );
  },

  encerrarPedido(pedidoId, observacao, requestId) {
    return run<Record<string, unknown>>(
      "compras_encerrar_pedido_idempotente",
      { p_request_id: requestId || crypto.randomUUID(), p_pedido_id: pedidoId, p_observacao: observacao ?? null },
      "O encerramento foi recusado.",
      { retry: true }
    );
  },

  solicitarEstorno(input) {
    return run(
      "compras_solicitar_estorno_idempotente",
      {
        p_request_id: input.requestId || crypto.randomUUID(),
        p_pedido_id: input.pedidoId,
        p_itens: input.itens,
        p_justificativa: input.justificativa,
      },
      "A solicitação de estorno foi recusada."
    );
  },

  decidirEstorno(estornoId, aprovar, observacao, requestId) {
    return run(
      "compras_aprovar_estorno_idempotente",
      {
        p_request_id: requestId || crypto.randomUUID(),
        p_estorno_id: estornoId,
        p_aprovar: aprovar,
        p_observacao: observacao ?? null,
      },
      "A decisão do estorno foi recusada."
    );
  },

  liberarReserva(reservaId, motivo, requestId) {
    return run<Record<string, unknown>>(
      "compras_liberar_reserva_idempotente",
      { p_request_id: requestId || crypto.randomUUID(), p_reserva_id: reservaId, p_motivo: motivo },
      "A liberação da reserva foi recusada."
    );
  },

  registrarOcorrencia(input) {
    return run(
      "compras_registrar_ocorrencia",
      {
        p_pedido_id: input.pedidoId,
        p_tipo: input.tipo,
        p_descricao: input.descricao,
        p_severidade: input.severidade,
        p_entrega_id: input.entregaId ?? null,
      },
      "A pendência não pôde ser aberta."
    );
  },

  resolverOcorrencia(ocorrenciaId, resolucao) {
    return run(
      "compras_resolver_ocorrencia",
      { p_ocorrencia_id: ocorrenciaId, p_resolucao: resolucao },
      "A resolução da pendência foi recusada."
    );
  },

  cancelarPedido(pedidoId, justificativa) {
    return run(
      "compras_cancelar_pedido",
      { p_pedido_id: pedidoId, p_justificativa: justificativa },
      "O cancelamento foi recusado."
    );
  },

  criarPedido(input) {
    return run<NewOrderResult>(
      "compras_finalizar_carrinho",
      {
        p_pedidos: [
          {
            numero_pedido: input.numero,
            ata_id: input.ataId,
            orgao_solicitante_id: input.orgaoId,
            fornecedor_id: input.fornecedorId,
            data_solicitacao: new Date().toISOString().slice(0, 10),
            unidade_id: input.unidadeLegado || input.unidadeId,
            unidade_organizacional_id: input.unidadeId,
            itens: input.itens.map(item => ({
              item_ata_id: item.item_ata_id,
              quantidade: item.quantidade,
              lote_numero: null,
            })),
            local_entrega: input.localEntrega?.trim() || null,
            data_prevista_entrega: input.dataPrevistaEntrega || null,
          },
        ],
      },
      "O pedido não pôde ser criado."
    );
  },

  criarListaCompra(input) {
    const groups = [...input.groups].sort((left, right) => left.ataId - right.ataId);
    return run<NewOrderResult>(
      "compras_finalizar_lista_compra",
      {
        p_request_id: input.requestId,
        p_numero_lista: input.numero.trim(),
        p_orgao_solicitante_id: input.orgaoId,
        p_unidade_id: input.unidadeLegado || input.unidadeId,
        p_unidade_organizacional_id: input.unidadeId,
        p_local_entrega: input.localEntrega?.trim() || null,
        p_data_prevista_entrega: input.dataPrevistaEntrega || null,
        p_pedidos: groups.map((group, index) => ({
          numero_pedido: `${input.numero.trim()}-${String(index + 1).padStart(2, "2")}`,
          ata_id: group.ataId,
          fornecedor_id: group.fornecedorId,
          data_solicitacao: new Date().toISOString().slice(0, 10),
          unidade_id: input.unidadeLegado || input.unidadeId,
          unidade_organizacional_id: input.unidadeId,
          itens: group.itens.map(item => ({
            item_ata_id: item.item_ata_id,
            quantidade: item.quantidade,
            lote_numero: null,
          })),
          local_entrega: input.localEntrega?.trim() || null,
          data_prevista_entrega: input.dataPrevistaEntrega || null,
        })),
      },
      "A lista de compra não pôde ser criada.",
      { retry: true }
    );
  },
};

/** Lança o erro de serviço sem perder a mensagem original da RPC. */
export function procurementErrorText(error: unknown): string {
  if (error instanceof ProcurementServiceError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error ?? "");
}
