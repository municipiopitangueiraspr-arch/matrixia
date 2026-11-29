import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderFlowProps } from "./types";

/** Entrada do fluxo de aprovação: análise, aprovação, rejeição e devolução. */
export function ApprovalFlow(props: OrderFlowProps) {
  return <ProcurementOrdersPage {...props} initialQueue="approvals" />;
}
