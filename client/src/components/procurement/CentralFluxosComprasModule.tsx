import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { RefreshCw } from "lucide-react";
import { loadAtasWorkspace, type AtasWorkspaceData } from "@/lib/atas";
import { ProcurementMinuteDetailPage } from "@/components/ProcurementMinuteDetailPage";
import { ProcurementCartPage } from "./ProcurementCartPage";
import { ProcurementHealthPage } from "./ProcurementHealthPage";
import { CentralWorkspaceLayout } from "./central/CentralWorkspaceLayout";
import { AdminWorkspace } from "./workspaces/AdminWorkspace";
import { ApprovalsWorkspace } from "./workspaces/ApprovalsWorkspace";
import { ExecutionWorkspace } from "./workspaces/ExecutionWorkspace";
import { IssuesWorkspace } from "./workspaces/IssuesWorkspace";
import { MinutesWorkspace } from "./workspaces/MinutesWorkspace";
import { OverviewWorkspace } from "./workspaces/OverviewWorkspace";
import { ReceiptsWorkspace } from "./workspaces/ReceiptsWorkspace";
import { ReportsWorkspace } from "./workspaces/ReportsWorkspace";
import { RequestsWorkspace } from "./workspaces/RequestsWorkspace";
import "../ProcurementOperationsModule.css";

export type ProcurementOperationsScreen = "inicio" | "consulta" | "cadastro" | "saude" | "saldos" | "carrinho" | "solicitacoes" | "aprovacoes" | "recebimentos" | "pendencias" | "pedidos" | "relatorios" | "aditivos" | "faq";
type Props = { user: User; onBack: () => void; onLogout: () => void; initialScreen?: ProcurementOperationsScreen };

export function CentralFluxosComprasModule({ user, onBack, onLogout, initialScreen = "inicio" }: Props) {
  const [screen, setScreen] = useState<ProcurementOperationsScreen>(initialScreen);
  const [data, setData] = useState<AtasWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detailId, setDetailId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError("");
    try { setData(await loadAtasWorkspace()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível carregar os registros autorizados."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const refresh = () => { setBusy(true); void load().finally(() => setBusy(false)); };
  const feedback = (message: string, isError = false) => { if (isError) { setError(message); setNotice(""); } else { setNotice(message); setError(""); } };
  const navigate = (next: ProcurementOperationsScreen) => { setDetailId(null); setScreen(next); };
  const openDetail = (id: number) => { setDetailId(id); setScreen("consulta"); };

  if (loading && !data) return <div className="proc-boot"><RefreshCw className="proc-spin" /><strong>Carregando o domínio de compras</strong><span>Consultando registros autorizados no Supabase...</span></div>;
  if (!data) return <div className="proc-boot proc-boot--error"><strong>Não foi possível abrir Gestão de Saldos, Pedidos e Entregas</strong><span>{error}</span><button className="proc-primary" type="button" onClick={() => void load()}>Tentar novamente</button></div>;

  const selectedAta = detailId ? data.atas.find((ata) => ata.id === detailId) : null;
  const workspaceProps = { data, busy, onRefresh: refresh, onFeedback: feedback };
  const content = selectedAta && screen === "consulta" && detailId ? <ProcurementMinuteDetailPage ata={selectedAta} data={data} onBack={() => setDetailId(null)} onLogout={onLogout} />
    : screen === "inicio" ? <OverviewWorkspace data={data} onNavigate={(destination) => navigate(destination as ProcurementOperationsScreen)} onRefresh={refresh} />
    : screen === "consulta" ? <MinutesWorkspace onBack={() => navigate("inicio")} onLogout={onLogout} />
    : screen === "cadastro" ? <AdminWorkspace {...workspaceProps} mode="cadastro" />
    : screen === "saude" ? <ProcurementHealthPage data={data} busy={busy} onRefresh={refresh} onOpenAta={openDetail} onFeedback={feedback} />
    : screen === "saldos" ? <ExecutionWorkspace {...workspaceProps} />
    : screen === "carrinho" ? <ProcurementCartPage data={data} busy={busy} onRefresh={refresh} onFeedback={feedback} />
    : screen === "solicitacoes" ? <RequestsWorkspace {...workspaceProps} />
    : screen === "aprovacoes" ? <ApprovalsWorkspace {...workspaceProps} />
    : screen === "recebimentos" ? <ReceiptsWorkspace {...workspaceProps} />
    : screen === "pendencias" ? <IssuesWorkspace {...workspaceProps} />
    : screen === "pedidos" ? <RequestsWorkspace {...workspaceProps} />
    : screen === "relatorios" ? <ReportsWorkspace data={data} />
    : screen === "aditivos" ? <AdminWorkspace {...workspaceProps} mode="aditivos" />
    : <AdminWorkspace {...workspaceProps} mode="faq" />;

  return <CentralWorkspaceLayout user={user} screen={screen} data={data} error={error} notice={notice} busy={busy} onNavigate={navigate} onBack={onBack} onLogout={onLogout} onRefresh={refresh} onDismiss={() => { setError(""); setNotice(""); }}>{content}</CentralWorkspaceLayout>;
}
