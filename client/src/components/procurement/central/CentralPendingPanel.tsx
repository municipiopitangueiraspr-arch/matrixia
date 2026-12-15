import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import type { AtasWorkspaceData } from "@/lib/atas";
import { loadScalePage } from "@/lib/procurementScale";
import type { ProcurementOperationsScreen } from "../CentralFluxosComprasModule";

type Props = { data: AtasWorkspaceData; onNavigate: (screen: ProcurementOperationsScreen) => void };

export function CentralPendingPanel({ data, onNavigate }: Props) {
  const [serverCount, setServerCount] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void loadScalePage({ resource: "ocorrencias", page: 1, pageSize: 1, onlyOpen: true })
      .then(result => { if (active) setServerCount(result.total); })
      .catch(() => { if (active) setServerCount(null); });
    return () => { active = false; };
  }, [data.ocorrencias.length]);
  const pendingCount = serverCount ?? data.ocorrencias.filter((issue) => !issue.resolvida && issue.bloqueante).length;
  if (!pendingCount) return null;
  return <section className="central-pending-panel" aria-label="Pendências bloqueantes"><AlertTriangle size={17} /><div><strong>{pendingCount} pendência{pendingCount === 1 ? " bloqueante" : "s bloqueantes"}</strong><span>Há fluxos que precisam de ação antes de avançar.</span></div><button type="button" onClick={() => onNavigate("pendencias")}>Abrir fila <ArrowRight size={14} /></button></section>;
}
