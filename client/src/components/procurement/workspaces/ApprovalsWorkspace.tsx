import { ApprovalFlow } from "../flows/ApprovalFlow";
import type { WorkspaceProps } from "./types";

export function ApprovalsWorkspace(props: WorkspaceProps) {
  return <ApprovalFlow {...props} />;
}
