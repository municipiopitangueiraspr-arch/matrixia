import { useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { RefreshCw } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { loadReceivingQueuePage } from "@/lib/procurementScale";
import { clearProcurementJourney, createProcurementJourney, saveProcurementJourney, type ProcurementJourneyContext } from "@/lib/procurementJourney";
import { cancelProcurementJourneyServer, saveProcurementJourneyServer } from "@/lib/procurementJourneyServer";
import { supabaseProcurementService } from "@/lib/procurementService";
import { ProcurementJourneyConsole } from "../journeys/ProcurementJourneyConsole";
import { type ReceivingQueueFilter, type ReceivingQueueRow } from "./receivingQueue";
import { ReceivingBackofficePage } from "./ReceivingBackofficePage";
import { ReceivingDeskPage } from "./ReceivingDeskPage";
import { ReceivingWorkspaceLayout } from "./ReceivingWorkspaceLayout";
import type { ReceivingScreen } from "./ReceivingSidebar";
import { buildReceivingOperationalCenter } from "./receivingOperationalCenter";
import "../../ProcurementOperationsModule.css";
import "../journeys/ProcurementJourney.css";
import "./ReceivingAlmoxarifado.css";

type Props = {
  user: User;
  onBack: () => void;
  onLogout: () => void;
};

const EMPTY_RECEIVING_WORKSPACE: AtasWorkspaceData = {
  atas: [], fornecedores: [], orgaos: [], itens: [], pedidos: [], itensPedidos: [],
  atasOrgaos: [], historico: [], unidades: [], reservas: [], entregas: [], entregasItens: [],
  eventos: [], ocorrencias: [], consumos: [], documentos: [], importacoes: [], estornos: [],
  listasCompra: [], saldosCanonicos: [],
};

export function ReceivingAlmoxarifadoModule({ user, onBack, onLogout }: Props) {
  const [serverQueue, setServerQueue] = useState<Awaited<ReturnType<typeof loadReceivingQueuePage>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [journey, setJourney] = useState<ProcurementJourneyContext | null>(null);
  const [screen, setScreen] = useState<ReceivingScreen>("mesa");
  const [backofficeFilter, setBackofficeFilter] = useState<ReceivingQueueFilter>("TODOS");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setServerQueue(await loadReceivingQueuePage({ page: 1, pageSize: 100 }));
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

  const queue = useMemo(() => {
    if (!serverQueue) return null;
    const rows: ReceivingQueueRow[] = serverQueue.rows.map(row => ({
      pedido: row.pedido,
      fornecedorNome: row.fornecedor_nome,
      unidadeNome: row.unidade_nome,
      estado: row.estado,
      pendingItems: [],
      pendingUnits: Number(row.pending_units),
      deliveredUnits: Number(row.delivered_units),
      requestedUnits: Number(row.requested_units),
      late: Boolean(row.late),
      partial: Boolean(row.partial),
      divergence: Boolean(row.divergence),
      deliveryCount: Number(row.delivery_count),
    }));
    return { rows, summary: serverQueue.summary };
  }, [serverQueue]);
  const operationalCenter = useMemo(() => (queue ? buildReceivingOperationalCenter(EMPTY_RECEIVING_WORKSPACE, queue.rows, queue.summary) : null), [queue]);
  const operatorName = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Usuário";

  const persist = (next: ProcurementJourneyContext) => {
    saveProcurementJourney(next);
    void saveProcurementJourneyServer(next).catch(() => undefined);
  };

  const startReceipt = (pedidoId: number) => {
    if (!pedidoId) return;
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

  const navigateFromDesk = (nextScreen: Exclude<ReceivingScreen, "mesa">, filter: ReceivingQueueFilter = "TODOS") => {
    setBackofficeFilter(filter);
    setScreen(nextScreen);
  };

  const resolveOccurrence = async (occurrenceId: number, resolution: string) => {
    await supabaseProcurementService.resolverOcorrencia(occurrenceId, resolution);
    setNotice("Pendência resolvida com auditoria. Atualize a fila para refletir o estado canônico.");
    await refresh();
  };

  if (loading && !queue) {
    return <div className="proc-boot"><RefreshCw className="proc-spin" /><strong>Carregando Recebimento e Almoxarifado</strong><span>Consultando pedidos aprovados, entregas e pendências autorizadas...</span></div>;
  }

  if (!queue) {
    return <div className="proc-boot proc-boot--error"><strong>Não foi possível abrir Recebimento e Almoxarifado</strong><span>{error}</span><button className="proc-primary" type="button" onClick={() => void load()}>Tentar novamente</button></div>;
  }

  if (journey) {
    return <ProcurementJourneyConsole data={EMPTY_RECEIVING_WORKSPACE} journey={journey} operatorName={operatorName} service={supabaseProcurementService} loadServerOrderDetail onChange={handleJourneyChange} onClose={closeJourney} onRestart={() => startReceipt(journey.ids.pedidoId ?? 0)} onRefresh={refresh} onStartJourney={(type, ids) => type === "entrega" && ids?.pedidoId ? startReceipt(ids.pedidoId) : undefined} />;
  }

  return <ReceivingWorkspaceLayout user={user} screen={screen} busy={busy} operatorName={operatorName} onNavigate={setScreen} onBack={onBack} onLogout={onLogout} onRefresh={() => void refresh()}>
    {screen === "mesa" && operationalCenter ? <ReceivingDeskPage data={EMPTY_RECEIVING_WORKSPACE} center={operationalCenter} busy={busy} notice={notice} error={error} onRefresh={() => void refresh()} onStartReceipt={startReceipt} onNavigate={navigateFromDesk} /> : screen !== "mesa" ? <ReceivingBackofficePage screen={screen} data={EMPTY_RECEIVING_WORKSPACE} rows={queue.rows} initialFilter={backofficeFilter} onStartReceipt={startReceipt} onResolveOccurrence={resolveOccurrence} /> : null}
  </ReceivingWorkspaceLayout>;
}
