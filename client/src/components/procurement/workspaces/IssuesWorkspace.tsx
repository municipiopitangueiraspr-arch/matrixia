import { IssueResolutionFlow } from "../flows/IssueResolutionFlow";
import type { WorkspaceProps } from "./types";

export function IssuesWorkspace(props: WorkspaceProps) {
  return <IssueResolutionFlow {...props} />;
}
