import { useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock3,
  PackageCheck,
  PhoneCall,
  RefreshCw,
  Truck,
} from "lucide-react";
import { loadAtasWorkspace, formatDate, formatNumber, type AtasWorkspaceData } from "@/lib/atas";
import {
  clearProcurementJourney,
  createProcurementJourney,
  saveProcurementJourney,
  type ProcurementJourneyContext,
} from "@/lib/procurementJourney";
import { cancelProcurementJourneyServer, saveProcurementJourneyServer } from "@/lib/procurementJourneyServer";
import { supabaseProcurementService } from "@/lib/procurementService";
import { orderLabel } from "@/lib/procurementJourney";
import { ProcurementJourneyConsole } from "../journeys/ProcurementJourneyConsole";
import { buildReceivingQueue, type ReceivingQueueRow } from "./receivingQueue";
import "../../ProcurementOperationsModule.css";
import "../journeys/ProcurementJourney.css";
import "./ReceivingAlmoxarifado.css";

type Props = {
  user: User;
  onBack: () => void;
  onLogout: () => void;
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

function Metric({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: string }) {
  return (
    <article className={`receiving-metric receiving-metric--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

export function ReceivingAlmoxarifadoModule({ user, onBack, onLogout }: Props) {
  const [data, setData] = useState<AtasWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [journey, setJourney] = useState<ProcurementJourneyContext | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await loadAtasWorkspace());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a fila do almoxarifado.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // A carga inicial acontece uma vez; as atualizações usam refresh explícito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const queue = useMemo(() => (data ? buildReceivingQueue(data) : null), [data]);
  const operatorName = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Usuário";

  const persist = (next: ProcurementJourneyContext) => {
    saveProcurementJourney(next);
    void saveProcurementJourneyServer(next).catch(() => undefined);
  };

  const startReceipt = (pedidoId: number) => {
    if (!data) return;
    const next = createProcurementJourney("entrega", "mesa-almoxarifado", { ids: { pedidoId } });
    setJourney(next);
    setNotice("");
    persist(next);
  };

  const closeJourney = () => {
    if (journey) void cancelProcurementJourneyServer(journey.journeyId).catch(() => undefined);
    clearProcurementJourney();
    setJourney(null);
  };

  const handleJourneyChange = (next: ProcurementJourneyContext) => {
    setJourney(next);
    if (next.status === "completed" || next.status === "cancelled") {
      void saveProcurementJourneyServer(next).catch(() => undefined);
      clearProcurementJourney();
      if (next.status === "completed") setNotice("Recebimento registrado. A Gestão de Saldos, Pedidos e Entregas será atualizada pelo estado canônico do pedido.");
    } else {
      persist(next);
    }
  };

  const refresh = async () => {
    setBusy(true);
    await load();
    setBusy(false);
  };

  if (loading && !data) {
    return <div className="proc-boot"><RefreshCw className="proc-spin" /><strong>Carregando Recebimento e Almoxarifado</strong><span>Consultando pedidos aprovados, entregas e pendências autorizadas...</span></div>;
  }

  if (!data || !queue) {
    return <div className="proc-boot proc-boot--error"><strong>Não foi possível abrir Recebimento e Almoxarifado</strong><span>{error}</span><button className="proc-primary" type="button" onClick={() => void load()}>Tentar novamente</button></div>;
  }

  if (journey) {
    return (
      <ProcurementJourneyConsole
        data={data}
        journey={journey}
        operatorName={operatorName}
        service={supabaseProcurementService}
        onChange={handleJourneyChange}
        onClose={closeJourney}
        onRestart={() => startReceipt(journey.ids.pedidoId ?? 0)}
        onRefresh={refresh}
        onStartJourney={(type, ids) => type === "entrega" && ids?.pedidoId ? startReceipt(ids.pedidoId) : undefined}
      />
    );
  }

  return (
    <div className="proc-page receiving-page">
      <header className="receiving-header">
        <button type="button" className="journey-secondary" onClick={onBack}><ArrowLeft size={15} /> Administração e Finanças</button>
        <div className="receiving-user"><span>{operatorName}</span><button type="button" onClick={onLogout}>Sair</button></div>
      </header>
      <div className="proc-page-heading receiving-heading">
        <div>
          <span className="section-kicker">Mesa de trabalho · Administração e Finanças</span>
          <h1>Recebimento e Almoxarifado</h1>
          <p>Pedidos aprovados aparecem aqui como entregas a receber. Confira, registre recebimentos parciais ou integrais e mantenha as divergências visíveis.</p>
        </div>
        <button className="proc-button" type="button" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} /> Atualizar fila</button>
      </div>

      {notice && <p className="journey-access-note receiving-notice" role="status">{notice}</p>}
      {error && <p className="journey-access-note receiving-error" role="alert"><AlertTriangle size={15} /> {error}</p>}

      <section className="receiving-metrics" aria-label="Resumo da fila de recebimentos">
        <Metric label="Aguardando recebimento" value={queue.summary.awaiting} detail="pedidos com saldo pendente" tone="blue" />
        <Metric label="Atrasados" value={queue.summary.late} detail="cobrar ou confirmar previsão" tone="orange" />
        <Metric label="Recebimentos parciais" value={queue.summary.partial} detail="continuam com saldo aberto" tone="purple" />
        <Metric label="Divergências" value={queue.summary.divergences} detail="exigem tratamento" tone="red" />
      </section>

      <section className="receiving-action-grid" aria-label="Tarefas do almoxarifado">
        <button type="button" className="receiving-action-card receiving-action-card--primary" onClick={() => queue.rows[0] && startReceipt(queue.rows[0].pedido.id)} disabled={!queue.rows.length}>
          <PackageCheck size={20} /><span><strong>Registrar recebimento</strong><small>Conferir quantidades, documento e divergência antes de gravar.</small></span><b>{queue.rows.length ? "Iniciar" : "Fila vazia"}</b>
        </button>
        <button type="button" className="receiving-action-card" onClick={() => setShowHistory((value) => !value)}>
          <ClipboardList size={20} /><span><strong>{showHistory ? "Ocultar retaguarda" : "Abrir retaguarda"}</strong><small>Consultar histórico de entradas e pedidos já recebidos.</small></span><b>{queue.summary.received}</b>
        </button>
        <div className="receiving-action-card receiving-action-card--hint">
          <PhoneCall size={20} /><span><strong>Cobrança ao fornecedor</strong><small>Use a fila de atrasados para priorizar o contato e confirmar a nova previsão.</small></span><b>{queue.summary.late}</b>
        </div>
      </section>

      <section className="receiving-panel" aria-labelledby="receiving-queue-title">
        <header className="receiving-panel-header"><div><span className="section-kicker">Fila operacional</span><h2 id="receiving-queue-title">Entregas aguardando conferência</h2></div><span>{queue.rows.length} pendência(s)</span></header>
        {queue.rows.length ? <div className="receiving-list">{queue.rows.map((row) => {
          const supplier = supplierName(data, row);
          return <article className={`receiving-row ${row.divergence ? "is-divergence" : ""}`} key={row.pedido.id}>
            <div className="receiving-row-icon">{row.divergence ? <AlertTriangle size={18} /> : row.late ? <Clock3 size={18} /> : <Truck size={18} />}</div>
            <div className="receiving-row-main"><strong>{orderLabel(row.pedido)}</strong><span>{supplier} · {row.pedido.data_prevista_entrega ? `previsão ${formatDate(row.pedido.data_prevista_entrega)}` : "sem previsão informada"}</span><small>{formatNumber(row.deliveredUnits)} de {formatNumber(row.requestedUnits)} unidade(s) recebida(s) · {row.deliveryCount} entrada(s)</small></div>
            <div className="receiving-row-status"><span>{statusLabel(row)}</span><button type="button" className="proc-primary" onClick={() => startReceipt(row.pedido.id)}><PackageCheck size={14} /> Conferir</button></div>
          </article>;
        })}</div> : <div className="receiving-empty"><CheckCircle2 size={22} /><strong>Nenhum pedido aguardando recebimento</strong><span>Quando uma aprovação for concluída, o pedido aparecerá automaticamente nesta fila derivada.</span></div>}
      </section>

      {showHistory && <section className="receiving-panel receiving-backoffice" aria-labelledby="receiving-history-title"><header className="receiving-panel-header"><div><span className="section-kicker">Retaguarda administrativa</span><h2 id="receiving-history-title">Histórico de pedidos recebidos</h2></div></header><div className="receiving-history-list">{data.pedidos.filter((pedido) => ["RECEBIDO", "PARCIALMENTE_RECEBIDO", "COM_DIVERGENCIA"].includes(pedido.estado_fluxo || "")).slice(0, 20).map((pedido) => <div key={pedido.id}><strong>{orderLabel(pedido)}</strong><span>{pedido.estado_fluxo === "RECEBIDO" ? "Recebido integralmente" : pedido.estado_fluxo === "PARCIALMENTE_RECEBIDO" ? "Recebido parcialmente" : "Com divergência"}</span></div>)}</div></section>}
    </div>
  );
}
