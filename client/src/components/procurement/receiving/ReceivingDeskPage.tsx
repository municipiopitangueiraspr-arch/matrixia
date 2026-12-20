import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, PackageCheck, PhoneCall, RefreshCw, Truck } from "lucide-react";
import { formatDate, formatNumber, type AtasWorkspaceData } from "@/lib/atas";
import { orderLabel } from "@/lib/procurementJourney";
import type { ReceivingQueueRow, ReceivingQueueSummary } from "./receivingQueue";
import { ReceivingOrderLookup } from "./ReceivingOrderLookup";

type Props = {
  data: AtasWorkspaceData;
  rows: ReceivingQueueRow[];
  summary: ReceivingQueueSummary;
  busy: boolean;
  notice: string;
  error: string;
  onRefresh: () => void;
  onStartReceipt: (pedidoId: number) => void;
  onNavigate: (screen: "conferencias" | "pendencias" | "historico") => void;
};

function supplierName(data: AtasWorkspaceData, row: ReceivingQueueRow) {
  const supplierId = row.pedido.fornecedor_id ?? data.atas.find((ata) => ata.id === row.pedido.ata_id)?.fornecedor_id;
  return data.fornecedores.find((supplier) => supplier.id === supplierId)?.razao_social ?? "Fornecedor não informado";
}

function statusLabel(row: ReceivingQueueRow) {
  if (row.divergence) return "Com divergência";
  if (row.late) return "Atrasado";
  if (row.partial) return "Recebimento parcial";
  return "Aguardando recebimento";
}

function priorityLabel(row: ReceivingQueueRow) {
  if (row.divergence) return "Resolver divergência";
  if (row.late) return "Verificar atraso";
  if (row.partial) return "Retomar recebimento";
  return "Conferir entrega";
}

function Metric({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: string }) {
  return <article className={`receiving-metric receiving-metric--${tone}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

export function ReceivingDeskPage({ data, rows, summary, busy, notice, error, onRefresh, onStartReceipt, onNavigate }: Props) {
  const priorityRows = rows.slice(0, 3);

  return <div className="receiving-desk-page">
    <div className="proc-page-heading receiving-heading receiving-command-heading">
      <div><span className="section-kicker">Central operacional</span><h1>O que precisa de atenção hoje?</h1><p>Acompanhe a fila de entregas, priorize ocorrências e inicie uma conferência sem perder o contexto do pedido.</p></div>
      <button className="proc-button" type="button" onClick={onRefresh} disabled={busy}><RefreshCw size={15} /> Atualizar fila</button>
    </div>
    {notice && <p className="journey-access-note receiving-notice" role="status">{notice}</p>}
    {error && <p className="journey-access-note receiving-error" role="alert"><AlertTriangle size={15} /> {error}</p>}
    <section className="receiving-metrics" aria-label="Resumo da fila de recebimentos">
      <Metric label="Aguardando recebimento" value={summary.awaiting} detail="pedidos com saldo pendente" tone="blue" />
      <Metric label="Atrasados" value={summary.late} detail="cobrar ou confirmar previsão" tone="orange" />
      <Metric label="Recebimentos parciais" value={summary.partial} detail="continuam com saldo aberto" tone="purple" />
      <Metric label="Divergências" value={summary.divergences} detail="exigem tratamento" tone="red" />
    </section>
    <section className="receiving-priority-panel" aria-labelledby="receiving-priority-title">
      <header className="receiving-panel-header">
        <div><span className="section-kicker">Próximas ações</span><h2 id="receiving-priority-title">Prioridades da fila</h2></div>
        <span>{priorityRows.length ? `${priorityRows.length} item(ns) em destaque` : "Fila em dia"}</span>
      </header>
      {priorityRows.length ? <div className="receiving-priority-list">{priorityRows.map((row) => <button type="button" className={`receiving-priority-row ${row.divergence ? "is-divergence" : row.late ? "is-late" : ""}`} key={row.pedido.id} onClick={() => onStartReceipt(row.pedido.id)}>
        <span className="receiving-priority-icon">{row.divergence ? <AlertTriangle size={17} /> : row.late ? <Clock3 size={17} /> : <PackageCheck size={17} />}</span>
        <span className="receiving-priority-main"><strong>{orderLabel(row.pedido)}</strong><small>{priorityLabel(row)} · {formatNumber(row.pendingUnits)} unidade(s) pendente(s)</small></span>
        <ArrowRight size={16} aria-hidden="true" />
      </button>)}</div> : <div className="receiving-priority-empty"><CheckCircle2 size={19} /><span>Nenhuma entrega pendente exige ação imediata.</span><button type="button" onClick={() => onNavigate("historico")}>Consultar histórico <ArrowRight size={14} /></button></div>}
    </section>
    <ReceivingOrderLookup data={data} onStartReceipt={onStartReceipt} />
    <section className="receiving-action-grid" aria-label="Jornadas do almoxarifado">
      <button type="button" className="receiving-action-card receiving-action-card--primary" onClick={() => rows[0] && onStartReceipt(rows[0].pedido.id)} disabled={!rows.length}><PackageCheck size={20} /><span><strong>Registrar recebimento</strong><small>Conferir quantidades, documento e divergência antes de gravar.</small></span><b>{rows.length ? "Iniciar" : "Fila vazia"}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("conferencias")}><PackageCheck size={20} /><span><strong>Acompanhar parciais</strong><small>Retomar pedidos com saldo pendente após uma entrega parcial.</small></span><b>{summary.partial}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("pendencias")}><AlertTriangle size={20} /><span><strong>Pendências e divergências</strong><small>Priorizar atrasos e diferenças que precisam de tratamento.</small></span><b>{summary.divergences + summary.late}</b></button>
      <button type="button" className="receiving-action-card" onClick={() => onNavigate("historico")}><PhoneCall size={20} /><span><strong>Histórico e cobrança</strong><small>Consultar entradas realizadas e pedidos que exigem contato.</small></span><b>{summary.received}</b></button>
    </section>
    <section className="receiving-panel" aria-labelledby="receiving-queue-title">
      <header className="receiving-panel-header"><div><span className="section-kicker">Fila operacional</span><h2 id="receiving-queue-title">Entregas aguardando conferência</h2></div><span>{rows.length} pendência(s)</span></header>
      {rows.length ? <div className="receiving-list">{rows.map((row) => <article className={`receiving-row ${row.divergence ? "is-divergence" : ""}`} key={row.pedido.id}>
        <div className="receiving-row-icon">{row.divergence ? <AlertTriangle size={18} /> : row.late ? <Clock3 size={18} /> : <Truck size={18} />}</div>
        <div className="receiving-row-main"><strong>{orderLabel(row.pedido)}</strong><span>{supplierName(data, row)} · local: {row.pedido.local_entrega || "não informado"}</span><small>{formatNumber(row.deliveredUnits)} de {formatNumber(row.requestedUnits)} unidade(s) recebida(s) · {row.deliveryCount} entrada(s) · {row.pedido.data_prevista_entrega ? `previsão ${formatDate(row.pedido.data_prevista_entrega)}` : "sem previsão"}</small></div>
        <div className="receiving-row-status"><span>{statusLabel(row)}</span><button type="button" className="proc-primary" onClick={() => onStartReceipt(row.pedido.id)}><PackageCheck size={14} /> Conferir</button></div>
      </article>)}</div> : <div className="receiving-empty"><CheckCircle2 size={22} /><strong>Nenhum pedido aguardando recebimento</strong><span>Quando uma aprovação for concluída, o pedido aparecerá automaticamente nesta fila derivada.</span></div>}
    </section>
  </div>;
}
