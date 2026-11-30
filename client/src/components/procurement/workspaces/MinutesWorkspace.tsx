import { ProcurementMinutesModule } from "@/components/ProcurementMinutesModule";
import type { AtasWorkspaceData } from "@/lib/atas";

type Props = {
  onBack: () => void;
  onLogout: () => void;
  data: AtasWorkspaceData;
  onRefresh: () => Promise<void>;
};

export function MinutesWorkspace({ onBack, onLogout, data, onRefresh }: Props) {
  return (
    <ProcurementMinutesModule
      onBack={onBack}
      onLogout={onLogout}
      data={data}
      onRefresh={onRefresh}
    />
  );
}
