import { useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { RefreshCw } from "lucide-react";
import { loadAtasWorkspace, type AtasWorkspaceData } from "@/lib/atas";
import { clearProcurementJourney, createProcurementJourney, saveProcurementJourney, type ProcurementJourneyContext } from "@/lib/procurementJourney";
import { cancelProcurementJourneyServer, saveProcurementJourneyServer } from "@/lib/procurementJourneyServer";
import { supabaseProcurementService } from "@/lib/procurementService";
import { ProcurementJourneyConsole } from "../journeys/ProcurementJourneyConsole";
import { buildReceivingQueue } from "./receivingQueue";
import { ReceivingBackofficePage } from "./ReceivingBackofficePage";
import { ReceivingDeskPage } from "./ReceivingDeskPage";
import { ReceivingWorkspaceLayout } from "./ReceivingWorkspaceLayout";
import type { ReceivingScreen } from "./ReceivingSidebar";
import "../../ProcurementOperationsModule.css";
import "../journeys/ProcurementJourney.css";
import "./ReceivingAlmoxarifado.css";

type Props = {
  user: User;
  onBack: () => void;
  onLogout: () => void;
};

export function ReceivingAlmoxarifadoModule({ user, onBack, onLogout }: Props) {
  const [data, setData] = useState<AtasWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [journey, setJourney] = useState<ProcurementJourneyContext | null>(null);
  const [screen, setScreen] = useState<ReceivingScreen>("mesa");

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
    if (!data || !pedidoId) return;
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
    return <ProcurementJourneyConsole data={data} journey={journey} operatorName={operatorName} service={supabaseProcurementService} onChange={handleJourneyChange} onClose={closeJourney} onRestart={() => startReceipt(journey.ids.pedidoId ?? 0)} onRefresh={refresh} onStartJourney={(type, ids) => type === "entrega" && ids?.pedidoId ? startReceipt(ids.pedidoId) : undefined} />;
  }

  return <ReceivingWorkspaceLayout user={user} screen={screen} busy={busy} operatorName={operatorName} onNavigate={setScreen} onBack={onBack} onLogout={onLogout} onRefresh={() => void refresh()}>
    {screen === "mesa" ? <ReceivingDeskPage data={data} rows={queue.rows} summary={queue.summary} busy={busy} notice={notice} error={error} onRefresh={() => void refresh()} onStartReceipt={startReceipt} onNavigate={(next) => setScreen(next)} /> : <ReceivingBackofficePage screen={screen} data={data} rows={queue.rows} onStartReceipt={startReceipt} />}
  </ReceivingWorkspaceLayout>;
}
