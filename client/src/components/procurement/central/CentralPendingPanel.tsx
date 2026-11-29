import { AlertTriangle, ArrowRight } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import type { ProcurementOperationsScreen } from "../CentralFluxosComprasModule";

type Props = { data: AtasWorkspaceData; onNavigate: (screen: ProcurementOperationsScreen) => void };

export function CentralPendingPanel({ data, onNavigate }: Props) {
  const pending = data.ocorrencias.filter((issue) => !issue.resolvida && issue.bloqueante);
  if (!pending.length) return null;
  return <section className="central-pending-panel" aria-label="Pendências bloqueantes"><AlertTriangle size={17} /><div><strong>{pending.length} pendência{pending.length === 1 ? " bloqueante" : "s bloqueantes"}</strong><span>Há fluxos que precisam de ação antes de avançar.</span></div><button type="button" onClick={() => onNavigate("pendencias")}>Abrir fila <ArrowRight size={14} /></button></section>;
}
