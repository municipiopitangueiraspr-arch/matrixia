import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { ReceivingSidebar, type ReceivingScreen } from "./ReceivingSidebar";

type Props = {
  user: User;
  screen: ReceivingScreen;
  busy: boolean;
  operatorName: string;
  onNavigate: (screen: ReceivingScreen) => void;
  onBack: () => void;
  onLogout: () => void;
  onRefresh: () => void;
  children: ReactNode;
};

export function ReceivingWorkspaceLayout({ user, screen, busy, operatorName, onNavigate, onBack, onLogout, onRefresh, children }: Props) {
  return (
    <div className="receiving-shell">
      <header className="receiving-topbar">
        <div>
          <span className="receiving-topbar-kicker">Secretaria de Administração e Finanças</span>
          <strong>Recebimento e Almoxarifado</strong>
        </div>
        <div className="receiving-user">
          <span>{operatorName || user.email}</span>
          <button type="button" onClick={onLogout}>Sair</button>
        </div>
      </header>
      <div className="receiving-body">
        <ReceivingSidebar screen={screen} onNavigate={onNavigate} onBack={onBack} onRefresh={onRefresh} busy={busy} />
        <main className="receiving-main">{children}</main>
      </div>
    </div>
  );
}
