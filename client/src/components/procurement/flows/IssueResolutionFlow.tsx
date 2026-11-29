import { ProcurementIssuesPage } from "../ProcurementIssuesPage";
import type { WorkspaceProps } from "../workspaces/types";

/** Fluxo de atribuição, resolução e auditoria de ocorrências bloqueantes. */
export function IssueResolutionFlow(props: WorkspaceProps) {
  return <ProcurementIssuesPage {...props} />;
}
