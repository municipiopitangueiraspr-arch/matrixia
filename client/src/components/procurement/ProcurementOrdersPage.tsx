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
import { getPageMetadata, getPageRange } from "@/lib/pagination";
import {
  loadApprovalQueuePage,
  loadOrderDetail,
  loadScalePage,
  type ApprovalQueueRow,
  type OrderDetail,
} from "@/lib/procurementScale";
import { supabase } from "@/lib/supabase";
import {
  PEDIDO_ESTADOS,
  pedidoEstado,
  pedidoEstadoLabel,
} from "@/lib/procurementStates";
import type { StartJourney } from "./workspaces/types";

type OrderQueue = "all" | "requests" | "approvals" | "receipts";
type Props = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  initialQueue?: OrderQueue;
  initialSearch?: string;
  initialSupplier?: string;
  onStartJourney?: StartJourney;
  onOpenReceipts?: () => void;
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
const ORDER_PAGE_SIZE = 25;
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
  initialQueue = "all",
  initialSearch = "",
  initialSupplier = "",
  onStartJourney,
  onOpenReceipts,
}: Props) {
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [status, setStatus] = useState("TODOS");
  const [scope, setScope] = useState<OrderQueue>(initialQueue);
  // Match only suppliers actually loaded under current authorization. A
  // name with no unique match is not silently converted into "all suppliers".
  const [supplierFilter, setSupplierFilter] = useState(() => {
    const normalize = (x:string) => x.normalize("NFD").replace(/\p{M}/gu,"").trim().toLocaleLowerCase("pt-BR");
    const q=normalize(initialSupplier);
    if(!q)return "TODOS";
    const names=(row:AtasWorkspaceData["fornecedores"][number])=>[row.nome_fantasia,row.razao_social].filter((v):v is string=>!!v).map(normalize);
    const exact=data.fornecedores.filter(row=>names(row).includes(q));
    const matches=exact.length?exact:data.fornecedores.filter(row=>names(row).some(name=>name.includes(q)));
    return matches.length===1?String(matches[0].id):"SEM_CORRESPONDENCIA";
  });
  const [showLateOnly, setShowLateOnly] = useState(false);
  const [showBalanceInsufficientOnly, setShowBalanceInsufficientOnly] = useState(false);
  const [selectedPedidoId, setSelectedPedidoId] = useState<number | null>(null);
  const [serverRows, setServerRows] = useState<Pedido[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [serverQueried, setServerQueried] = useState(false);
  const [page, setPage] = useState(1);
  const [serverLoading, setServerLoading] = useState(false);
  const [approvalRows, setApprovalRows] = useState<ApprovalQueueRow[]>([]);
  const [approvalTotal, setApprovalTotal] = useState(0);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalQueueError, setApprovalQueueError] = useState("");
  const [selectedDetail, setSelectedDetail] = useState<OrderDetail | null>(null);
  const [selectedDetailLoading, setSelectedDetailLoading] = useState(false);
  const [selectedDetailError, setSelectedDetailError] = useState("");
  useEffect(() => {
    setScope(initialQueue);
  }, [initialQueue]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    setPage(1);
  }, [scope, status, supplierFilter, showLateOnly, showBalanceInsufficientOnly]);
  useEffect(() => {
    let active = true;
    if (scope === "approvals") {
      setApprovalRows([]);
      setApprovalTotal(0);
      setApprovalQueueError("");
      setApprovalLoading(true);
      void loadApprovalQueuePage({
        page,
        pageSize: ORDER_PAGE_SIZE,
        search: debouncedSearch,
        state: status === "TODOS" ? null : status,
        supplierId: supplierFilter === "TODOS" ? null : supplierFilter === "SEM_CORRESPONDENCIA" ? -1 : Number(supplierFilter),
        onlyLate: showLateOnly,
        onlyBalanceInsufficient: showBalanceInsufficientOnly,
      }).then(result => {
        if (!active) return;
        setApprovalRows(result.rows);
        setApprovalTotal(result.total);
        if (result.page !== page) setPage(result.page);
      }).catch(() => {
        if (!active) return;
        setApprovalRows([]);
        setApprovalTotal(0);
        setApprovalQueueError(
          "Não foi possível carregar a fila de aprovações autorizada. Nenhum pedido pendente foi exibido; tente atualizar ou contate o suporte."
        );
      }).finally(() => {
        if (active) setApprovalLoading(false);
      });
      return () => { active = false; };
    }
    setApprovalLoading(false);
    setApprovalQueueError("");
    if (typeof (supabase as unknown as { rpc?: unknown }).rpc !== "function") {
      setServerQueried(false);
      setServerRows([]);
      setServerTotal(0);
      setServerLoading(false);
      return () => { active = false; };
    }
    setServerQueried(true);
    setServerLoading(true);
    const queueStates = scope === "requests"
      ? ["RASCUNHO", "DEVOLVIDO"]
      : scope === "receipts"
        ? ["APROVADO", "EM_RECEBIMENTO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA", "RECEBIDO"]
        : undefined;
    void loadScalePage({
      resource: "pedidos",
      page,
      pageSize: ORDER_PAGE_SIZE,
      search: debouncedSearch,
      states: status === "TODOS" ? queueStates : [status],
      supplierId: supplierFilter === "TODOS" ? null : supplierFilter === "SEM_CORRESPONDENCIA" ? -1 : Number(supplierFilter),
      onlyLate: showLateOnly,
      onlyBalanceInsufficient: showBalanceInsufficientOnly,
    }).then(result => {
      if (!active) return;
      setServerRows(result.rows);
      setServerTotal(result.total);
      if (result.page !== page) setPage(result.page);
    }).catch(() => {
      if (active) {
        setServerRows([]);
        setServerTotal(0);
      }
    }).finally(() => {
      if (active) setServerLoading(false);
    });
    return () => { active = false; };
  }, [debouncedSearch, page, scope, status, supplierFilter, showLateOnly, showBalanceInsufficientOnly]);
  useEffect(() => {
    if (selectedPedidoId === null) {
      setSelectedDetail(null);
      setSelectedDetailError("");
      return;
    }
    let active = true;
    setSelectedDetailLoading(true);
    setSelectedDetailError("");
    void loadOrderDetail(selectedPedidoId).then(result => {
      if (active) setSelectedDetail(result);
    }).catch(reason => {
      if (!active) return;
      setSelectedDetail(null);
      setSelectedDetailError(reason instanceof Error ? reason.message : "Não foi possível carregar o detalhe server-side do pedido.");
    }).finally(() => {
      if (active) setSelectedDetailLoading(false);
    });
    return () => { active = false; };
  }, [selectedPedidoId]);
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
          (supplierFilter === "TODOS" || String(pedido.fornecedor_id ?? "") === supplierFilter) &&
          matchesQueue
        );
      }),
    [data, search, status, scope, supplierFilter]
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
  // Enquanto a RPC ainda está pendente, preserva o snapshot já carregado para
  // não deixar a tela vazia. Assim que o servidor responde (inclusive com zero
  // linhas), a resposta server-side passa a ser a única fonte da fila.
  const visibleRows = scope === "approvals"
    ? approvalRows
    : serverLoading ? rows : serverQueried ? serverRows : rows;
  const visibleTotal = scope === "approvals" ? approvalTotal : serverTotal;
  const visibleLoading = scope === "approvals" ? approvalLoading : serverLoading;
  const serverMetadata = getPageMetadata(page, ORDER_PAGE_SIZE, visibleTotal);
  const serverRange = getPageRange(serverMetadata);
  const selectedPedido =
    selectedPedidoId === null
      ? null
      : selectedDetail?.pedido || data.pedidos.find(pedido => pedido.id === selectedPedidoId) || null;
  const selectedItems = selectedPedido
    ? selectedDetail?.itens || data.itensPedidos.filter(item => item.pedido_id === selectedPedido.id)
    : [];
  const selectedState = selectedPedido ? pedidoEstado(selectedPedido) : null;
  const selectedReservation = selectedItems.reduce(
    (sum, item) =>
      sum +
      (selectedDetail?.reservas || data.reservas)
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
      (selectedDetail?.consumos || data.consumos)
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
            const delivered = (selectedDetail?.entregas.flatMap(row => row.itens) || data.entregasItens)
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
          const consumed = (selectedDetail?.consumos || data.consumos)
            .filter(consumo => consumo.item_pedido_id === item.id)
            .reduce((sum, consumo) => sum + Number(consumo.quantidade || 0), 0);
          return (
            consumed < Number(item.quantidade_solicitada || 0) &&
            selectedState === "RECEBIDO"
          );
        })
          ? ["Consumo ainda não conciliado"]
          : []),
        ...(((selectedDetail?.ocorrencias || data.ocorrencias).some(
          issue =>
            issue.pedido_id === selectedPedido.id &&
            issue.bloqueante &&
            !issue.resolvida
        )) ? ["Pendência bloqueante em aberto"] : []),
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
                    <strong>{visibleTotal}</strong>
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
                  visibleRows.reduce(
                    (sum, pedido) => sum + Number(pedido.valor_total || 0),
                    0
                  )
                )}
              </strong>
              <small>resultado paginado server-side</small>
            </div>
            <div>
              <span>Riscos ou atrasos</span>
              <strong>
                {
                  visibleRows.filter(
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
                  {selectedDetailLoading && <small>Consultando reservas, entregas, consumos e ocorrências…</small>}
                  {selectedDetailError && <small role="alert">{selectedDetailError}</small>}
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
                    Nenhum risco detectado nos dados consultados. A RPC ainda revalidará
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
            aria-label="Filtrar pedidos por fornecedor"
          >
            <option value="TODOS">Todos os fornecedores</option>
            {supplierFilter==="SEM_CORRESPONDENCIA"&&<option value="SEM_CORRESPONDENCIA">Selecione o fornecedor informado</option>}
            {data.fornecedores.map(supplier => (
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
          <label className="proc-check-filter">
            <input
              type="checkbox"
              checked={showBalanceInsufficientOnly}
              onChange={event => setShowBalanceInsufficientOnly(event.target.checked)}
            />{" "}
            Somente saldo insuficiente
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
        {supplierFilter==="SEM_CORRESPONDENCIA"&&<p role="status">Não foi possível identificar um único fornecedor para “{initialSupplier}”. Selecione o fornecedor na lista de filtros.</p>}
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
          const approvalActions = (pedido as ApprovalQueueRow).approval_actions ?? [];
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
                      onClick={() => onStartJourney?.("ajustar_itens", { pedidoId: pedido.id })}
                      disabled={busy || !onStartJourney}
                    >
                      <PackageCheck size={14} /> Ajustar itens
                    </button>
                    <button
                      className="proc-button proc-button--small"
                      onClick={() => onStartJourney?.("enviar_pedido", { pedidoId: pedido.id })}
                      disabled={busy || !onStartJourney}
                    >
                      <Check size={14} /> Enviar
                    </button>
                  </>
                )}
                {state === "DEVOLVIDO" && (
                  <button
                    className="proc-button proc-button--small proc-button--success"
                    onClick={() => onStartJourney?.("responder_devolucao", { pedidoId: pedido.id })}
                    disabled={busy || !onStartJourney}
                  >
                    <Undo2 size={14} /> Responder devolução
                  </button>
                )}
                {scope === "approvals" && ["ENVIADO_PARA_ANALISE", "EM_ANALISE"].includes(state) && (
                  <>
                    {approvalActions.includes("aprovar") && (
                      <button
                        className="proc-button proc-button--small proc-button--success"
                        onClick={() => onStartJourney?.("aprovacao", { pedidoId: pedido.id })}
                        disabled={busy || !onStartJourney}
                      >
                        <CheckCircle2 size={14} /> Aprovar
                      </button>
                    )}
                    {approvalActions.includes("devolver") && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={() => onStartJourney?.("aprovacao", { pedidoId: pedido.id })}
                        disabled={busy || !onStartJourney}
                      >
                        <Undo2 size={14} /> Devolver
                      </button>
                    )}
                    {approvalActions.includes("rejeitar") && (
                      <button
                        className="proc-button proc-button--small proc-button--danger"
                        onClick={() => onStartJourney?.("aprovacao", { pedidoId: pedido.id })}
                        disabled={busy || !onStartJourney}
                      >
                        <XCircle size={14} /> Reprovar
                      </button>
                    )}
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
                    {onOpenReceipts && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={onOpenReceipts}
                        disabled={busy}
                      >
                        <Truck size={14} /> Acompanhar recebimento
                      </button>
                    )}
                    {["PARCIALMENTE_RECEBIDO", "RECEBIDO"].includes(state) && (
                      <button
                        className="proc-button proc-button--small proc-button--success"
                        onClick={() => onStartJourney?.("consumo", { pedidoId: pedido.id })}
                        disabled={busy}
                      >
                        <CheckCircle2 size={14} /> Conciliar consumo
                      </button>
                    )}
                    {state === "APROVADO" && (
                      <button
                        className="proc-button proc-button--small"
                        onClick={() => onStartJourney?.("estorno", { pedidoId: pedido.id })}
                        disabled={busy}
                      >
                        <Undo2 size={14} /> Solicitar estorno
                      </button>
                    )}
                    {state === "RECEBIDO" && (
                      <button
                        className="proc-button proc-button--small"
onClick={() => onStartJourney?.("encerramento", { pedidoId: pedido.id })}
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
                      onClick={() => onStartJourney?.("estorno", { pedidoId: pedido.id })}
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
onClick={() => onStartJourney?.("cancelamento", { pedidoId: pedido.id })}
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
            {approvalQueueError && scope === "approvals" ? (
              <>
                <AlertTriangle size={22} />
                <span role="alert">{approvalQueueError}</span>
              </>
            ) : (
              <>
                <PackageCheck size={22} />
                {visibleLoading ? "Consultando pedidos no servidor…" : "Nenhum pedido corresponde aos filtros."}
              </>
            )}
          </div>
        )}
      </div>
      <div className="proc-pagination" aria-label="Paginação dos pedidos">
        <span>{serverRange.start}–{serverRange.end} de {serverMetadata.total} pedidos</span>
        <button type="button" className="proc-button proc-button--small" aria-label="Página anterior" disabled={!serverMetadata.hasPrevious || visibleLoading} onClick={() => setPage(value => Math.max(1, value - 1))}>Anterior</button>
        <span>Página {serverMetadata.page} de {serverMetadata.pageCount}</span>
        <button type="button" className="proc-button proc-button--small" aria-label="Próxima página" disabled={!serverMetadata.hasNext || visibleLoading} onClick={() => setPage(value => value + 1)}>Próxima</button>
      </div>
    </div>
  );
}
