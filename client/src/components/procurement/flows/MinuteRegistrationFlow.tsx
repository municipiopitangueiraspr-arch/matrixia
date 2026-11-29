import { ProcurementRegistrationPage } from "../ProcurementRegistrationPage";
import type { WorkspaceProps } from "../workspaces/types";

/** Fluxo de cadastro, importação assistida, revisão e publicação de atas. */
export function MinuteRegistrationFlow(props: WorkspaceProps) {
  return <ProcurementRegistrationPage {...props} />;
}
