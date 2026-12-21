import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, History, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { formatDate, formatNumber, type AtasWorkspaceData, type Pedido } from "@/lib/atas";
import { orderLabel } from "@/lib/procurementJourney";
import type { ProcurementService } from "@/lib/procurementService";
import { loadReceivingBackofficePage, type ReceivingHistoryRow, type ReceivingOccurrenceRow } from "@/lib/procurementScale";
import { matchesReceivingQueueFilter, type ReceivingQueueFilter, type ReceivingQueueRow } from "./receivingQueue";
import type { ReceivingScreen } from "./ReceivingSidebar";
import { ReceivingOrderLookup } from "./ReceivingOrderLookup";

const titles: Record<Exclude<ReceivingScreen, "mesa">, { kicker: string; title: string; description: string }> = {
  conferencias: { kicker: "Retaguarda operacional", title: "Conferências e recebimentos", description: "Consulte conferências abertas e retome um recebimento iniciado." },
  pendencias: { kicker: "Retaguarda operacional", title: "Pendências e divergências", description: "Acompanhe atrasos, diferenças de composição e ocorrências que precisam de tratamento." },
  historico: { kicker: "Retaguarda administrativa", title: "Histórico de recebimentos", description: "Consulte o pedido, o local, a conferência física, a equivalência e as observações registradas." },
  consultas: { kicker: "Retaguarda administrativa", title: "Consultar pedidos", description: "Localize pedidos aprovados por número, fornecedor ou local da entrega." },
};

type Props = {
  screen: Exclude<ReceivingScreen, "mesa">;
  data: AtasWorkspaceData;
  rows: ReceivingQueueRow[];
  initialFilter?: ReceivingQueueFilter;
  onStartReceipt: (pedidoId: number) => void;
  onRefresh: () => Promise<void> | void;
  service: ProcurementService;
};

function supplierName(data: AtasWorkspaceData, pedido: Pedido) {
  const supplierId = pedido.fornecedor_id ?? data.atas.find(ata => ata.id === pedido.ata_id)?.fornecedor_id;
  return data.fornecedores.find(supplier => supplier.id === supplierId)?.razao_social ?? "Fornecedor não informado";
}

function itemName(data: AtasWorkspaceData, itemPedidoId: number) {
  const item = data.itensPedidos.find(row => row.id === itemPedidoId);
  const ataItem = item ? data.itens.find(row => row.id === item.item_ata_id) : null;
  return ataItem ? `${ataItem.item_numero} · ${ataItem.descricao}` : `Item #${itemPedidoId}`;
}

