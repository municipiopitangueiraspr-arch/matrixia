// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReceivingSidebar } from "./ReceivingSidebar";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("sidebar de recebimento e almoxarifado", () => {
  let root: Root | null = null;
  let container: HTMLDivElement;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = "";
    root = null;
  });

  function render(screen: "mesa" | "conferencias" | "pendencias" | "historico" | "consultas" = "mesa") {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const onNavigate = vi.fn();
    const onBack = vi.fn();
    const onRefresh = vi.fn();
    act(() => {
      root?.render(<ReceivingSidebar screen={screen} onNavigate={onNavigate} />);
    });
    return { onNavigate, onBack, onRefresh };
  }

  it("apresenta Mesa de Trabalho como primeira opção ativa", () => {
    render();
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons[0]?.textContent).toContain("Mesa de trabalho");
    expect(buttons[0]?.className).toContain("is-active");
  });

  it("navega para histórico e mantém rótulos das retaguardas", () => {
    const { onNavigate } = render();
    const history = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Histórico de recebimentos"));
    act(() => history?.click());
    expect(onNavigate).toHaveBeenCalledWith("historico");
    expect(container.textContent).toContain("Pendências e divergências");
    expect(container.textContent).toContain("Consultar pedidos");
  });

  it("mantém a navegação acessível e marca a tela corrente", () => {
    render("historico");
    const history = container.querySelector<HTMLButtonElement>('button[aria-label="Histórico de recebimentos"]');
    expect(history?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelector('aside.library-sidebar')).not.toBeNull();
  });
});
