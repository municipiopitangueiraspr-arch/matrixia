import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { WorkspaceProps } from "./types";

type Props = WorkspaceProps & {
  initialQueue?: "all" | "requests" | "approvals" | "receipts";
};

export function RequestsWorkspace({ initialQueue = "requests", ...props }: Props) {
  return <ProcurementOrdersPage {...props} initialQueue={initialQueue} />;
}
