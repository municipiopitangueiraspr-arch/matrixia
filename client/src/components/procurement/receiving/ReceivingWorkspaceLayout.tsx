import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, ChevronDown, RefreshCw } from "lucide-react";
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
  const initials = operatorName.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
  const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture || user.user_metadata?.picture_url || user.user_metadata?.photoURL || user.identities?.[0]?.identity_data?.avatar_url || "";
  return (
    <div className="dashboard-shell receiving-shell">
      <header className="app-header receiving-app-header">
        <button className="header-back-button receiving-header-back" type="button" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Voltar aos módulos
        </button>
        <div className="receiving-header-context">
          <span>Secretaria de Administração e Finanças</span>
          <strong>Recebimento e Almoxarifado</strong>
        </div>
        <div className="receiving-user">
          <button className="receiving-refresh" type="button" onClick={onRefresh} disabled={busy} title="Atualizar dados" aria-label="Atualizar dados">
            <RefreshCw size={15} className={busy ? "proc-spin" : ""} aria-hidden="true" />
          </button>
          <div className="receiving-user-copy">
            <strong>{operatorName || "Usuário"}</strong>
            <span>{user.email}</span>
          </div>
          {avatarUrl ? <img className="user-avatar" src={avatarUrl} alt={`Foto de ${operatorName || "usuário"}`} /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${operatorName || "usuário"}`}>{initials}</div>}
          <button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="library-operations-body receiving-operations-body">
        <ReceivingSidebar screen={screen} onNavigate={onNavigate} />
        <main className="library-main receiving-main"><div className="receiving-main-content">{children}</div><footer className="receiving-footer"><span>Operações de recebimento registradas com segurança e histórico completo</span><button type="button" onClick={onLogout}>Sair da conta</button></footer></main>
      </div>
    </div>
  );
}