export function ReceivingBackofficePage({ screen, data, rows, initialFilter = "TODOS", onStartReceipt, onRefresh, service }: Props) {
  const content = titles[screen];
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReceivingQueueFilter>(initialFilter);
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historySituation, setHistorySituation] = useState<"TODOS" | "DIVERGENCIA" | "COMPOSICAO">("TODOS");
  const [resolution, setResolution] = useState("");
  const [pendingResolutionId, setPendingResolutionId] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [serverPage, setServerPage] = useState(1);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState("");
  const [serverHistory, setServerHistory] = useState<ReceivingHistoryRow[]>([]);
  const [serverOccurrences, setServerOccurrences] = useState<ReceivingOccurrenceRow[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [serverPageCount, setServerPageCount] = useState(1);
  const received = data.pedidos.filter(pedido => ["RECEBIDO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA"].includes(pedido.estado_fluxo || ""));
  const history = data.entregas
    .filter(delivery => received.some(pedido => pedido.id === delivery.pedido_id))
    .flatMap(delivery => data.entregasItens.filter(item => item.entrega_id === delivery.id).map(item => ({ delivery, item, pedido: data.pedidos.find(pedido => pedido.id === delivery.pedido_id) })))
    .filter(row => row.pedido);
  const normalized = search.trim().toLocaleLowerCase("pt-BR");
  const matches = (pedido: Pedido) => {
    if (!normalized) return true;
    return [orderLabel(pedido), pedido.local_entrega, supplierName(data, pedido)].some(value => String(value || "").toLocaleLowerCase("pt-BR").includes(normalized));
  };
  const filteredRows = rows.filter(row => matches(row.pedido) && matchesReceivingQueueFilter(row, filter));
  const filteredHistory = history.filter(row => {
    if (!row.pedido || !matches(row.pedido)) return false;
    if (historyFrom && row.delivery.data_entrega < historyFrom) return false;
    if (historyTo && row.delivery.data_entrega > historyTo) return false;
    if (historySituation === "DIVERGENCIA" && !row.item.divergencia_composicao) return false;
    if (historySituation === "COMPOSICAO" && !row.item.composicao_recebida) return false;
    return true;
  });
  const openOccurrences = data.ocorrencias.filter(occurrence => !occurrence.resolvida && data.pedidos.some(pedido => pedido.id === occurrence.pedido_id && matches(pedido)));
  const selectedOccurrence = serverOccurrences.find(occurrence => occurrence.id === pendingResolutionId) ?? openOccurrences.find(occurrence => occurrence.id === pendingResolutionId) ?? null;
  const visibleServerHistory = serverHistory.filter(row => {
    if (historyFrom && row.entrega.data_entrega < historyFrom) return false;
    if (historyTo && row.entrega.data_entrega > historyTo) return false;
    if (historySituation === "DIVERGENCIA" && !row.divergencia_composicao) return false;
    if (historySituation === "COMPOSICAO" && !row.composicao_recebida) return false;
    return true;
  });
  const Icon = screen === "pendencias" ? AlertTriangle : screen === "historico" ? History : screen === "consultas" ? Search : ClipboardList;

  const loadServerPage = async (page = serverPage) => {
    if (screen !== "historico" && screen !== "pendencias") return;
    setServerLoading(true);
    setServerError("");
    try {
      const result = await loadReceivingBackofficePage({
        page,
        pageSize: 25,
        search,
        historyFrom,
        historyTo,
        historySituation,
        filter,
      });
      const source = screen === "historico" ? result.history : result.occurrences;
      setServerHistory(result.history.rows);
      setServerOccurrences(result.occurrences.rows);
      setServerTotal(source.total);
      setServerPageCount(source.pageCount);
      setServerPage(source.page);
    } catch (reason) {
      setServerError(reason instanceof Error ? reason.message : "Não foi possível consultar a retaguarda no servidor.");
      setServerHistory([]);
      setServerOccurrences([]);
      setServerTotal(0);
    } finally {
      setServerLoading(false);
    }
  };

  useEffect(() => {
    setServerPage(1);
    void loadServerPage(1);
    // A consulta é deliberadamente reexecutada quando os filtros operacionais mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, search, historyFrom, historyTo, historySituation, filter]);

  const requestResolution = (occurrenceId: number) => {
    setFeedback("");
    setResolution("");
    setPendingResolutionId(occurrenceId);
  };

  const confirmResolution = async () => {
    if (!selectedOccurrence || resolution.trim().length < 5) return;
    setResolving(true);
    setFeedback("");
    try {
      await service.resolverOcorrencia(selectedOccurrence.id, resolution.trim());
      setPendingResolutionId(null);
      setResolution("");
      setFeedback(`Pendência #${selectedOccurrence.id} resolvida com auditoria.`);
      await onRefresh();
      await loadServerPage(serverPage);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "A pendência não pôde ser resolvida.");
    } finally {
      setResolving(false);
    }
  };

  return <div className="receiving-backoffice-page">
    <div className="proc-page-heading"><div><span className="section-kicker">{content.kicker}</span><h1>{content.title}</h1><p>{content.description}</p></div></div>
    {feedback && <p className="journey-access-note receiving-notice" role="status">{feedback}</p>}
    {screen === "consultas" && <ReceivingOrderLookup data={data} onStartReceipt={onStartReceipt} />}
    {screen !== "consultas" && <div className="receiving-backoffice-filters" role="search">
      <label><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar pedido, fornecedor ou local" aria-label="Buscar pedido, fornecedor ou local" /></label>
      {screen !== "historico" && <select value={filter} onChange={event => setFilter(event.target.value as ReceivingQueueFilter)} aria-label="Filtrar retaguarda"><option value="TODOS">Todos</option><option value="PARCIAL">Recebimentos parciais</option><option value="ATRASO">Atrasos</option><option value="DIVERGENCIA">Divergências</option></select>}
      {screen === "historico" && <><label>De <input type="date" value={historyFrom} onChange={event => setHistoryFrom(event.target.value)} aria-label="Histórico a partir de" /></label><label>Até <input type="date" value={historyTo} onChange={event => setHistoryTo(event.target.value)} aria-label="Histórico até" /></label><select value={historySituation} onChange={event => setHistorySituation(event.target.value as typeof historySituation)} aria-label="Situação do histórico"><option value="TODOS">Todas as situações</option><option value="DIVERGENCIA">Com divergência</option><option value="COMPOSICAO">Com composição</option></select></>}
    </div>}
    <section className="receiving-backoffice-panel" aria-label={content.title}>
      <header><div><Icon size={18} /><strong>{screen === "historico" ? `${filteredHistory.length} item(ns) recebido(s)` : `${filteredRows.length} item(ns) na fila`}</strong></div></header>
      {serverError && <p className="journey-access-note receiving-error" role="alert">{serverError}</p>}
      {screen === "historico" ? <>{serverLoading ? <Loading /> : visibleServerHistory.length ? <div className="receiving-history-table">{visibleServerHistory.map(row => <article key={row.id}><div><strong>{orderLabel(row.pedido)}</strong><span>{row.fornecedor_nome || "Fornecedor não informado"} · {row.pedido.local_entrega || row.unidade_nome || "local não informado"}</span><small>{row.item_descricao || `Item #${row.item_pedido_id}`} · conferido em {formatDate(row.entrega.data_entrega)}</small></div><div className="receiving-history-values"><span>Físico: <strong>{formatNumber(row.quantidade_fisica ?? row.quantidade)}{row.unidade_fisica ? ` ${row.unidade_fisica}` : ""}</strong></span><span>Equivalente: <strong>{formatNumber(row.quantidade_equivalente ?? row.quantidade)}</strong></span><span>{row.divergencia_composicao ? `Composição ${row.divergencia_composicao.toLowerCase()}` : row.entrega.tipo}</span></div><small>{row.observacao || row.entrega.observacao || "Sem observação"}</small></article>)}</div> : <Empty text="Nenhum recebimento encontrado para os filtros atuais." />}</> : filteredRows.length ? <div className="receiving-backoffice-rows">{filteredRows.map(item => <article key={item.pedido.id}><div><strong>{orderLabel(item.pedido)}</strong><span>{supplierName(data, item.pedido)} · {item.pedido.local_entrega || "local não informado"}</span><small>{item.pendingUnits} unidade(s) pendente(s) · {item.late ? "atrasado" : item.partial ? "parcial" : "aguardando"}</small>{item.pendingItems.map(pending => <small key={pending.itemPedidoId}>{itemName(data, pending.itemPedidoId)}: solicitado {formatNumber(pending.requested)} · físico recebido {formatNumber(pending.physicalDelivered)} · equivalente recebido {formatNumber(pending.equivalentDelivered)} · saldo {formatNumber(pending.remaining)}{pending.lastObservation ? ` · última observação: ${pending.lastObservation}` : ""}</small>)}</div><button type="button" className="proc-primary" onClick={() => onStartReceipt(item.pedido.id)}>Abrir conferência</button></article>)}</div> : <Empty text="Nenhum registro para exibir com os filtros atuais." />}
      {screen === "historico" && <Pagination page={serverPage} pageCount={serverPageCount} total={serverTotal} busy={serverLoading} onChange={page => void loadServerPage(page)} />}
    </section>
    {screen === "pendencias" && <>
      <section className="receiving-backoffice-panel receiving-composition-panel"><header><div><AlertTriangle size={18} /><strong>Divergências de composição registradas</strong></div></header>{data.entregasItens.filter(item => item.divergencia_composicao && data.pedidos.some(pedido => pedido.id === item.pedido_id && matches(pedido))).map(item => <article className="receiving-backoffice-detail" key={item.id}><strong>{itemName(data, item.item_pedido_id)}</strong><span>{item.divergencia_composicao} · físico {formatNumber(item.quantidade_fisica)} · equivalente {formatNumber(item.quantidade_equivalente)} · diferença {formatNumber(item.diferenca_equivalencia)}</span><small>{item.observacao || "Sem observação"}</small></article>)}</section>
      <section className="receiving-backoffice-panel" aria-label="Ocorrências pendentes"><header><div><ShieldCheck size={18} /><strong>{serverTotal} pendência(s) aguardando tratamento</strong></div></header>{serverLoading ? <Loading /> : serverOccurrences.length ? <div className="receiving-backoffice-rows">{serverOccurrences.map(occurrence => <article key={occurrence.id}><div><strong>#{occurrence.id} · {occurrence.tipo}</strong><span>{orderLabel(occurrence.pedido)} · {occurrence.fornecedor_nome || "Fornecedor não informado"}</span><small>{occurrence.descricao} · {occurrence.bloqueante ? "bloqueante" : "não bloqueante"}</small></div><button type="button" className="proc-primary" onClick={() => requestResolution(occurrence.id)}>Tratar pendência</button></article>)}</div> : <Empty text="Nenhuma pendência aberta para os filtros atuais." />}<Pagination page={serverPage} pageCount={serverPageCount} total={serverTotal} busy={serverLoading} onChange={page => void loadServerPage(page)} /></section>
      {selectedOccurrence && <section className="receiving-backoffice-panel" aria-label="Confirmar resolução de pendência"><header><div><ShieldCheck size={18} /><strong>Confirmar resolução da pendência #{selectedOccurrence.id}</strong></div></header><p className="journey-summary-note">A resolução será gravada pela RPC autorizada e ficará na auditoria da ocorrência. Revise antes de confirmar.</p><textarea rows={3} value={resolution} onChange={event => setResolution(event.target.value)} placeholder="Descreva como a pendência foi resolvida (mínimo de 5 caracteres)." aria-label="Justificativa da resolução" /><div className="journey-actions"><button type="button" className="journey-secondary" onClick={() => setPendingResolutionId(null)} disabled={resolving}>Cancelar</button><button type="button" className="journey-primary" onClick={() => void confirmResolution()} disabled={resolving || resolution.trim().length < 5}>{resolving ? "Gravando..." : "Confirmar resolução"}</button></div></section>}
    </>}
    {screen === "pendencias" && <p className="journey-summary-note">Atrasos sem contato confiável cadastrado são apresentados para cobrança externa; o sistema não simula envio de mensagem nem registra contato sem RPC autorizada.</p>}
  </div>;
}

function Empty({ text }: { text: string }) { return <div className="receiving-backoffice-empty"><CheckCircle2 size={22} /><strong>{text}</strong><span>Atualize a Mesa de Trabalho após uma nova conferência.</span></div>; }

function Loading() { return <div className="receiving-backoffice-empty"><RefreshCw className="proc-spin" size={22} /><strong>Consultando a retaguarda autorizada...</strong></div>; }

function Pagination({ page, pageCount, total, busy, onChange }: { page: number; pageCount: number; total: number; busy: boolean; onChange: (page: number) => void }) {
  if (pageCount <= 1 && total === 0) return null;
  return <div className="journey-actions" aria-label="Paginação da retaguarda"><button type="button" className="journey-secondary" disabled={busy || page <= 1} onClick={() => onChange(page - 1)}>Anterior</button><span>Página {page} de {pageCount} · {total} registro(s)</span><button type="button" className="journey-secondary" disabled={busy || page >= pageCount} onClick={() => onChange(page + 1)}>Próxima</button></div>;
}
