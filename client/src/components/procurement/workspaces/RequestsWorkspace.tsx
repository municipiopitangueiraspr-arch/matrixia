import { RequestFlow } from "../flows/RequestFlow";
import type { WorkspaceProps } from "./types";

export function RequestsWorkspace(props: WorkspaceProps) {
  return <RequestFlow {...props} />;
}
