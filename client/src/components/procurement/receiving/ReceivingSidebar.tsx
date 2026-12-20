import { AlertTriangle, History, LayoutDashboard, PackageCheck, Search, type LucideIcon } from "lucide-react";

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
};

export function ReceivingSidebar({ screen, onNavigate }: Props) {
  return (
    <aside className="library-sidebar receiving-sidebar" aria-label="Navegação de Recebimento e Almoxarifado">
      <nav aria-label="Serviços">
        {receivingNav.map(({ id, label, icon: Icon }) => (
        <button key={id} title={label} aria-label={label} aria-current={screen === id ? "page" : undefined} className={screen === id ? "is-active" : ""} type="button" onClick={() => onNavigate(id)}>
          <Icon size={17} aria-hidden="true" />
          <span><strong>{label}</strong></span>
        </button>
        ))}
      </nav>
    </aside>
  );
}
