import { Building2, ClipboardList, Edit3, History, MailPlus, Settings2, ShieldCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type GovernanceTab = "resumo" | "usuarios" | "acessos" | "modulos" | "atribuicoes" | "convites" | "unidades" | "informativos" | "auditoria";
type NavigationGroup = { label: string; keys: readonly [GovernanceTab, string, LucideIcon][] };

const groups: readonly NavigationGroup[] = [
  { label: "Visão geral", keys: [["resumo", "Resumo", ClipboardList]] },
  { label: "Pessoas e permissões", keys: [["usuarios", "Usuários", Users], ["acessos", "Acessos", ShieldCheck], ["atribuicoes", "Permissões de trabalho", Edit3], ["convites", "Convites", MailPlus]] },
  { label: "Estrutura da plataforma", keys: [["modulos", "Módulos", Settings2], ["unidades", "Unidades", Building2]] },
  { label: "Comunicação e controle", keys: [["auditoria", "Auditoria", History], ["informativos", "Informativos", ClipboardList]] },
];

export function GovernanceNavigation({ tab, onTab, pendingInvites, attentionCount }: { tab: GovernanceTab; onTab: (tab: GovernanceTab) => void; pendingInvites: number; attentionCount: number }) {
  return <nav className="governance-navigation" aria-label="Seções de Governança">{groups.map((group) => <div className="governance-navigation-group" key={group.label}><span className="governance-navigation-label">{group.label}</span><div className="governance-navigation-items">{group.keys.map(([key, label, Icon]) => <button type="button" className={tab === key ? "is-active" : ""} onClick={() => onTab(key)} key={key}><Icon size={15} /><span>{label}</span>{key === "convites" && pendingInvites > 0 && <b aria-label={`${pendingInvites} convites pendentes`}>{pendingInvites}</b>}{key === "resumo" && attentionCount > 0 && <b aria-label={`${attentionCount} itens para revisar`}>{attentionCount}</b>}</button>)}</div></div>)}</nav>;
}
