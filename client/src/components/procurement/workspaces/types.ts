import type { AtasWorkspaceData } from "@/lib/atas";
import type {
  ProcurementJourneyData,
  ProcurementJourneyIds,
  ProcurementJourneyType,
} from "@/lib/procurementJourney";

export type StartJourney = (
  type: ProcurementJourneyType,
  ids?: ProcurementJourneyIds,
  data?: ProcurementJourneyData
) => void;

export type WorkspaceProps = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
  onStartJourney: StartJourney;
  onOpenReceipts?: () => void;
};

export type OrderWorkspaceProps = WorkspaceProps & {
  initialQueue: "all" | "requests" | "approvals" | "receipts";
};
