import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock3,
  FileWarning,
  PackageCheck,
  RefreshCw,
  Search,
  Truck,
  Undo2,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { AtasWorkspaceData, Pedido } from "@/lib/atas";
import { formatDate, formatMoney, formatNumber } from "@/lib/atas";
import {
  callAtaRpc,
  callAtaRpcWithRetry,
} from "@/lib/atasOperations";
import {
  PEDIDO_ESTADOS,
  pedidoEstado,
  pedidoEstadoLabel,
} from "@/lib/procurementStates";

type OrderQueue = "all" | "requests" | "approvals" | "receipts";
type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  initialQueue?: OrderQueue;
};
type LateRow = {
  pedido: Pedido;
  ataNumber: string;
  supplierName: string;
  supplierCnpj: string;
  dueDate: string;
  daysLate: number;
  pendingItems: Array<{ description: string; pending: number }>;
  delivered: number;
  requested: number;
};
const dayMs = 86400000;
function daysBetween(start: string, end: string) {
  const a = new Date(`${start.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${end.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor((b - a) / dayMs));
}
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function ProcurementOrdersPage({
  data,
  busy,
  onRefresh,
  onFeedback,
  initialQueue = "all",
}: Props) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("TODOS");
  const [scope, setScope] = useState<OrderQueue>(initialQueue);
  const [supplierFilter, setSupplierFilter] = useState("TODOS");
  const [showLateOnly, setShowLateOnly] = useState(false);
  const [selectedPedidoId, setSelectedPedidoId] = useState<number | null>(null);
  useEffect(() => {
    setScope(initialQueue);
  }, [initialQueue]);
  const rows = useMemo(
    () =>
      data.pedidos.filter(pedido => {
        const ata = data.atas.find(value => value.id === pedido.ata_id);
        const q = search.toLocaleLowerCase("pt-BR");
        const state = pedidoEstado(pedido);
        const matchesQueue =
          scope === "all" ||
          (scope === "requests" && ["RASCUNHO", "DEVOLVIDO"].includes(state)) ||
          (scope === "approvals" &&
            ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state)) ||
          (scope === "receipts" &&
            [
              "APROVADO",
              "EM_RECEBIMENTO",
              "PARCIALMENTE_RECEBIDO",
              "COM_DIVERGENCIA",
              "RECEBIDO",
            ].includes(state));
        return (
          (!q ||
            `${pedido.numero_pedido || ""} ${ata?.numero_ata || ""}`
              .toLocaleLowerCase("pt-BR")
              .includes(q)) &&
          (status === "TODOS" || state === status) &&
          matchesQueue
        );
      }),
    [data, search, status, scope]
  );
  const lateRows = useMemo<LateRow[]>(
    () =>
      data.pedidos.flatMap(pedido => {
        if (
          !pedido.data_prevista_entrega ||
          pedido.data_prevista_entrega >= todayIso() ||
          ![
            "APROVADO",
            "EM_RECEBIMENTO",
            "PARCIALMENTE_RECEBIDO",
            "COM_DIVERGENCIA",
          ].includes(pedidoEstado(pedido))
        )
          return [];
        const items = data.itensPedidos.filter(
          item => item.pedido_id === pedido.id
        );
        const pendingItems = items
          .map(item => {
            const delivered = data.entregasItens
              .filter(
                delivery =>
                  delivery.pedido_id === pedido.id &&
                  delivery.item_pedido_id === item.id
              )
              .reduce(
                (sum, delivery) => sum + Number(delivery.quantidade || 0),
                0
              );
            return {
              description: String(item.item_ata_id),
              pending: Math.max(
                0,
                Number(item.quantidade_solicitada || 0) - delivered
              ),
            };
          })
          .filter(item => item.pending > 0);
        if (!pendingItems.length) return [];
        const ata = data.atas.find(value => value.id === pedido.ata_id);
        const fornecedorId = pedido.fornecedor_id ?? ata?.fornecedor_id;
        const supplier = data.fornecedores.find(
          value => value.id === fornecedorId
        );
        const delivered = items.reduce(
          (sum, item) =>
            sum +
            data.entregasItens
              .filter(
                delivery =>
                  delivery.pedido_id === pedido.id &&
                  delivery.item_pedido_id === item.id
              )
              .reduce(
                (inner, delivery) => inner + Number(delivery.quantidade || 0),
                0
              ),
          0
        );
        const requested = items.reduce(
          (sum, item) => sum + Number(item.quantidade_solicitada || 0),
          0
        );
        return [
          {
            pedido,
            ataNumber: ata?.numero_ata || "Ata não localizada",
            supplierName:
              supplier?.nome_fantasia ||
              supplier?.razao_social ||
              "Fornecedor não informado",
            supplierCnpj: supplier?.cnpj || "CNPJ não informado",
            dueDate: pedido.data_prevista_entrega,
            daysLate: daysBetween(pedido.data_prevista_entrega, todayIso()),
            pendingItems,
            delivered,
            requested,
          },
        ];
      }),
    [data]
  );
  const filteredLateRows = lateRows.filter(
    row =>
      supplierFilter === "TODOS" ||
      String(
        row.pedido.fornecedor_id ||
          data.atas.find(ata => ata.id === row.pedido.ata_id)?.fornecedor_id ||
          ""
      ) === supplierFilter
  );
  const supplierSummary = useMemo(
    () =>
      Object.values(
        filteredLateRows.reduce<
          Record<
            string,
            {
              name: string;
              cnpj: string;
              orders: number;
              pending: number;
              value: number;
              days: number;
            }
          >
        >((acc, row) => {
          const key = row.supplierCnpj + row.supplierName;
          const item = acc[key] || {
            name: row.supplierName,
            cnpj: row.supplierCnpj,
            orders: 0,
            pending: 0,
            value: 0,
            days: 0,
          };
          item.orders += 1;
          item.pending += row.pendingItems.reduce(
            (sum, pending) => sum + pending.pending,
            0
          );
          item.value += Number(row.pedido.valor_total || 0);
          item.days += row.daysLate;
          acc[key] = item;
          return acc;
        }, {})
      ).map(item => ({
        ...item,
        averageDays: item.orders ? Math.round(item.days / item.orders) : 0,
      })),
    [filteredLateRows]
  );
  const action = async (
    id: number,
    rpc: string,
    args: Record<string, unknown>,
    message: string
  ) => {
    try {
      await callAtaRpcWithRetry(rpc, { p_pedido_id: id, ...args });
      onFeedback(message);
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "A operação foi recusada pelo Supabase.",
        true
      );
    }
  };
  const approvePedido = (pedido: Pedido) => {
    const number = pedido.numero_pedido || `Pedido #${pedido.id}`;
    if (
      !window.confirm(
        `Aprovar ${number}? O backend validará o saldo e criará uma reserva ativa. A aprovação não reduz o saldo nem registra consumo; o consumo e o encerramento dependem de uma etapa posterior. Prossiga somente com um pedido de teste autorizado.`
      )
    )
      return;
    void action(
      pedido.id,
      "compras_aprovar_pedido",
      {},
      "Pedido aprovado; reserva ativa registrada, sem baixa de saldo."
    );
  };
  const justify = (label: string) => {
    const value = window.prompt(label);
    return value?.trim() || null;
  };
  const delivery = async (
    pedidoId: number,
    items: typeof data.itensPedidos
  ) => {
    const deliveryRows = items
      .map(item => ({
        item_pedido_id: item.id,
        quantidade: Number(
          window.prompt(
            `Quantidade entregue para o item ${item.item_ata_id}`,
            "0"
          ) || 0
        ),
      }))
      .filter(item => item.quantidade > 0);
    if (!deliveryRows.length) return;
    const document =
      window.prompt("Documento de referência (opcional)") || null;
    const observation =
      window.prompt("Observação da entrega (opcional)") || null;
    const hasIssue = window.confirm(
      "Registrar uma divergência nesta mesma conferência? Clique em Cancelar para concluir sem pendência."
    );
    let occurrence: Record<string, unknown> | null = null;
    if (hasIssue) {
      const type =
        window
          .prompt(
            "Tipo: DIVERGENCIA, AVARIA, ATRASO, RECUSA, DEVOLUCAO ou OUTRA",
            "DIVERGENCIA"
          )
          ?.trim()
          .toUpperCase() || "DIVERGENCIA";
      const description = window
        .prompt("Descrição da divergência (mínimo de 5 caracteres)")
        ?.trim();
      if (!description || description.length < 5)
        return onFeedback(
          "A descrição da divergência deve possuir pelo menos 5 caracteres.",
          true
        );
      const severity =
        window
          .prompt("Severidade: NORMAL, ALTA ou CRITICA", "ALTA")
          ?.trim()
          .toUpperCase() || "ALTA";
      occurrence = {
        tipo: type,
        severidade: severity,
        descricao: description,
        bloqueante: true,
      };
    }
    await action(
      pedidoId,
      "compras_registrar_entrega",
      {
        p_itens: deliveryRows,
        p_tipo: "PARCIAL",
        p_data_entrega: new Date().toISOString().slice(0, 10),
        p_documento: document,
        p_observacao: observation,
        p_ocorrencia: occurrence,
      },
      occurrence
        ? "Entrega registrada e divergência aberta na fila de pendências."
        : "Entrega registrada."
    );
  };
  const adjustItems = async (
    pedidoId: number,
    items: typeof data.itensPedidos,
    state: string
  ) => {
    const rows: Array<Record<string, unknown>> = [];
    for (const item of items) {
      const value = window.prompt(
        `Quantidade para o item ${item.item_ata_id}`,
        String(item.quantidade_solicitada)
      );
      if (value === null) return;
      const quantity = Number(value);
      if (!Number.isFinite(quantity) || quantity <= 0)
        return onFeedback(
          "Todas as quantidades devem ser maiores que zero.",
          true
        );
      rows.push(
        state === "RASCUNHO"
          ? {
              item_ata_id: item.item_ata_id,
              quantidade: quantity,
              lote_numero: null,
            }
          : { item_pedido_id: item.id, quantidade: quantity }
      );
    }
    const justification =
      state === "RASCUNHO"
        ? null
        : justify(
            "Justificativa do ajuste dos itens (mínimo de 10 caracteres)"
          );
    if (state !== "RASCUNHO" && (!justification || justification.length < 10))
      return onFeedback(
        "A justificativa do ajuste deve ter pelo menos 10 caracteres.",
        true
      );
    await action(
      pedidoId,
      state === "RASCUNHO"
        ? "compras_substituir_itens_pedido"
        : "compras_ajustar_itens_pedido",
      {
        p_itens: rows,
        ...(state === "RASCUNHO" ? {} : { p_justificativa: justification }),
      },
      "Itens do pedido atualizados pelo Supabase."
    );
  };
  const respondReturn = async (pedidoId: number, accept: boolean) => {
    const justification = accept
      ? null
      : justify(
          "Justificativa da contestação da devolução (mínimo de 10 caracteres)"
        );
    if (!accept && (!justification || justification.length < 10))
      return onFeedback(
        "A contestação deve ter pelo menos 10 caracteres.",
        true
      );
    await action(
      pedidoId,
      "compras_responder_devolucao",
      { p_aceitar: accept, p_justificativa: justification },
      accept
        ? "Devolução aceita; pedido voltou para aprovação."
        : "Devolução contestada; pedido voltou para aprovação."
    );
  };
  const requestReversal = async (
    pedidoId: number,
    items: typeof data.itensPedidos
  ) => {
    const justification = justify(
      "Justificativa do estorno (mínimo de 10 caracteres)"
    );
    if (!justification || justification.length < 10)
      return onFeedback(
        "A justificativa do estorno deve ter pelo menos 10 caracteres.",
        true
      );
    const reversalRows = items
      .map(item => ({
        item_pedido_id: item.id,
        quantidade: Number(
          window.prompt(
            `Quantidade a estornar para o item ${item.item_ata_id}`,
            String(item.quantidade_solicitada)
          ) || 0
        ),
      }))
      .filter(item => item.quantidade > 0);
    if (reversalRows.length)
      await action(
        pedidoId,
        "compras_solicitar_estorno",
        { p_itens: reversalRows, p_justificativa: justification },
        "Solicitação de estorno enviada."
      );
  };
  const reconcileConsumption = async (
    pedidoId: number,
    items: typeof data.itensPedidos
  ) => {
    const rows = items
      .map(item => {
        const delivered = data.entregasItens
          .filter(
            delivery =>
              delivery.pedido_id === pedidoId &&
              delivery.item_pedido_id === item.id
          )
          .reduce((sum, delivery) => sum + Number(delivery.quantidade || 0), 0);
        const consumed = data.consumos
          .filter(
            consumo =>
              consumo.pedido_id === pedidoId &&
              consumo.item_pedido_id === item.id
          )
          .reduce((sum, consumo) => sum + Number(consumo.quantidade || 0), 0);
        const remaining = Math.max(
          0,
          Math.min(delivered, Number(item.quantidade_solicitada || 0)) -
            consumed
        );
        if (!remaining) return null;
        const quantity = Number(
          window.prompt(
            `Quantidade consumida para o item ${item.item_ata_id} (restante: ${remaining})`,
            String(remaining)
          ) || 0
        );
        if (quantity <= 0) return null;
        const latestDeliveryItem = data.entregasItens
          .filter(
            delivery =>
              delivery.pedido_id === pedidoId &&
              delivery.item_pedido_id === item.id
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .at(-1);
        return {
          item_pedido_id: item.id,
          quantidade: quantity,
          entrega_item_id: latestDeliveryItem?.id || null,
        };
      })
      .filter(
        (
          item
        ): item is {
          item_pedido_id: number;
          quantidade: number;
          entrega_item_id: string | null;
        } => Boolean(item)
      );
    if (!rows.length) return;
    const observation =
      window.prompt("Observação da conciliação (opcional)") || null;
    await action(
      pedidoId,
      "compras_conciliar_consumo_pedido",
      {
        p_lancamentos: rows,
        p_observacao: observation,
        p_data_consumo: new Date().toISOString().slice(0, 10),
      },
      "Consumo conciliado com pedido e entrega."
    );
  };
  const approveReversal = async (estornoId: number) => {
    const observation =
      window.prompt("Observação da decisão (opcional)") || null;
    try {
      await callAtaRpc("compras_aprovar_estorno", {
        p_estorno_id: estornoId,
        p_aprovar: true,
        p_observacao: observation,
      });
      onFeedback("Estorno aprovado.");
      onRefresh();
    } catch (error) {
      onFeedback(
        error instanceof Error
          ? error.message
          : "A aprovação do estorno foi recusada.",
        true
      );
    }
  };
  const visibleRows = showLateOnly
    ? rows.filter(pedido => lateRows.some(row => row.pedido.id === pedido.id))
    : rows;
  const selectedPedido =
    selectedPedidoId === null
      ? null
      : data.pedidos.find(pedido => pedido.id === selectedPedidoId) || null;
  const selectedItems = selectedPedido
    ? data.itensPedidos.filter(item => item.pedido_id === selectedPedido.id)
    : [];
  const selectedState = selectedPedido ? pedidoEstado(selectedPedido) : null;
  const selectedReservation = selectedItems.reduce(
    (sum, item) =>
      sum +
      data.reservas
        .filter(
          reserve =>
            reserve.item_pedido_id === item.id &&
            ["ATIVA", "RESERVADA"].includes(reserve.status)
        )
        .reduce((inner, reserve) => inner + Number(reserve.quantidade || 0), 0),
    0
  );
  const selectedConsumed = selectedItems.reduce(
    (sum, item) =>
      sum +
      data.consumos
        .filter(consumo => consumo.item_pedido_id === item.id)
        .reduce((inner, consumo) => inner + Number(consumo.quantidade || 0), 0),
    0
  );
  const selectedRisks = selectedPedido
    ? [
        ...(selectedState &&
        ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(selectedState)
          ? []
          : ["Pedido fora da fila de aprovação"]),
        ...(selectedItems.some(item => {
          const ataItem = data.itens.find(
            value => value.id === item.item_ata_id
          );
          return (
            Number(item.quantidade_solicitada || 0) >
            Number(ataItem?.saldo_quantidade || 0)
          );
        })
          ? ["Quantidade acima do saldo atual"]
          : []),
        ...(selectedItems.some(item => {
          const delivered = data.entregasItens
            .filter(delivery => delivery.item_pedido_id === item.id)
            .reduce(
              (sum, delivery) => sum + Number(delivery.quantidade || 0),
              0
            );
          return delivered < Number(item.quantidade_solicitada || 0);
        })
          ? ["Entrega integral ainda pendente"]
          : []),
        ...(selectedItems.some(item => {
          const consumed = data.consumos
            .filter(consumo => consumo.item_pedido_id === item.id)
            .reduce((sum, consumo) => sum + Number(consumo.quantidade || 0), 0);
          return (
            consumed < Number(item.quantidade_solicitada || 0) &&
            selectedState === "RECEBIDO"
          );
        })
          ? ["Consumo ainda não conciliado"]
          : []),
        ...(data.ocorrencias.some(
          issue =>
            issue.pedido_id === selectedPedido.id &&
            issue.bloqueante &&
            !issue.resolvida
        )
          ? ["Pendência bloqueante em aberto"]
          : []),
      ]
    : [];
  return (
    <div className="proc-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Fluxo transacional</span>
          <section className="proc-approval-summary">
            <div>
              <span>Pedidos na fila</span>
              <strong>{rows.length}</strong>
              <small>
                {scope === "approvals"
                  ? "aguardando decisão"
                  : "conforme o filtro atual"}
              </small>
            </div>
            <div>
              <span>Valor filtrado</span>
              <strong>
                {formatMoney(
                  rows.reduce(
                    (sum, pedido) => sum + Number(pedido.valor_total || 0),
                    0
                  )
                )}
              </strong>
              <small>snapshot autorizado</small>
            </div>
            <div>
              <span>Riscos ou atrasos</span>
              <strong>
                {
                  rows.filter(
                    pedido =>
                      lateRows.some(row => row.pedido.id === pedido.id) ||
                      data.ocorrencias.some(
                        issue =>
                          issue.pedido_id === pedido.id &&
                          issue.bloqueante &&
                          !issue.resolvida
                      )
                  ).length
                }
              </strong>
              <small>exigem atenção operacional</small>
            </div>
          </section>
          {selectedPedido && (
            <aside className="proc-approval-detail">
              <header>
                <div>
                  <span>Detalhe para decisão</span>
                  <h2>
                    {selectedPedido.numero_pedido ||
                      `Pedido #${selectedPedido.id}`}
                  </h2>
                  <p>
                    {data.atas.find(ata => ata.id === selectedPedido.ata_id)
                      ?.numero_ata || "Ata não localizada"}{" "}
                    · {pedidoEstadoLabel(selectedState || "RASCUNHO")}
                  </p>
                </div>
                <button
                  type="button"
                  className="proc-icon-button"
                  onClick={() => setSelectedPedidoId(null)}
                  aria-label="Fechar detalhe"
                >
                  ×
                </button>
              </header>
              <div className="proc-approval-detail-grid">
                <div>
                  <span>Valor</span>
                  <strong>{formatMoney(selectedPedido.valor_total)}</strong>
                </div>
                <div>
                  <span>Itens</span>
                  <strong>{selectedItems.length}</strong>
                </div>
                <div>
                  <span>Reserva ativa</span>
                  <strong>{formatNumber(selectedReservation)}</strong>
                </div>
                <div>
                  <span>Consumido</span>
                  <strong>{formatNumber(selectedConsumed)}</strong>
                </div>
              </div>
              <section>
                <strong>Riscos e pré-condições</strong>
                {selectedRisks.length ? (
                  <ul className="proc-approval-risks">
                    {selectedRisks.map(risk => (
                      <li key={risk}>{risk}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="proc-approval-ok">
                    Nenhum risco detectado no snapshot. A RPC ainda revalidará
                    permissão, alçada, saldo e concorrência.
                  </p>
                )}
              </section>
              <section>
                <strong>Itens e disponibilidade</strong>
                {selectedItems.map(item => {
                  const ataItem = data.itens.find(
                    value => value.id === item.item_ata_id
                  );
                  return (
                    <div className="proc-approval-item" key={item.id}>
                      <span>
                        {ataItem?.item_numero || item.item_ata_id} ·{" "}
                        {ataItem?.descricao || "Item"}
                      </span>
                      <small>
                        solicitado {formatNumber(item.quantidade_solicitada)} ·
                        saldo atual {formatNumber(ataItem?.saldo_quantidade)}
                      </small>
                    </div>
                  );
                })}
              </section>
              <section>
                <strong>Timeline recente</strong>
                {data.eventos
                  .filter(event => event.pedido_id === selectedPedido.id)
                  .slice(0, 5)
                  .map(event => (
                    <p className="proc-approval-event" key={event.id}>
                      <Clock3 size={12} /> {formatDate(event.ocorrido_em)} ·{" "}
                      {event.evento}
                    </p>
                  ))}
              </section>
            </aside>
          )}
          <h1>
            {scope === "requests"
              ? "Solicitações"
              : scope === "approvals"
                ? "Aprovações"
                : scope === "receipts"
                  ? "Recebimentos"
                  : "Pedidos e aprovações"}
          </h1>
          <p>
            Acompanhe a fila selecionada, reservas, entregas, estornos e a
            trilha operacional.
          </p>
        </div>
        <button className="proc-button" onClick={onRefresh} disabled={busy}>
          <RefreshCw size={15} /> Atualizar
        </button>
      </div>
      <section className="proc-late-report">
        <header className="proc-section-title">
          <div>
            <span>Monitoramento de prazos</span>
            <strong>Entregas atrasadas por fornecedor</strong>
          </div>
          <span
            className={`proc-tag ${filteredLateRows.length ? "proc-tag--danger" : "proc-tag--ok"}`}
          >
            <AlertTriangle size={12} /> {filteredLateRows.length} pedido(s) em
            atraso
          </span>
        </header>
        <div className="proc-late-metrics">
          <div>
            <strong>
              {new Set(filteredLateRows.map(row => row.supplierCnpj)).size}
            </strong>
            <span>fornecedores afetados</span>
          </div>
          <div>
            <strong>
              {filteredLateRows
                .reduce(
                  (sum, row) =>
                    sum +
                    row.pendingItems.reduce(
                      (inner, item) => inner + item.pending,
                      0
                    ),
                  0
                )
                .toLocaleString("pt-BR")}
            </strong>
            <span>unidades pendentes</span>
          </div>
          <div>
            <strong>
              {formatMoney(
                filteredLateRows.reduce(
                  (sum, row) => sum + Number(row.pedido.valor_total || 0),
                  0
                )
              )}
            </strong>
            <span>valor em pedidos</span>
          </div>
        </div>
        <div className="proc-toolbar">
          <select
            value={supplierFilter}
            onChange={event => setSupplierFilter(event.target.value)}
            aria-label="Filtrar atrasos por fornecedor"
          >
            <option value="TODOS">Todos os fornecedores</option>
            {data.fornecedores
              .filter(supplier =>
                lateRows.some(row => row.supplierCnpj === supplier.cnpj)
              )
              .map(supplier => (
                <option key={supplier.id} value={String(supplier.id)}>
                  {supplier.nome_fantasia || supplier.razao_social}
                </option>
              ))}
          </select>
          <label className="proc-check-filter">
            <input
              type="checkbox"
              checked={showLateOnly}
              onChange={event => setShowLateOnly(event.target.checked)}
            />{" "}
            Mostrar somente pedidos atrasados na lista
          </label>
        </div>
        {supplierSummary.length > 0 && (
          <div className="proc-table-wrap">
            <table className="proc-table proc-late-table">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>Pedidos</th>
                  <th>Itens pendentes</th>
                  <th>Atraso médio</th>
                  <th>Valor envolvido</th>
                </tr>
              </thead>
              <tbody>
                {supplierSummary.map(supplier => (
                  <tr key={`${supplier.cnpj}-${supplier.name}`}>
                    <td>
                      <strong>{supplier.name}</strong>
                      <small>{supplier.cnpj}</small>
                    </td>
                    <td>{supplier.orders}</td>
                    <td>{supplier.pending.toLocaleString("pt-BR")}</td>
                    <td>{supplier.averageDays} dia(s)</td>
                    <td>{formatMoney(supplier.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {filteredLateRows.length > 0 && (
          <div className="proc-late-detail-list">
            {filteredLateRows.map(row => (
              <article key={row.pedido.id}>
                <div>
                  <strong>{row.supplierName}</strong>
                  <small>
                    {row.supplierCnpj} · {row.ataNumber} ·{" "}
                    {row.pedido.numero_pedido || `Pedido #${row.pedido.id}`}
                  </small>
                </div>
                <div>
                  <span className="proc-tag proc-tag--danger">
                    {row.daysLate} dia(s) de atraso
                  </span>
                  <small>
                    Prazo: {formatDate(row.dueDate)} ·{" "}
                    {row.pendingItems
                      .map(
                        item =>
                          `${item.description}: ${formatNumber(item.pending)} pendente(s)`
                      )
                      .join(" · ")}
                  </small>
                </div>
              </article>
            ))}
          </div>
        )}
        {!filteredLateRows.length && (
          <div className="proc-empty">
            <FileWarning size={20} /> Nenhuma entrega atrasada com prazo
            informado.
          </div>
        )}
      </section>
      <div className="proc-toolbar">
        <label className="proc-search">
          <Search size={16} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar pedido ou ata"
            aria-label="Buscar pedido ou ata"
          />
        </label>
        <select
          value={scope}
          onChange={e => setScope(e.target.value as OrderQueue)}
          aria-label="Selecionar fila de pedidos"
        >
          <option value="all">Todos os pedidos</option>
          <option value="requests">Solicitações em andamento</option>
          <option value="approvals">Aprovações pendentes</option>
          <option value="receipts">Recebimentos</option>
        </select>
        <select
          value={status}
          onChange={e => setStatus(e.target.value)}
          aria-label="Filtrar pedidos por estado"
        >
          <option value="TODOS">Todos os status</option>
          {PEDIDO_ESTADOS.map(item => (
            <option key={item} value={item}>
              {pedidoEstadoLabel(item)}
            </option>
          ))}
        </select>
      </div>
      <div className="proc-orders-list">
        {visibleRows.map(pedido => {
          const ata = data.atas.find(value => value.id === pedido.ata_id);
          const items = data.itensPedidos.filter(
            item => item.pedido_id === pedido.id
          );
          const events = data.eventos
            .filter(event => event.pedido_id === pedido.id)
            .slice(0, 5);
          const state = pedidoEstado(pedido);
          const reversals = data.estornos.filter(
            item => item.pedido_id === pedido.id
          );
          const late = lateRows.find(row => row.pedido.id === pedido.id);
          return (
            <article
              className={`proc-order-card${selectedPedidoId === pedido.id ? " is-selected" : ""}`}
              key={pedido.id}
              onClick={() => setSelectedPedidoId(pedido.id)}
            >
              <header>
                <div>
                  <span className="section-kicker">
                    {pedido.numero_pedido || `Pedido #${pedido.id}`}
                  </span>
                  <h3>{ata?.numero_ata || "Ata não localizada"}</h3>
                  <p>
                    {formatDate(pedido.data_solicitacao)} · {items.length}{" "}
                    item(ns) · {formatMoney(pedido.valor_total)}
                    {pedido.data_prevista_entrega
                      ? ` · prazo ${formatDate(pedido.data_prevista_entrega)}`
                      : " · prazo não informado"}
                  </p>
                </div>
                <span
                  className={`proc-tag ${late || ["COM_DIVERGENCIA", "REJEITADO", "CANCELADO"].includes(state) ? "proc-tag--danger" : ["APROVADO", "RECEBIDO", "ENCERRADO"].includes(state) ? "proc-tag--ok" : ["ENVIADO_PARA_ANALISE", "EM_ANALISE", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO"].includes(state) ? "proc-tag--warning" : "proc-tag--neutral"}`}
                >
                  {late ? "ENTREGA ATRASADA" : pedidoEstadoLabel(state)}
                </span>
              </header>
              <div className="proc-order-body">
                <div>
                  <strong>Itens e reservas</strong>
                  {items.map(item => (
                    <p key={item.id}>
                      {item.item_ata_id} ·{" "}
                      {formatNumber(item.quantidade_solicitada)} ·{" "}
                      {formatMoney(item.valor_total)}{" "}
                      <small>
                        reserva:{" "}
                        {data.reservas
                          .filter(reserve => reserve.item_pedido_id === item.id)
                          .reduce(
                            (sum, reserve) =>
                              sum + Number(reserve.quantidade || 0),
                            0
                          )}
                      </small>
                    </p>
                  ))}
                  {reversals.map(item => (
                    <p key={item.id}>
                      <span className="proc-tag proc-tag--warning">
                        Estorno {item.status}
                      </span>{" "}
                      {item.justificativa}
                    </p>
                  ))}
                </div>
                <div>
                  <strong>Timeline</strong>
                  {events.length ? (
                    events.map(event => (
                      <p key={event.id}>
                        <Clock3 size={12} /> {formatDate(event.ocorrido_em)} ·{" "}
                        {event.evento}
                        {event.justificativa ? ` — ${event.justificativa}` : ""}
                      </p>
                    ))
                  ) : (
                    <p>Sem eventos retornados.</p>
                  )}
                </div>
              </div>
              <footer className="proc-order-actions">
                {state === "RASCUNHO" && (
                  <>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() => void adjustItems(pedido.id, items, state)}
                      disabled={busy}
                    >
                      <PackageCheck size={14} /> Ajustar itens
                    </button>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() =>
                        void action(
                          pedido.id,
                          "compras_enviar_pedido_aprovacao",
                          {},
                          "Pedido enviado para aprovação."
                        )
                      }
                      disabled={busy}
                    >
                      <Check size={14} /> Enviar
                    </button>
                  </>
                )}
                {state === "DEVOLVIDO" && (
                  <>
                    <button
                      className="proc-button proc-button--small proc-button--success"
                      onClick={() => void respondReturn(pedido.id, true)}
                      disabled={busy}
                    >
                      <Check size={14} /> Aceitar devolução
                    </button>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() => void respondReturn(pedido.id, false)}
                      disabled={busy}
                    >
                      <Undo2 size={14} /> Contestar devolução
                    </button>
                  </>
                )}
                {["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state) && (
                  <>
                    <button
                      className="proc-button proc-button--small proc-button--success"
                      onClick={() => approvePedido(pedido)}
                      disabled={busy}
                    >
                      <CheckCircle2 size={14} /> Aprovar
                    </button>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() => {
                        const text = justify(
                          "Justificativa da devolução (mínimo de 10 caracteres)"
                        );
                        if (text && text.length >= 10)
                          void action(
                            pedido.id,
                            "compras_devolver_pedido",
                            {
                              p_itens: items.map(item => ({
                                item_pedido_id: item.id,
                                quantidade_sugerida: item.quantidade_solicitada,
                              })),
                              p_justificativa: text,
                            },
                            "Pedido devolvido para ajuste."
                          );
                        else if (text)
                          onFeedback(
                            "A justificativa da devolução deve ter pelo menos 10 caracteres.",
                            true
                          );
                      }}
                      disabled={busy}
                    >
                      <Undo2 size={14} /> Devolver
                    </button>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() => void adjustItems(pedido.id, items, state)}
                      disabled={busy}
                    >
                      <PackageCheck size={14} /> Ajustar itens
                    </button>
                    <button
                      className="proc-button proc-button--small proc-button--danger"
                      onClick={() => {
                        const text = justify(
                          "Justificativa da reprovação (mínimo de 10 caracteres)"
                        );
                        if (text && text.length >= 10)
                          void action(
                            pedido.id,
                            "compras_rejeitar_pedido",
                            { p_justificativa: text },
                            "Pedido rejeitado."
                          );
                      }}
                      disabled={busy}
                    >
                      <XCircle size={14} /> Reprovar
                    </button>
                  </>
                )}
                {[
                  "APROVADO",
                  "EM_RECEBIMENTO",
                  "PARCIALMENTE_RECEBIDO",
                  "COM_DIVERGENCIA",
                  "RECEBIDO",
                ].includes(state) && (
                  <>
                    {state !== "RECEBIDO" && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={() => void delivery(pedido.id, items)}
                        disabled={busy}
                      >
                        <Truck size={14} /> Registrar entrega
                      </button>
                    )}
                    {["PARCIALMENTE_RECEBIDO", "RECEBIDO"].includes(state) && (
                      <button
                        className="proc-button proc-button--small proc-button--success"
                        onClick={() =>
                          void reconcileConsumption(pedido.id, items)
                        }
                        disabled={busy}
                      >
                        <CheckCircle2 size={14} /> Conciliar consumo
                      </button>
                    )}
                    {state === "APROVADO" && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={() => void requestReversal(pedido.id, items)}
                        disabled={busy}
                      >
                        <Undo2 size={14} /> Solicitar estorno
                      </button>
                    )}
                    {state === "RECEBIDO" && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={() => {
                          const text = justify("Observação de encerramento");
                          if (text !== null)
                            void action(
                              pedido.id,
                              "compras_encerrar_pedido",
                              { p_observacao: text },
                              "Pedido encerrado."
                            );
                        }}
                        disabled={
                          busy ||
                          data.reservas.some(
                            reserve =>
                              reserve.pedido_id === pedido.id &&
                              reserve.status === "ATIVA"
                          )
                        }
                        title={
                          data.reservas.some(
                            reserve =>
                              reserve.pedido_id === pedido.id &&
                              reserve.status === "ATIVA"
                          )
                            ? "Concilie o consumo antes de encerrar"
                            : "Encerrar pedido"
                        }
                      >
                        <CheckCircle2 size={14} /> Encerrar
                      </button>
                    )}
                  </>
                )}
                {reversals
                  .filter(item => item.status === "PENDENTE")
                  .map(item => (
                    <button
                      key={item.id}
                      className="proc-button proc-button--small proc-button--success"
                      onClick={() => void approveReversal(item.id)}
                      disabled={busy}
                    >
                      <CheckCircle2 size={14} /> Aprovar estorno #{item.id}
                    </button>
                  ))}
                {[
                  "RASCUNHO",
                  "ENVIADO_PARA_ANALISE",
                  "EM_ANALISE",
                  "DEVOLVIDO",
                ].includes(state) && (
                  <button
                    className="proc-button proc-button--small proc-button--danger"
                    onClick={() => {
                      const text = justify(
                        "Justificativa do cancelamento (mínimo de 10 caracteres)"
                      );
                      if (text && text.length >= 10)
                        void action(
                          pedido.id,
                          "compras_cancelar_pedido",
                          { p_justificativa: text },
                          "Pedido cancelado."
                        );
                    }}
                    disabled={busy}
                  >
                    <XCircle size={14} /> Cancelar
                  </button>
                )}
              </footer>
            </article>
          );
        })}
        {!visibleRows.length && (
          <div className="proc-empty">
            <PackageCheck size={22} /> Nenhum pedido corresponde aos filtros.
          </div>
        )}
      </div>
    </div>
  );
}
