import { ProcurementMinutesModule } from "@/components/ProcurementMinutesModule";
import type { AtasWorkspaceData } from "@/lib/atas";

type Props = {
  onBack: () => void;
  onLogout: () => void;
  data: AtasWorkspaceData;
  onRefresh: () => Promise<void>;
  initialSearch?: string;
};

export function MinutesWorkspace({ onBack, onLogout, data, onRefresh, initialSearch }: Props) {
  return (
    <ProcurementMinutesModule
      onBack={onBack}
      onLogout={onLogout}
      data={data}
      onRefresh={onRefresh}
      initialSearch={initialSearch}
    />
  );
}
