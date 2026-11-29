import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderWorkspaceProps } from "./types";

export function ReceiptsWorkspace(props: Omit<OrderWorkspaceProps, "initialQueue">) {
  return <ProcurementOrdersPage {...props} initialQueue="receipts" />;
}
