import { ReceiptFlow } from "../flows/ReceiptFlow";
import type { WorkspaceProps } from "./types";

export function ReceiptsWorkspace(props: WorkspaceProps) {
  return <ReceiptFlow {...props} />;
}
