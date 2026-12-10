import { ProcurementFaqPage } from "../ProcurementComplementaryPages";
import { MinuteRegistrationFlow } from "../flows/MinuteRegistrationFlow";
import type { WorkspaceProps } from "./types";

type Props = WorkspaceProps & { mode: "cadastro" | "faq" };

export function AdminWorkspace({
  mode,
  data,
  busy,
  onRefresh,
  onFeedback,
  onStartJourney,
}: Props) {
  if (mode === "cadastro")
    return (
      <MinuteRegistrationFlow
        data={data}
        busy={busy}
        onRefresh={onRefresh}
        onFeedback={onFeedback}
        onStartJourney={onStartJourney}
      />
    );
  return <ProcurementFaqPage />;
}
