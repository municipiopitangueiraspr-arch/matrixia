import { ProcurementMinutesModule } from "@/components/ProcurementMinutesModule";

type Props = { onBack: () => void; onLogout: () => void };

export function MinutesWorkspace({ onBack, onLogout }: Props) {
  return <ProcurementMinutesModule onBack={onBack} onLogout={onLogout} />;
}
