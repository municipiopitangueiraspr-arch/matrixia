import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, PackageCheck, PhoneCall, RefreshCw, Truck } from "lucide-react";
import { formatDate, formatNumber } from "@/lib/atas";
import { orderLabel } from "@/lib/procurementJourney";
import type { ReceivingQueueFilter, ReceivingQueueRow } from "./receivingQueue";
import { ReceivingOrderLookup } from "./ReceivingOrderLookup";
import type { ReceivingOperationalCenter } from "./receivingOperationalCenter";

type Props = {
  initialSearch?: string;
  center: ReceivingOperationalCenter;
  busy: boolean;
  page: number;
  pageCount: number;
  total: number;
  onPageChange: (page: number) => void;
  notice: string;
  error: string;
  onRefresh: () => void;
  onStartReceipt: (pedidoId: number) => void;
  onNavigate: (screen: "conferencias" | "pendencias" | "historico", filter?: ReceivingQueueFilter) => void;
};

function statusLabel(row: ReceivingQueueRow) {
  if (row.divergence) return "Com divergência";
  if (row.late) return "Atrasado";
  if (row.partial) return "Recebimento parcial";
  return "Aguardando recebimento";
}

function Metric({ label, value, detail, tone, onClick }: { label: string; value: number; detail: string; tone: string; onClick?: () => void }) {
  const content = <><span>{label}</span><strong>{value}</strong><small>{detail}</small></>;
  return onClick ? <button type="button" className={`receiving-metric receiving-metric--${tone}`} onClick={onClick}>{content}</button> : <article className={`receiving-metric receiving-metric--${tone}`}>{content}</article>;
}

