import { AlertTriangle, Building2, Clock3, History, MailPlus, ShieldCheck, UserRoundX, Users } from "lucide-react";
import { explainIssue, statusToneClass, governanceStatusCopy, type GovernanceStatus } from "@/lib/governanceLabels";
import type { GovernanceSummary } from "@/lib/governanceDerived";

type SummaryTab = "usuarios" | "acessos" | "atribuicoes" | "convites" | "auditoria";

type SummaryUser = { user_id: number; name?: string | null; email: string; ativo?: boolean };
type SummaryAssignmentView = {
  user: SummaryUser;
  assignment: { id?: string; role_label?: string; org_unit_name?: string };
  role?: { label: string };
  unit?: { name: string };
  issues: string[];
  status: GovernanceStatus;
};

type Props = {
  users: SummaryUser[];
  units: { is_active: boolean }[];
  audits: unknown[];
  assignmentViews: SummaryAssignmentView[];
  summary: GovernanceSummary;
  onTab: (tab: SummaryTab) => void;
};

function DecisionCard({ icon: Icon, value, title, description, action, tone = "blue", onClick }: { icon: typeof ShieldCheck; value: number; title: string; description: string; action: string; tone?: string; onClick: () => void }) {
  return <button type="button" className={`governance-decision-card governance-decision-card--${tone}`} onClick={onClick}><span className="governance-decision-icon"><Icon size={19} /></span><strong>{value}</strong><span>{title}</span><small>{description}</small><em>{action} →</em></button>;
}

export function GovernanceSummaryPanel({ users, units, audits, assignmentViews, summary, onTab }: Props) {
  const recentAlerts = assignmentViews.filter((view) => view.issues.length > 0 || view.status !== "Vigente").slice(0, 6);
  const hasRisks = summary.usersWithoutEffectiveAccess > 0 || summary.assignmentsWithoutModules > 0 || summary.invalidAssignments > 0 || summary.validityAlerts > 0 || summary.pendingInvites > 0;

  return <section>
    <div className="governance-summary-intro"><div><span className="section-kicker">Central de decisão</span><h2>Resumo de integridade e acesso</h2><p>Veja o que precisa de atenção e navegue diretamente para corrigir. O acesso efetivo continua sendo calculado pelas atribuições vigentes.</p></div><span className={`governance-summary-health ${hasRisks ? "governance-summary-health--attention" : "governance-summary-health--ok"}`}><i />{hasRisks ? "Revisões pendentes" : "Tudo em ordem"}</span></div>
    <div className="governance-decision-grid">
      <DecisionCard icon={ShieldCheck} value={summary.effectiveAccesses} title="acessos efetivos ativos" description="Combinações válidas de pessoa, papel, unidade e módulo." action="Ver acessos" onClick={() => onTab("acessos")} tone="green" />
      <DecisionCard icon={UserRoundX} value={summary.usersWithoutEffectiveAccess} title="pessoas sem acesso válido" description="Usuários ativos sem uma permissão de trabalho aplicável." action="Revisar usuários" onClick={() => onTab("usuarios")} tone="red" />
      <DecisionCard icon={Clock3} value={summary.expiringAssignments} title="permissões vencendo em 30 dias" description="Atribuições ativas que precisam ser renovadas ou encerradas." action="Revisar validade" onClick={() => onTab("atribuicoes")} tone="amber" />
      <DecisionCard icon={AlertTriangle} value={summary.invalidAssignments + summary.assignmentsWithoutModules} title="permissões que precisam de correção" description="Dados incompletos, inválidos ou sem módulo associado." action="Corrigir atribuições" onClick={() => onTab("atribuicoes")} tone="red" />
      <DecisionCard icon={MailPlus} value={summary.pendingInvites} title="convites aguardando análise" description="Solicitações ainda não aprovadas ou rejeitadas." action="Revisar convites" onClick={() => onTab("convites")} tone="blue" />
      <DecisionCard icon={History} value={summary.recentAuditEvents} title="alterações registradas" description="Eventos retornados pela trilha de auditoria carregada." action="Ver auditoria" onClick={() => onTab("auditoria")} tone="purple" />
    </div>
    <div className="governance-integrity-grid governance-integrity-grid--decision"><div><div className="governance-subheading"><div><h3>Itens que merecem atenção</h3><small>Comece pelo primeiro caso e siga o link para a área correspondente.</small></div><span>{recentAlerts.length}</span></div><div className="governance-alert-list">{recentAlerts.map((view) => <article key={view.assignment.id || `${view.user.user_id}-${view.assignment.role_label}`}><div><strong>{view.user.name || view.user.email}</strong><small>{view.role?.label || view.assignment.role_label || "Papel não encontrado"} · {view.unit?.name || view.assignment.org_unit_name || "Unidade não encontrada"}</small></div><span className={`governance-pill ${statusToneClass(view.status)}`} title={governanceStatusCopy[view.status].help}>{governanceStatusCopy[view.status].label}</span><small>{view.issues.slice(0, 2).map(explainIssue).join(" · ") || governanceStatusCopy[view.status].help}</small></article>)}{recentAlerts.length === 0 && <div className="governance-summary-empty"><ShieldCheck size={19} /><div><strong>Nenhuma revisão crítica encontrada</strong><p>As permissões carregadas não apresentam pendências conhecidas.</p></div></div>}</div></div><div className="governance-integrity-side"><div><span><Users size={14} /> Pessoas ativas</span><strong>{summary.activeUsers}</strong></div><div><span><Building2 size={14} /> Unidades ativas</span><strong>{summary.activeUnits}</strong></div><div><span><History size={14} /> Eventos carregados</span><strong>{audits.length}</strong></div></div></div>
    <div className="governance-summary-note"><ShieldCheck size={18} /><div><strong>Fonte de verdade protegida</strong><p>Esta tela administra a autorização derivada das permissões de trabalho. O perfil antigo não concede acesso novo.</p></div></div>
  </section>;
}
