import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, History, Search, ShieldCheck } from "lucide-react";
import { formatDate, formatNumber, type AtasWorkspaceData, type Pedido } from "@/lib/atas";
import { orderLabel } from "@/lib/procurementJourney";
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

function supplierName(data: AtasWorkspaceData, pedido: Pedido) {
  const supplierId = pedido.fornecedor_id ?? data.atas.find(ata => ata.id === pedido.ata_id)?.fornecedor_id;
  return data.fornecedores.find(supplier => supplier.id === supplierId)?.razao_social ?? "Fornecedor não informado";
}

function itemName(data: AtasWorkspaceData, itemPedidoId: number) {
  const item = data.itensPedidos.find(row => row.id === itemPedidoId);
  const ataItem = item ? data.itens.find(row => row.id === item.item_ata_id) : null;
  return ataItem ? `${ataItem.item_numero} · ${ataItem.descricao}` : `Item #${itemPedidoId}`;
}

export function ReceivingBackofficePage({ screen, data, rows, initialFilter = "TODOS", onStartReceipt, onResolveOccurrence }: Props) {
  const content = titles[screen];
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReceivingQueueFilter>(initialFilter);
  const [period, setPeriod] = useState<"TODOS" | "30" | "90">("TODOS");
  const [resolving, setResolving] = useState<number | null>(null);
  const [resolution, setResolution] = useState<Record<number, string>>({});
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
  const cutoff = period === "TODOS" ? null : Date.now() - Number(period) * 86400000;
  const inPeriod = (value: string | null | undefined) => !cutoff || (value ? new Date(value).getTime() >= cutoff : false);
  const filteredRows = rows.filter(row => matches(row.pedido) && matchesReceivingQueueFilter(row, filter));
  const filteredHistory = history.filter(row => row.pedido && matches(row.pedido) && inPeriod(row.delivery.data_entrega));
  const filteredOccurrences = data.ocorrencias.filter(occurrence => !occurrence.resolvida && data.pedidos.some(pedido => pedido.id === occurrence.pedido_id && matches(pedido)));
  const Icon = screen === "pendencias" ? AlertTriangle : screen === "historico" ? History : screen === "consultas" ? Search : ClipboardList;

  const resolve = async (occurrenceId: number) => {
    const text = resolution[occurrenceId]?.trim();
    if (!text) return;
    setResolving(occurrenceId);
    try {
      await onResolveOccurrence(occurrenceId, text);
      setResolution(current => ({ ...current, [occurrenceId]: "" }));
    } finally {
      setResolving(null);
    }
  };

  return <div className="receiving-backoffice-page">
    <div className="proc-page-heading"><div><span className="section-kicker">{content.kicker}</span><h1>{content.title}</h1><p>{content.description}</p></div></div>
    {screen === "consultas" && <ReceivingOrderLookup data={data} onStartReceipt={onStartReceipt} />}
    {screen !== "consultas" && <div className="receiving-backoffice-filters" role="search"><label><Search size={15} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar pedido, fornecedor ou local" aria-label="Buscar pedido, fornecedor ou local" /></label><select value={filter} onChange={event => setFilter(event.target.value as ReceivingQueueFilter)} aria-label="Filtrar retaguarda"><option value="TODOS">Todos</option><option value="PARCIAL">Recebimentos parciais</option><option value="ATRASO">Atrasos</option><option value="DIVERGENCIA">Divergências</option></select><select value={period} onChange={event => setPeriod(event.target.value as typeof period)} aria-label="Filtrar período"><option value="TODOS">Qualquer período</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select></div>}
    <section className="receiving-backoffice-panel" aria-label={content.title}>
      <header><div><Icon size={18} /><strong>{screen === "historico" ? `${filteredHistory.length} item(ns) recebido(s)` : `${filteredRows.length} item(ns) na fila`}</strong></div></header>
      {screen === "historico" ? <>{filteredHistory.length ? <div className="receiving-history-table">{filteredHistory.map(({ delivery, item, pedido }) => <article key={item.id}><div><strong>{pedido ? orderLabel(pedido) : "Pedido"}</strong><span>{pedido ? `${supplierName(data, pedido)} · ${pedido.local_entrega || "local não informado"}` : ""}</span><small>{itemName(data, item.item_pedido_id)} · conferido em {formatDate(delivery.data_entrega)}</small></div><div className="receiving-history-values"><span>Físico: <strong>{formatNumber(item.quantidade_fisica ?? item.quantidade)}</strong></span><span>Equivalente: <strong>{formatNumber(item.quantidade_equivalente ?? item.quantidade)}</strong></span><span>{item.divergencia_composicao ? `Composição ${item.divergencia_composicao.toLowerCase()}` : delivery.tipo}</span></div><small>{item.observacao || delivery.observacao || "Sem observação"}</small></article>)}</div> : <Empty text="Nenhum recebimento encontrado para os filtros atuais." />}</> : filteredRows.length ? <div className="receiving-backoffice-rows">{filteredRows.map(item => <article key={item.pedido.id}><div><strong>{orderLabel(item.pedido)}</strong><span>{supplierName(data, item.pedido)} · {item.pedido.local_entrega || "local não informado"}</span><small>{item.pendingUnits} unidade(s) pendente(s) · {item.late ? "atrasado" : item.partial ? "parcial" : "aguardando"}</small></div><button type="button" className="proc-primary" onClick={() => onStartReceipt(item.pedido.id)}>Abrir conferência</button></article>)}</div> : <Empty text="Nenhum registro para exibir com os filtros atuais." />}
    </section>
    {screen === "pendencias" && <>
      <section className="receiving-backoffice-panel receiving-composition-panel"><header><div><AlertTriangle size={18} /><strong>Pendências abertas e divergências</strong></div><span>{filteredOccurrences.length} ocorrência(s)</span></header>{filteredOccurrences.length ? filteredOccurrences.map(occurrence => <article className="receiving-backoffice-detail" key={occurrence.id}><strong>{occurrence.tipo} · {data.pedidos.find(pedido => pedido.id === occurrence.pedido_id)?.numero_pedido || `Pedido #${occurrence.pedido_id}`}</strong><span>{occurrence.descricao} · severidade {occurrence.severidade}{occurrence.bloqueante ? " · bloqueante" : " · não bloqueante"}</span><div className="receiving-resolution"><textarea value={resolution[occurrence.id] || ""} onChange={event => setResolution(current => ({ ...current, [occurrence.id]: event.target.value }))} placeholder="Justificativa da resolução" aria-label={`Justificativa da resolução da ocorrência ${occurrence.id}`} /><button type="button" className="proc-primary" disabled={resolving === occurrence.id || !resolution[occurrence.id]?.trim()} onClick={() => void resolve(occurrence.id)}><ShieldCheck size={14} /> {resolving === occurrence.id ? "Resolvendo..." : "Resolver pela RPC"}</button></div></article>) : <Empty text="Nenhuma pendência aberta para os filtros atuais." />}</section>
      <section className="receiving-backoffice-panel receiving-composition-panel"><header><div><AlertTriangle size={18} /><strong>Divergências de composição registradas</strong></div></header>{data.entregasItens.filter(item => item.divergencia_composicao && data.pedidos.some(pedido => pedido.id === item.pedido_id && matches(pedido))).map(item => <article className="receiving-backoffice-detail" key={item.id}><strong>{itemName(data, item.item_pedido_id)}</strong><span>{item.divergencia_composicao} · físico {formatNumber(item.quantidade_fisica)} · equivalente {formatNumber(item.quantidade_equivalente)} · diferença {formatNumber(item.diferenca_equivalencia)}</span><small>{item.observacao || "Sem observação"}</small></article>)}</section>
    </>}
  </div>;
}

function Empty({ text }: { text: string }) { return <div className="receiving-backoffice-empty"><CheckCircle2 size={22} /><strong>{text}</strong><span>Atualize a Mesa de Trabalho após uma nova conferência.</span></div>; }
