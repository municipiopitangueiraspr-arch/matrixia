import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderFlowProps } from "./types";

/** Entrada do fluxo de solicitação: rascunhos, correções e envio para análise. */
export function RequestFlow(props: OrderFlowProps) {
  return <ProcurementOrdersPage {...props} initialQueue="requests" />;
}
