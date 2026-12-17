import { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Settings } from "lucide-react";
import { CentralHeader } from "@/components/procurement/central/CentralHeader";
import { AcsSidebar, type AcsScreen } from "./AcsSidebar";
import { AcsWorkDeskPage } from "./AcsWorkDeskPage";
import { AcsJourneyRunner } from "./AcsJourneyRunner";
import { AcsAdminPage } from "./AcsAdminPage";
import { AcsOfflineSyncPanel } from "./AcsOfflineSyncPanel";
import { AcsFieldDayPanel } from "./AcsFieldDayPanel";
import type { AcsJourneyCode } from "@/lib/acsJourney";
import "../ProcurementOperationsModule.css";
import "@/acs.css";

export function AcsModuleShell({ user, onBack, onLogout }: { user: User; onBack: () => void; onLogout: () => void }) {
  const [screen, setScreen] = useState<AcsScreen>("work");
  const [journeyCode, setJourneyCode] = useState<AcsJourneyCode | null>(null);
  const active = ({ work: "Mesa de Trabalho", territory: "Território e lotes", households: "Domicílios", families: "Famílias", people: "Pessoas", visits: "Visitas", missions: "Missões e agenda", referrals: "Encaminhamentos e retornos", occurrences: "Ocorrências territoriais", sync: "Sincronização offline", audit: "Pendências e auditoria", settings: "Catálogos e configurações" } as Record<AcsScreen, string>)[screen];
  const adminKind = ({ territory: "territory", households: "households", families: "families", people: "people", visits: "visits", missions: "missions", referrals: "referrals", occurrences: "occurrences" } as const)[screen as "territory" | "households" | "families" | "people" | "visits" | "missions" | "referrals" | "occurrences"];
  const navigate = (next: AcsScreen) => { setScreen(next); setJourneyCode(null); };

  return <div className="proc-operations-shell acs-shell">
    <CentralHeader user={user} onLogout={onLogout} onBack={onBack} contextArea="Saúde e Vigilância Sanitária" contextTitle="Agente Comunitário de Saúde" />
    <div className="proc-operations-body acs-operations-body">
      <AcsSidebar screen={screen} onNavigate={navigate} />
      <main className="proc-operations-main acs-main">
        <div className="acs-breadcrumb"><span>Saúde e Vigilância Sanitária</span><strong>/</strong><b>{active}</b></div>
        {journeyCode ? <AcsJourneyRunner code={journeyCode} onClose={() => setJourneyCode(null)} /> : screen === "work" ? <AcsWorkDeskPage onStartJourney={setJourneyCode} /> : adminKind ? <AcsAdminPage kind={adminKind} onStartJourney={setJourneyCode} /> : screen === "sync" ? <AcsOfflineSyncPanel /> : screen === "audit" ? <><AcsFieldDayPanel audit /><AcsAdminPage kind="audit" onStartJourney={setJourneyCode} /></> : <section className="acs-placeholder"><span className="acs-placeholder-icon"><Settings size={26} /></span><h2>{active}</h2><p>{screen === "settings" ? "As jornadas ACS-13 (atividade coletiva) e ACS-19 (insumos) permanecem bloqueadas nesta fase porque não há tabela/RPC canônica disponível. Nenhuma persistência foi simulada." : "Esta tela será alimentada pelos contratos operacionais da próxima fase, sem criar persistência simulada."}</p><button className="acs-secondary" onClick={() => navigate("work")}>Voltar à Mesa de Trabalho</button></section>}
      </main>
    </div>
  </div>;
}
