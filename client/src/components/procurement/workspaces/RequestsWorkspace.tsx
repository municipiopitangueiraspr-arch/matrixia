import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderWorkspaceProps } from "./types";

export function RequestsWorkspace(props: Omit<OrderWorkspaceProps, "initialQueue">) {
  return <ProcurementOrdersPage {...props} initialQueue="requests" />;
}
