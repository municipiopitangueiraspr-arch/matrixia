import { Building2, ClipboardList, Edit3, History, MailPlus, Settings2, ShieldCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type GovernanceTab = "resumo" | "usuarios" | "acessos" | "modulos" | "atribuicoes" | "convites" | "unidades" | "informativos" | "auditoria";
type SidebarGroup = { label: string; items: readonly [GovernanceTab, string, LucideIcon][] };

const groups: readonly SidebarGroup[] = [
  { label: "Visão geral", items: [["resumo", "Resumo", ClipboardList]] },
  { label: "Pessoas e permissões", items: [["usuarios", "Usuários", Users], ["acessos", "Acessos", ShieldCheck], ["atribuicoes", "Permissões de trabalho", Edit3], ["convites", "Convites", MailPlus]] },
  { label: "Estrutura da plataforma", items: [["modulos", "Módulos", Settings2], ["unidades", "Unidades", Building2]] },
  { label: "Comunicação e controle", items: [["auditoria", "Auditoria", History], ["informativos", "Informativos da abertura", ClipboardList]] },
];

export function GovernanceSidebar({ tab, onTab, pendingInvites, attentionCount }: { tab: GovernanceTab; onTab: (tab: GovernanceTab) => void; pendingInvites: number; attentionCount: number }) {
  return <aside className="governance-sidebar" aria-label="Navegação da Governança"><div className="governance-sidebar-label">Serviços de Governança</div><nav aria-label="Áreas de Governança">{groups.map((group) => <div className="governance-sidebar-group" key={group.label}><span className="governance-sidebar-group-label">{group.label}</span>{group.items.map(([key, label, Icon]) => <button key={key} type="button" title={label} aria-label={label} aria-current={tab === key ? "page" : undefined} className={tab === key ? "is-active" : ""} onClick={() => onTab(key)}><Icon size={17} aria-hidden="true" /><span><strong>{label}</strong></span>{key === "convites" && pendingInvites > 0 && <b aria-label={`${pendingInvites} convites pendentes`}>{pendingInvites}</b>}{key === "resumo" && attentionCount > 0 && <b aria-label={`${attentionCount} itens para revisar`}>{attentionCount}</b>}</button>)}</div>)}</nav></aside>;
}
