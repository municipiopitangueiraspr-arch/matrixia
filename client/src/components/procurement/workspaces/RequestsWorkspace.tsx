import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { WorkspaceProps } from "./types";

type Props = WorkspaceProps & {
  initialSearch?: string;
  initialSupplier?: string;
  initialQueue?: "all" | "requests" | "approvals" | "receipts";
};

export function RequestsWorkspace({ initialQueue = "requests", ...props }: Props) {
  return <ProcurementOrdersPage {...props} initialQueue={initialQueue} />;
}