export function ReceivingDeskPage({ initialSearch, center, busy, page, pageCount, total, onPageChange, notice, error, onRefresh, onStartReceipt, onNavigate }: Props) {
  const { rows, summary, metrics, priorities } = center;
  const updatedAt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(center.lastUpdatedAt));

  return <div className="receiving-desk-page">
    <div className="proc-page-heading receiving-heading receiving-command-heading">
      <div><span className="section-kicker">Central operacional</span><h1>O que precisa de atenção hoje?</h1><p>Acompanhe a fila de entregas, priorize ocorrências e inicie uma conferência sem perder o contexto do pedido.</p></div>
      <div className="receiving-command-actions"><small className="receiving-last-updated">Atualizado às {updatedAt}</small><button className="proc-button" type="button" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Atualizar fila</button></div>
    </div>
    {notice && <p className="journey-access-note receiving-notice" role="status">{notice}</p>}
    {error && <p className="journey-access-note receiving-error" role="alert"><AlertTriangle size={15} /> {error}</p>}
    <section className="receiving-metrics" aria-label="Resumo da fila de recebimentos">
      {metrics.map((metric) => <Metric key={metric.key} label={metric.label} value={metric.value} detail={metric.detail} tone={metric.tone} onClick={metric.key === "partial" ? () => onNavigate("conferencias", "PARCIAL") : metric.key === "late" ? () => onNavigate("pendencias", "ATRASO") : metric.key === "divergences" ? () => onNavigate("pendencias", "DIVERGENCIA") : undefined} />)}
    </section>
    <section className="receiving-priority-panel" aria-labelledby="receiving-priority-title">
      <header className="receiving-panel-header">
        <div><span className="section-kicker">Próximas ações</span><h2 id="receiving-priority-title">Prioridades da fila</h2></div>
        <span>{priorities.length ? `${priorities.length} item(ns) em destaque` : "Fila em dia"}</span>
      </header>
      {priorities.length ? <div className="receiving-priority-list">{priorities.map((priority) => <button type="button" className={`receiving-priority-row ${priority.tone === "divergence" ? "is-divergence" : priority.tone === "late" ? "is-late" : ""}`} key={priority.row.pedido.id} onClick={() => priority.tone === "divergence" ? onNavigate("pendencias", "DIVERGENCIA") : priority.tone === "late" ? onNavigate("pendencias", "ATRASO") : priority.row.partial ? onNavigate("conferencias", "PARCIAL") : onStartReceipt(priority.row.pedido.id)}>
        <span className="receiving-priority-icon">{priority.tone === "divergence" ? <AlertTriangle size={17} /> : priority.tone === "late" ? <Clock3 size={17} /> : <PackageCheck size={17} />}</span>
        <span className="receiving-priority-main"><strong>{priority.title}</strong><small>{priority.description} · {formatNumber(priority.row.pendingUnits)} unidade(s) pendente(s)</small></span>
        <ArrowRight size={16} aria-hidden="true" />
      </button>)}</div> : <div className="receiving-priority-empty"><CheckCircle2 size={19} /><span>Nenhuma entrega pendente exige ação imediata.</span><button type="button" onClick={() => onNavigate("historico")}>Consultar histórico <ArrowRight size={14} /></button></div>}
    </section>
    <ReceivingOrderLookup initialSearch={initialSearch} onStartReceipt={onStartReceipt} />
    <section className="receiving-action-grid" aria-label="Jornadas do almoxarifado">
      <button type="button" className="receiving-action-card receiving-action-card--primary" onClick={() => rows[0] && onStartReceipt(rows[0].pedido.id)} disabled={!rows.length}><PackageCheck size={20} /><span><strong>Registrar recebimento</strong><small>Conferir quantidades, documento e divergência antes de gravar.</small></span><b>{rows.length ? "Iniciar" : "Fila vazia"}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("conferencias", "PARCIAL")}><PackageCheck size={20} /><span><strong>Acompanhar parciais</strong><small>Retomar pedidos com saldo pendente após uma entrega parcial.</small></span><b>{summary.partial}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("pendencias", "DIVERGENCIA")}><AlertTriangle size={20} /><span><strong>Pendências e divergências</strong><small>Priorizar atrasos e diferenças que precisam de tratamento.</small></span><b>{summary.divergences + summary.late}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("historico")}><PhoneCall size={20} /><span><strong>Histórico e cobrança</strong><small>Consultar entradas realizadas e pedidos que exigem contato.</small></span><b>{summary.received}</b></button>
    </section>
    <section className="receiving-panel" aria-labelledby="receiving-queue-title">
      <header className="receiving-panel-header"><div><span className="section-kicker">Fila operacional</span><h2 id="receiving-queue-title">Entregas aguardando conferência</h2></div><span>{rows.length} pendência(s)</span></header>
      {rows.length ? <div className="receiving-list">{rows.map((row) => <article className={`receiving-row ${row.divergence ? "is-divergence" : ""}`} key={row.pedido.id}>
        <div className="receiving-row-icon">{row.divergence ? <AlertTriangle size={18} /> : row.late ? <Clock3 size={18} /> : <Truck size={18} />}</div>
        <div className="receiving-row-main"><strong>{orderLabel(row.pedido)}</strong><span>{row.fornecedorNome || "Fornecedor não informado"} · local: {row.pedido.local_entrega || "não informado"}</span><small>{formatNumber(row.deliveredUnits)} de {formatNumber(row.requestedUnits)} unidade(s) recebida(s) · {row.deliveryCount} entrada(s) · {row.pedido.data_prevista_entrega ? `previsão ${formatDate(row.pedido.data_prevista_entrega)}` : "sem previsão"}</small></div>
        <div className="receiving-row-status"><span>{statusLabel(row)}</span><button type="button" className="proc-primary" onClick={() => onStartReceipt(row.pedido.id)}><PackageCheck size={14} /> Conferir</button></div>
      </article>)}</div> : <div className="receiving-empty"><CheckCircle2 size={22} /><strong>Nenhum pedido aguardando recebimento</strong><span>Quando uma aprovação for concluída, o pedido aparecerá automaticamente nesta fila derivada.</span></div>}
      {pageCount > 1 && <nav className="receiving-pagination" aria-label="Paginação da fila de recebimentos">
        <span>Mostrando {rows.length} de {total} pedido(s) · Página {page} de {pageCount}</span>
        <div><button className="proc-button" type="button" onClick={() => onPageChange(page - 1)} disabled={busy || page <= 1}>Anterior</button><button className="proc-button" type="button" onClick={() => onPageChange(page + 1)} disabled={busy || page >= pageCount}>Próxima</button></div>
      </nav>}
    </section>
  </div>;
}
