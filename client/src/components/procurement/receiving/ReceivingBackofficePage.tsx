import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, History, Search, ShieldCheck } from "lucide-react";
import { formatDate, formatNumber, type AtasWorkspaceData } from "@/lib/atas";
import { orderLabel } from "@/lib/procurementJourney";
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

type Props = { screen: Exclude<ReceivingScreen, "mesa">; data: AtasWorkspaceData; rows: ReceivingQueueRow[]; initialFilter?: ReceivingQueueFilter; onStartReceipt: (pedidoId: number) => void; onResolveOccurrence: (occurrenceId: number, resolution: string) => Promise<void> };

export function ReceivingBackofficePage({ screen, data, rows, initialFilter = "TODOS", onStartReceipt, onResolveOccurrence }: Props) {
  const content = titles[screen];
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReceivingQueueFilter>(initialFilter);
  const [period, setPeriod] = useState<"TODOS" | "30" | "90">("TODOS");
  const [page, setPage] = useState(1);
  const [serverPage, setServerPage] = useState<{ rows: Array<ReceivingHistoryRow | ReceivingOccurrenceRow>; page: number; pageCount: number; total: number; hasPrevious: boolean; hasNext: boolean }>({ rows: [], page: 1, pageCount: 1, total: 0, hasPrevious: false, hasNext: false });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resolving, setResolving] = useState<number | null>(null);
  const [resolution, setResolution] = useState<Record<number, string>>({});

  useEffect(() => {
    if (screen !== "historico" && screen !== "pendencias") return;
    let active = true;
    setLoading(true); setLoadError(null);
    void loadReceivingBackofficePage({ resource: screen === "historico" ? "HISTORICO" : "OCORRENCIAS", page, pageSize: 25, search, periodDays: period === "TODOS" ? null : Number(period), filter })
      .then(result => { if (active) setServerPage({ rows: result.rows, page: result.page, pageCount: result.pageCount, total: result.total, hasPrevious: result.hasPrevious, hasNext: result.hasNext }); })
      .catch(error => { if (active) setLoadError(error instanceof Error ? error.message : "Não foi possível consultar a retaguarda."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [screen, page, search, period, filter]);

  const filteredRows = rows.filter(row => matchesReceivingQueueFilter(row, filter));
  const Icon = screen === "pendencias" ? AlertTriangle : screen === "historico" ? History : screen === "consultas" ? Search : ClipboardList;
  const serverRows = serverPage.rows;

  const resolve = async (occurrenceId: number) => {
    const text = resolution[occurrenceId]?.trim(); if (!text) return;
    setResolving(occurrenceId);
    try { await onResolveOccurrence(occurrenceId, text); setResolution(current => ({ ...current, [occurrenceId]: "" })); setPage(current => Math.min(current, serverPage.pageCount)); }
    finally { setResolving(null); }
  };

  return <div className="receiving-backoffice-page">
    <div className="proc-page-heading"><div><span className="section-kicker">{content.kicker}</span><h1>{content.title}</h1><p>{content.description}</p></div></div>
    {screen === "consultas" && <ReceivingOrderLookup data={data} onStartReceipt={onStartReceipt} />}
    {screen !== "consultas" && <div className="receiving-backoffice-filters" role="search"><label><Search size={15} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Buscar pedido, fornecedor ou local" aria-label="Buscar pedido, fornecedor ou local" /></label><select value={filter} onChange={event => { setFilter(event.target.value as ReceivingQueueFilter); setPage(1); }} aria-label="Filtrar retaguarda"><option value="TODOS">Todos</option><option value="PARCIAL">Recebimentos parciais</option><option value="ATRASO">Atrasos</option><option value="DIVERGENCIA">Divergências</option></select><select value={period} onChange={event => { setPeriod(event.target.value as typeof period); setPage(1); }} aria-label="Filtrar período"><option value="TODOS">Qualquer período</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select></div>}
    <section className="receiving-backoffice-panel" aria-label={content.title}>
      <header><div><Icon size={18} /><strong>{screen === "historico" ? `${serverPage.total} item(ns) recebido(s)` : screen === "pendencias" ? `${serverPage.total} ocorrência(s) aberta(s)` : `${filteredRows.length} item(ns) na fila`}</strong></div></header>
      {screen === "historico" ? <ServerState loading={loading} error={loadError} empty={!serverRows.length} emptyText="Nenhum recebimento encontrado para os filtros atuais."><div className="receiving-history-table">{serverRows.map(row => { const item = row as ReceivingHistoryRow; return <article key={item.item_id}><div><strong>{item.numero_pedido || `Pedido #${item.pedido_id}`}</strong><span>{item.fornecedor || "Fornecedor não informado"} · {item.local_entrega || "local não informado"}</span><small>{[item.item_numero, item.item_descricao].filter(Boolean).join(" · ") || `Item #${item.item_pedido_id}`} · conferido em {formatDate(item.data_entrega)}</small></div><div className="receiving-history-values"><span>Físico: <strong>{formatNumber(item.quantidade_fisica ?? item.quantidade)}</strong></span><span>Equivalente: <strong>{formatNumber(item.quantidade_equivalente ?? item.quantidade)}</strong></span><span>{item.divergencia_composicao ? `Composição ${item.divergencia_composicao.toLowerCase()}` : item.tipo}</span></div><small>{item.observacao || item.observacao_entrega || "Sem observação"}</small></article>; })}</div></ServerState> : screen === "pendencias" ? <ServerState loading={loading} error={loadError} empty={!serverRows.length} emptyText="Nenhuma pendência aberta para os filtros atuais."><div className="receiving-backoffice-rows">{serverRows.map(row => { const occurrence = row as ReceivingOccurrenceRow; return <article className="receiving-backoffice-detail" key={occurrence.id}><strong>{occurrence.tipo} · {occurrence.numero_pedido || `Pedido #${occurrence.pedido_id}`}</strong><span>{occurrence.fornecedor || "Fornecedor não informado"} · {occurrence.local_entrega || "local não informado"}</span><span>{occurrence.descricao} · severidade {occurrence.severidade}{occurrence.bloqueante ? " · bloqueante" : " · não bloqueante"}</span><div className="receiving-resolution"><textarea value={resolution[occurrence.id] || ""} onChange={event => setResolution(current => ({ ...current, [occurrence.id]: event.target.value }))} placeholder="Justificativa da resolução" aria-label={`Justificativa da resolução da ocorrência ${occurrence.id}`} /><button type="button" className="proc-primary" disabled={resolving === occurrence.id || !resolution[occurrence.id]?.trim()} onClick={() => void resolve(occurrence.id)}><ShieldCheck size={14} /> {resolving === occurrence.id ? "Resolvendo..." : "Resolver pela RPC"}</button></div></article>; })}</div></ServerState> : filteredRows.length ? <div className="receiving-backoffice-rows">{filteredRows.map(item => <article key={item.pedido.id}><div><strong>{orderLabel(item.pedido)}</strong><span>{item.pedido.local_entrega || "local não informado"}</span><small>{item.pendingUnits} unidade(s) pendente(s) · {item.late ? "atrasado" : item.partial ? "parcial" : "aguardando"}</small></div><button type="button" className="proc-primary" onClick={() => onStartReceipt(item.pedido.id)}>Abrir conferência</button></article>)}</div> : <Empty text="Nenhum registro para exibir com os filtros atuais." />}
      {((screen === "historico" || screen === "pendencias") && !loadError) && <nav className="receiving-backoffice-pagination" aria-label="Paginação"><button type="button" disabled={!serverPage.hasPrevious || loading} onClick={() => setPage(current => current - 1)}>Anterior</button><span>Página {serverPage.page} de {serverPage.pageCount}</span><button type="button" disabled={!serverPage.hasNext || loading} onClick={() => setPage(current => current + 1)}>Próxima</button></nav>}
    </section>
    {screen === "pendencias" && <section className="receiving-backoffice-panel receiving-composition-panel"><header><div><AlertTriangle size={18} /><strong>Divergências de composição registradas</strong></div></header><div className="receiving-backoffice-detail"><span>As ocorrências abertas são consultadas acima diretamente no servidor. Esta seção permanece como apoio da fila atual de conferências.</span></div></section>}
  </div>;
}

function ServerState({ loading, error, empty, emptyText, children }: { loading: boolean; error: string | null; empty: boolean; emptyText: string; children: ReactNode }) {
  if (loading) return <div className="receiving-backoffice-empty"><strong>Consultando no servidor...</strong></div>;
  if (error) return <div className="receiving-backoffice-empty"><strong>Não foi possível carregar a consulta.</strong><span>{error}</span></div>;
  if (empty) return <Empty text={emptyText} />;
  return children;
}
function Empty({ text }: { text: string }) { return <div className="receiving-backoffice-empty"><CheckCircle2 size={22} /><strong>{text}</strong><span>Atualize a Mesa de Trabalho após uma nova conferência.</span></div>; }
