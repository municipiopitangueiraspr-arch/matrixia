import { ProcurementFaqPage } from "../ProcurementComplementaryPages";
import { MinuteRegistrationFlow } from "../flows/MinuteRegistrationFlow";
import type { WorkspaceProps } from "./types";

type Props = WorkspaceProps & { mode: "cadastro" | "faq" };

export function AdminWorkspace({ mode, ...props }: Props) {
  if (mode === "cadastro") return <MinuteRegistrationFlow {...props} />;
  return <ProcurementFaqPage />;
}
