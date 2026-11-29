import { ProcurementAdditivesPage, ProcurementFaqPage } from "../ProcurementComplementaryPages";
import { ProcurementRegistrationPage } from "../ProcurementRegistrationPage";
import type { WorkspaceProps } from "./types";

type Props = WorkspaceProps & { mode: "cadastro" | "aditivos" | "faq" };

export function AdminWorkspace({ mode, ...props }: Props) {
  if (mode === "cadastro") return <ProcurementRegistrationPage {...props} />;
  if (mode === "aditivos") return <ProcurementAdditivesPage {...props} />;
  return <ProcurementFaqPage />;
}
