import type { AtasWorkspaceData } from "@/lib/atas";

export type WorkspaceProps = {
  data: AtasWorkspaceData;
  busy: boolean;
  onRefresh: () => void;
  onFeedback: (message: string, error?: boolean) => void;
};

export type OrderWorkspaceProps = WorkspaceProps & {
  initialQueue: "all" | "requests" | "approvals" | "receipts";
};
