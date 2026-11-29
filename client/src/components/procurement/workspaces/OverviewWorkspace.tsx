import { ProcurementCentralOverview } from "../ProcurementCentralOverview";
import type { AtasWorkspaceData } from "@/lib/atas";

type Props = { data: AtasWorkspaceData; onNavigate: (screen: string) => void; onRefresh: () => void };

export function OverviewWorkspace({ data, onNavigate, onRefresh }: Props) {
  return <ProcurementCentralOverview data={data} onNavigate={onNavigate as never} onRefresh={onRefresh} />;
}
