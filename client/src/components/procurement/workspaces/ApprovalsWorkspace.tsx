import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderWorkspaceProps } from "./types";

export function ApprovalsWorkspace(props: Omit<OrderWorkspaceProps, "initialQueue">) {
  return <ProcurementOrdersPage {...props} initialQueue="approvals" />;
}
