// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildReceivingOperationalCenter } from "./receivingOperationalCenter";
import { ReceivingDeskPage } from "./ReceivingDeskPage";

vi.mock("./ReceivingOrderLookup", () => ({ ReceivingOrderLookup: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const center = buildReceivingOperationalCenter([], {
  awaiting: 201,
  late: 0,
  partial: 0,
  divergences: 0,
  received: 0,
}, "2026-12-25T12:00:00.000Z");

describe("paginação da mesa de recebimento", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = "";
    root = null;
  });

  it("mostra posição e total e solicita a página anterior ou seguinte", () => {
    const onPageChange = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<ReceivingDeskPage
      center={center}
      busy={false}
      page={2}
      pageCount={3}
      total={201}
      onPageChange={onPageChange}
      notice=""
      error=""
      onRefresh={vi.fn()}
      onStartReceipt={vi.fn()}
      onNavigate={vi.fn()}
    />));

    expect(container.textContent).toContain("Mostrando 0 de 201 pedido(s) · Página 2 de 3");
    const buttons = Array.from(container.querySelectorAll("button"));
    const previous = buttons.find(button => button.textContent?.trim() === "Anterior");
    const next = buttons.find(button => button.textContent?.trim() === "Próxima");
    expect(previous).toBeTruthy();
    expect(next).toBeTruthy();
    act(() => previous?.click());
    act(() => next?.click());
    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
  });

  it("desabilita navegação durante carga e nas extremidades", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root?.render(<ReceivingDeskPage
      center={center}
      busy
      page={1}
      pageCount={2}
      total={101}
      onPageChange={vi.fn()}
      notice=""
      error=""
      onRefresh={vi.fn()}
      onStartReceipt={vi.fn()}
      onNavigate={vi.fn()}
    />));

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.find(button => button.textContent?.trim() === "Anterior")?.disabled).toBe(true);
    expect(buttons.find(button => button.textContent?.trim() === "Próxima")?.disabled).toBe(true);
  });
});
