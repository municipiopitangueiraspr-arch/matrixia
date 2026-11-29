import { ProcurementReportsPage } from "../ProcurementReportsPage";
import type { AtasWorkspaceData } from "@/lib/atas";

type Props = { data: AtasWorkspaceData };

export function ReportsWorkspace({ data }: Props) {
  return <ProcurementReportsPage data={data} />;
}
