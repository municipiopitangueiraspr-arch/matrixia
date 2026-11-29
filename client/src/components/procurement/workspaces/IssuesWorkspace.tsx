import { ProcurementIssuesPage } from "../ProcurementIssuesPage";
import type { WorkspaceProps } from "./types";

export function IssuesWorkspace(props: WorkspaceProps) {
  return <ProcurementIssuesPage {...props} />;
}
