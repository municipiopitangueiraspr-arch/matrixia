import { Activity, AlertTriangle, Archive, CalendarDays, CloudOff, FileWarning, Home, Map, Route, Settings, Sparkles, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type AcsScreen = "work" | "territory" | "households" | "families" | "people" | "visits" | "followups" | "search" | "missions" | "referrals" | "occurrences" | "sync" | "audit" | "reports" | "settings";

type Props = {
  screen: AcsScreen;
  onNavigate: (screen: AcsScreen) => void;
};

const acsNav: Array<{ id: AcsScreen; label: string; icon: LucideIcon }> = [
  { id: "work", label: "Mesa de Trabalho", icon: Sparkles },
  { id: "territory", label: "Território e lotes", icon: Map },
  { id: "households", label: "Domicílios", icon: Home },
  { id: "families", label: "Famílias", icon: Users },
  { id: "people", label: "Pessoas", icon: UserRound },
  { id: "visits", label: "Visitas", icon: Activity },
  { id: "followups", label: "Acompanhamentos", icon: UserRound },
  { id: "search", label: "Buscas ativas", icon: AlertTriangle },
  { id: "missions", label: "Missões e agenda", icon: CalendarDays },
  { id: "referrals", label: "Minhas solicitações", icon: Route },
  { id: "occurrences", label: "Ocorrências territoriais", icon: AlertTriangle },
  { id: "sync", label: "Sincronização offline", icon: CloudOff },
  { id: "reports", label: "Relatórios", icon: FileWarning },
  { id: "audit", label: "Pendências e auditoria", icon: FileWarning },
  { id: "settings", label: "Catálogos e configurações", icon: Settings },
];

export function AcsSidebar({ screen, onNavigate }: Props) {
  return <aside className="proc-sidebar" aria-label="Fluxos do módulo ACS">
    {acsNav.map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} className={screen === id ? "active" : ""} type="button" onClick={() => onNavigate(id)}><Icon size={17} /><span><strong>{label}</strong></span></button>)}
    <div className="proc-sidebar-footer"><span><Archive size={14} /> Dados operacionais protegidos</span></div>
  </aside>;
}
