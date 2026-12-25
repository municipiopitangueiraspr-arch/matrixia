import { Activity, AlertTriangle, Archive, CalendarDays, CloudOff, FileWarning, Home, Map, Route, Settings, Sparkles, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type AcsScreen = "work" | "territory" | "households" | "families" | "people" | "visits" | "followups" | "search" | "missions" | "referrals" | "occurrences" | "sync" | "audit" | "reports" | "settings";

type Props = {
  screen: AcsScreen;
  taskIds?: readonly string[];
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

const screenTasks: Partial<Record<AcsScreen,readonly string[]>>={
 territory:["acs.territorio.consultar"],households:["acs.cadastro.consultar"],families:["acs.cadastro.consultar"],people:["acs.cadastro.consultar"],
 visits:["acs.visita.consultar","acs.visita.corrigir"],missions:["acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar"],followups:["acs.acompanhamento.consultar","acs.acompanhamento.registrar"],search:["acs.busca.consultar","acs.busca.registrar"],
 referrals:["acs.demanda.consultar"],reports:["acs.relatorio.consultar","acs.relatorio.exportar"],
};
export const canOpenAcsScreen=(screen:AcsScreen,taskIds:readonly string[])=>screen==="work"||screen==="sync"||Boolean(screenTasks[screen]?.some(t=>taskIds.includes(t)));
export function AcsSidebar({ screen, onNavigate, taskIds }: Props) {
  return <aside className="proc-sidebar acs-operational-nav" aria-label="Fluxos do módulo ACS">
    {acsNav.filter(({id})=>taskIds===undefined||canOpenAcsScreen(id,taskIds)).map(({ id, label, icon: Icon }) => <button key={id} title={label} aria-label={label} aria-current={screen===id?"page":undefined} className={screen === id ? "active" : ""} type="button" onClick={() => onNavigate(id)}><Icon size={17} /><span><strong>{label}</strong></span></button>)}
    <div className="proc-sidebar-footer"><span><Archive size={14} /> Dados operacionais protegidos</span></div>
  </aside>;
}
