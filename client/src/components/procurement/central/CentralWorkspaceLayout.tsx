import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import type { AtasWorkspaceData } from "@/lib/atas";
import type { ProcurementOperationsScreen } from "../CentralFluxosComprasModule";
import { CentralAlerts } from "./CentralAlerts";
import { CentralHeader } from "./CentralHeader";
import { CentralPendingPanel } from "./CentralPendingPanel";
import { CentralSidebar } from "./CentralSidebar";

 type Props = { user: User; screen: ProcurementOperationsScreen; data: AtasWorkspaceData; error: string; notice: string; busy: boolean; onNavigate: (screen: ProcurementOperationsScreen) => void; onBack: () => void; onLogout: () => void; onRefresh: () => void; onDismiss: () => void; children: ReactNode };

export function CentralWorkspaceLayout({ user, screen, data, error, notice, busy, onNavigate, onBack, onLogout, onRefresh, onDismiss, children }: Props) {
  return <div className="proc-operations-shell"><CentralHeader user={user} onLogout={onLogout} onBack={onBack} /><div className="proc-operations-body"><CentralSidebar screen={screen} onNavigate={onNavigate} onBack={onBack} onRefresh={onRefresh} busy={busy} /><main className="proc-operations-main"><CentralAlerts error={error} notice={notice} onDismiss={onDismiss} /><CentralPendingPanel data={data} onNavigate={onNavigate} />{children}</main></div></div>;
}
