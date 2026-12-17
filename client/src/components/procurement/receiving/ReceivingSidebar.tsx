import { AlertTriangle, ArrowLeft, ClipboardList, History, LayoutDashboard, PackageCheck, RefreshCw, Search, type LucideIcon } from "lucide-react";

export type ReceivingScreen = "mesa" | "conferencias" | "pendencias" | "historico" | "consultas";

export const receivingNav: Array<{ id: ReceivingScreen; label: string; icon: LucideIcon }> = [
  { id: "mesa", label: "Mesa de trabalho", icon: LayoutDashboard },
  { id: "conferencias", label: "Conferências e recebimentos", icon: PackageCheck },
  { id: "pendencias", label: "Pendências e divergências", icon: AlertTriangle },
  { id: "historico", label: "Histórico de recebimentos", icon: History },
  { id: "consultas", label: "Consultar pedidos", icon: Search },
];

type Props = {
  screen: ReceivingScreen;
  onNavigate: (screen: ReceivingScreen) => void;
  onBack: () => void;
  onRefresh: () => void;
  busy: boolean;
};

export function ReceivingSidebar({ screen, onNavigate, onBack, onRefresh, busy }: Props) {
  return (
    <aside className="proc-sidebar receiving-sidebar" aria-label="Navegação de Recebimento e Almoxarifado">
      <button className="proc-sidebar-back" type="button" onClick={onBack}>
        <ArrowLeft size={15} /> Voltar aos módulos
      </button>
      <div className="receiving-sidebar-title">
        <span>Operação</span>
        <strong>Recebimento e Almoxarifado</strong>
      </div>
      {receivingNav.map(({ id, label, icon: Icon }) => (
        <button key={id} title={label} aria-label={label} className={screen === id ? "active" : ""} type="button" onClick={() => onNavigate(id)}>
          <Icon size={17} />
          <span><strong>{label}</strong></span>
        </button>
      ))}
      <div className="proc-sidebar-footer">
        <span><ClipboardList size={14} /> Pedido como contexto</span>
        <button type="button" onClick={onRefresh} disabled={busy} title="Atualizar dados">
          <RefreshCw size={13} className={busy ? "proc-spin" : ""} /> Atualizar dados
        </button>
      </div>
    </aside>
  );
}
