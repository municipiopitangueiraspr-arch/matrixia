import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { RefreshCw } from "lucide-react";
import { loadAtasWorkspace, type AtasWorkspaceData } from "@/lib/atas";
import { supabaseProcurementService } from "@/lib/procurementService";
import type {
  ProcurementJourneyData,
  ProcurementJourneyIds,
  ProcurementJourneyRequest,
  ProcurementJourneyType,
} from "@/lib/procurementJourney";
import { ProcurementMinuteDetailPage } from "@/components/ProcurementMinuteDetailPage";
import { ProcurementCartPage } from "./ProcurementCartPage";
import { ProcurementHealthPage } from "./ProcurementHealthPage";
import { CentralWorkspaceLayout } from "./central/CentralWorkspaceLayout";
import {
  ProcurementDeskPage,
  type DeskJourneyRequest,
} from "./journeys/ProcurementDeskPage";
import { AdminWorkspace } from "./workspaces/AdminWorkspace";
import { ApprovalsWorkspace } from "./workspaces/ApprovalsWorkspace";
import { ExecutionWorkspace } from "./workspaces/ExecutionWorkspace";
import { IssuesWorkspace } from "./workspaces/IssuesWorkspace";
import { MinutesWorkspace } from "./workspaces/MinutesWorkspace";
import { OverviewWorkspace } from "./workspaces/OverviewWorkspace";
import { ReceiptsMonitorPage } from "./workspaces/ReceiptsMonitorPage";
import { ReportsWorkspace } from "./workspaces/ReportsWorkspace";
import { RequestsWorkspace } from "./workspaces/RequestsWorkspace";
import "../ProcurementOperationsModule.css";

export type ProcurementOperationsScreen =
  | "balcao"
  | "inicio"
  | "consulta"
  | "cadastro"
  | "saude"
  | "saldos"
  | "carrinho"
  | "solicitacoes"
  | "aprovacoes"
  | "recebimentos"
  | "pendencias"
  | "pedidos"
  | "relatorios"
  | "faq";

type Props = {
  user: User;
  onBack: () => void;
  onLogout: () => void;
  initialScreen?: ProcurementOperationsScreen;
  initialRequest?: ProcurementJourneyRequest | null;
  /** Search term from MIA, read-only and never a journey write. */
  initialSearch?: string;
  initialSupplier?: string;
};

export function CentralFluxosComprasModule({
  user,
  onBack,
  onLogout,
  initialScreen = "balcao",
  initialRequest = null,
  initialSearch = "",
  initialSupplier = "",
}: Props) {
  const [screen, setScreen] = useState<ProcurementOperationsScreen>(
    initialScreen === "inicio" ? "balcao" : initialScreen
  );
  const [data, setData] = useState<AtasWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deskRequest, setDeskRequest] = useState<DeskJourneyRequest>(initialRequest);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await loadAtasWorkspace());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível carregar os registros autorizados."
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const refresh = () => {
    setBusy(true);
    return load().finally(() => setBusy(false));
  };
  const feedback = (message: string, isError = false) => {
    if (isError) {
      setError(message);
      setNotice("");
    } else {
      setNotice(message);
      setError("");
    }
  };
  const navigate = (next: ProcurementOperationsScreen) => {
    setDetailId(null);
    setScreen(next);
  };
  const openDetail = (id: number) => {
    setDetailId(id);
    setScreen("consulta");
  };
  const startJourney = (
    type: ProcurementJourneyType,
    ids?: ProcurementJourneyIds,
    journeyData?: ProcurementJourneyData
  ) => {
    setDetailId(null);
    setDeskRequest({ type, ids, data: journeyData });
    setScreen("balcao");
  };

  if (loading && !data)
    return (
      <div className="proc-boot">
        <RefreshCw className="proc-spin" />
        <strong>Carregando o domínio de compras</strong>
        <span>Consultando registros autorizados no Supabase...</span>
      </div>
    );
  if (!data)
    return (
      <div className="proc-boot proc-boot--error">
        <strong>Não foi possível abrir Gestão de Saldos, Pedidos e Entregas</strong>
        <span>{error}</span>
        <button className="proc-primary" type="button" onClick={() => void load()}>
          Tentar novamente
        </button>
      </div>
    );

  const selectedAta = detailId ? data.atas.find((ata) => ata.id === detailId) : null;
  const operatorName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    "Usuário";
  const workspaceProps = {
    data,
    busy,
    onRefresh: refresh,
    onFeedback: feedback,
    onStartJourney: startJourney,
    onOpenReceipts: () => navigate("recebimentos"),
  };
  const content =
    selectedAta && screen === "consulta" && detailId ? (
      <ProcurementMinuteDetailPage
        ata={selectedAta}
        data={data}
        onBack={() => setDetailId(null)}
        onLogout={onLogout}
      />
    ) : screen === "balcao" ? (
      <ProcurementDeskPage
        data={data}
        busy={busy}
        onRefresh={refresh}
        onFeedback={feedback}
        operatorName={operatorName}
        service={supabaseProcurementService}
        initialRequest={deskRequest}
        onRequestHandled={() => setDeskRequest(null)}
        onNavigate={(next) => navigate(next as ProcurementOperationsScreen)}
      />
    ) : screen === "inicio" ? (
      <OverviewWorkspace
        data={data}
        onNavigate={(destination) => navigate(destination as ProcurementOperationsScreen)}
        onRefresh={refresh}
      />
    ) : screen === "consulta" ? (
      <MinutesWorkspace
        data={data}
        onRefresh={refresh}
        onBack={() => navigate("balcao")}
        onLogout={onLogout}
        initialSearch={initialSearch || initialSupplier}
      />
    ) : screen === "cadastro" ? (
      <AdminWorkspace {...workspaceProps} mode="cadastro" />
    ) : screen === "saude" ? (
      <ProcurementHealthPage
        data={data}
        busy={busy}
        onRefresh={refresh}
        onOpenAta={openDetail}
        onFeedback={feedback}
        onStartJourney={startJourney}
      />
    ) : screen === "saldos" ? (
      <ExecutionWorkspace {...workspaceProps} />
    ) : screen === "carrinho" ? (
      <ProcurementCartPage
        data={data}
        busy={busy}
        onRefresh={refresh}
        onFeedback={feedback}
      />
    ) : screen === "solicitacoes" || screen === "pedidos" ? (
      <RequestsWorkspace {...workspaceProps} initialSearch={initialSearch} initialSupplier={initialSupplier} initialQueue={screen === "pedidos" ? "all" : "requests"} />
    ) : screen === "aprovacoes" ? (
      <ApprovalsWorkspace {...workspaceProps} />
    ) : screen === "recebimentos" ? (
      <ReceiptsMonitorPage data={data} busy={busy} onRefresh={refresh} />
    ) : screen === "pendencias" ? (
      <IssuesWorkspace {...workspaceProps} />
    ) : screen === "relatorios" ? (
      <ReportsWorkspace data={data} />
    ) : (
      <AdminWorkspace {...workspaceProps} mode="faq" />
    );

  return (
    <CentralWorkspaceLayout
      user={user}
      screen={screen}
      data={data}
      error={error}
      notice={notice}
      busy={busy}
      onNavigate={navigate}
      onBack={onBack}
      onLogout={onLogout}
      onRefresh={refresh}
      onDismiss={() => {
        setError("");
        setNotice("");
      }}
    >
      {content}
    </CentralWorkspaceLayout>
  );
}
