// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReceivingAlmoxarifadoModule } from "./ReceivingAlmoxarifadoModule";

const { loadReceivingQueuePage } = vi.hoisted(() => ({ loadReceivingQueuePage: vi.fn() }));
vi.mock("@/lib/procurementScale", () => ({ loadReceivingQueuePage }));
vi.mock("@/lib/procurementJourneyServer", () => ({ cancelProcurementJourneyServer: vi.fn(), saveProcurementJourneyServer: vi.fn() }));
vi.mock("@/lib/procurementService", () => ({ supabaseProcurementService: { resolverOcorrencia: vi.fn() } }));
vi.mock("../journeys/ProcurementJourneyConsole", () => ({ ProcurementJourneyConsole: () => null }));
vi.mock("./ReceivingBackofficePage", () => ({ ReceivingBackofficePage: () => null }));
vi.mock("./ReceivingWorkspaceLayout", () => ({
  ReceivingWorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("./ReceivingDeskPage", () => ({
  ReceivingDeskPage: ({ page, onPageChange }: { page: number; onPageChange: (page: number) => void }) => (
    <button type="button" onClick={() => onPageChange(page + 1)}>Página {page} · Próxima</button>
  ),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function queuePage(page: number) {
  return {
    rows: [],
    page,
    pageSize: 100,
    total: 201,
    pageCount: 3,
    hasPrevious: page > 1,
    hasNext: page < 3,
    summary: { awaiting: 201, late: 0, partial: 0, divergences: 0, received: 0 },
  };
}

describe("carregamento paginado da mesa do Almoxarifado", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = "";
    root = null;
    loadReceivingQueuePage.mockReset();
  });

  it("consulta a página solicitada e avança com a RPC server-side", async () => {
    loadReceivingQueuePage.mockResolvedValueOnce(queuePage(1)).mockResolvedValueOnce(queuePage(2));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(<ReceivingAlmoxarifadoModule user={{ email: "operator@example.test" } as never} onBack={vi.fn()} onLogout={vi.fn()} />);
      await Promise.resolve();
    });

    expect(loadReceivingQueuePage).toHaveBeenNthCalledWith(1, { page: 1, pageSize: 100 });
    const next = container.querySelector("button");
    expect(next?.textContent).toContain("Página 1");
    await act(async () => {
      next?.click();
      await Promise.resolve();
    });

    expect(loadReceivingQueuePage).toHaveBeenNthCalledWith(2, { page: 2, pageSize: 100 });
    expect(container.textContent).toContain("Página 2");
  });
});
