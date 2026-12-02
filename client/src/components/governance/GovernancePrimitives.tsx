import type { ReactNode } from "react";
import { HelpCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { governanceStatusCopy, statusToneClass, type GovernanceStatus } from "@/lib/governanceLabels";

export function GovernanceStatusBadge({ status }: { status: GovernanceStatus }) {
  const copy = governanceStatusCopy[status];
  return <span className={`governance-pill ${statusToneClass(status)}`} title={copy.help}>{copy.label}</span>;
}

export function GovernanceHelp({ children, label = "Sobre este conceito" }: { children: ReactNode; label?: string }) {
  return <span className="governance-help" tabIndex={0} aria-label={label} title={typeof children === "string" ? children : label}><HelpCircle size={13} aria-hidden="true" /><span className="governance-help-popover" role="tooltip">{children}</span></span>;
}

export function GovernanceImpactSummary({ title = "Impacto da alteração", items, warning = false }: { title?: string; items: readonly { label: string; value: ReactNode }[]; warning?: boolean }) {
  return <aside className={`governance-impact-summary${warning ? " governance-impact-summary--warning" : ""}`} aria-label={title}><div className="governance-impact-summary-title">{warning ? <TriangleAlert size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}<strong>{title}</strong></div><dl>{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl></aside>;
}
