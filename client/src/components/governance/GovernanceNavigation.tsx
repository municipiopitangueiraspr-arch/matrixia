import { Building2, ClipboardList, Edit3, History, MailPlus, Settings2, ShieldCheck, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type GovernanceTab = "resumo" | "usuarios" | "acessos" | "modulos" | "atribuicoes" | "tarefas" | "convites" | "unidades" | "informativos" | "auditoria";
type NavigationGroup = { label: string; keys: readonly [GovernanceTab, string, LucideIcon][] };

const groups: readonly NavigationGroup[] = [
  { label: "Visão geral", keys: [["resumo", "Resumo", ClipboardList]] },
  { label: "Pessoas", keys: [["usuarios", "Usuários", Users], ["convites", "Convites e solicitações", MailPlus]] },
  { label: "Catálogo de acesso", keys: [["modulos", "Módulos", Settings2], ["unidades", "Estrutura organizacional", Building2]] },
  { label: "Concessões", keys: [["atribuicoes", "Atribuições de acesso", Edit3], ["tarefas", "Permissões por tarefa", ClipboardList], ["acessos", "Acessos efetivos", ShieldCheck]] },
  { label: "Controle", keys: [["auditoria", "Auditoria", History], ["informativos", "Informativos da abertura", ClipboardList]] },
];

export function GovernanceNavigation({ tab, onTab, pendingInvites, attentionCount }: { tab: GovernanceTab; onTab: (tab: GovernanceTab) => void; pendingInvites: number; attentionCount: number }) {
  return <nav className="governance-navigation" aria-label="Seções de Governança">{groups.map((group) => <div className="governance-navigation-group" key={group.label}><span className="governance-navigation-label">{group.label}</span><div className="governance-navigation-items">{group.keys.map(([key, label, Icon]) => <button type="button" className={tab === key ? "is-active" : ""} onClick={() => onTab(key)} key={key}><Icon size={15} /><span>{label}</span>{key === "convites" && pendingInvites > 0 && <b aria-label={`${pendingInvites} convites pendentes`}>{pendingInvites}</b>}{key === "resumo" && attentionCount > 0 && <b aria-label={`${attentionCount} itens para revisar`}>{attentionCount}</b>}</button>)}</div></div>)}</nav>;
}
