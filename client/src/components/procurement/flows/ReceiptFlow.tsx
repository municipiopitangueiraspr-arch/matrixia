import { ProcurementOrdersPage } from "../ProcurementOrdersPage";
import type { OrderFlowProps } from "./types";

/** Entrada do fluxo de recebimento: entregas, divergências, consumo e encerramento. */
export function ReceiptFlow(props: OrderFlowProps) {
  return <ProcurementOrdersPage {...props} initialQueue="receipts" />;
}
