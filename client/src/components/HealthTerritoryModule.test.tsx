// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { TerritoryModule } from "@/components/HealthTerritoryModule";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Array<{ root: Root; container: HTMLDivElement }> = [];
const user = {
  id: "territory-user-test",
  email: "saude@example.invalid",
  user_metadata: { full_name: "Usuário de Saúde" },
} as never;

function renderTerritory() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  act(() => root.render(<TerritoryModule user={user} onBack={() => undefined} onLogout={() => undefined} />));
  return container;
}

function click(container: HTMLElement, selector: string) {
  const button = container.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`Botão não encontrado: ${selector}`);
  act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  return button;
}

afterEach(() => {
  while (roots.length) {
    const mounted = roots.pop()!;
    act(() => mounted.root.unmount());
    mounted.container.remove();
  }
});

describe("Território da Saúde — navegação MatrixIA", () => {
  it("usa o cabeçalho compartilhado e lista a Mesa de Trabalho e todas as seções anteriores", () => {
    const container = renderTerritory();
    expect(container.querySelector(".central-header-context")?.textContent).toContain("Território, Unidades e Equipes");
    const sidebar = container.querySelector(".territory-sidebar");
    expect(sidebar?.getAttribute("role")).toBe("navigation");
    expect(sidebar?.getAttribute("aria-label")).toBe("Navegação do módulo territorial");
    expect(sidebar?.classList.contains("proc-sidebar")).toBe(true);
    const items = [...container.querySelectorAll<HTMLButtonElement>(".territory-sidebar > button")];
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Mesa de Trabalho", "Mapa territorial", "Unidades", "Equipes", "Profissionais", "Áreas de atuação", "Catálogos",
    ]);
    expect(items[0].textContent).toContain("Em preparação");
    expect(items[1].getAttribute("aria-current")).toBe("page");
  });

  it("mantém a navegação no trilho compacto compartilhado e seleciona as seções", () => {
    const container = renderTerritory();
    expect(container.querySelector(".territory-sidebar-toggle")).toBeNull();

    click(container, '.territory-sidebar > button[aria-label="Unidades"]');
    expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Unidades");
    expect(container.querySelector('.territory-sidebar > button[aria-label="Unidades"]')?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelectorAll(".territory-sidebar > button")).toHaveLength(7);
  });

  it("exibe a Mesa de Trabalho como área reservada, sem alegar funções ainda não implementadas", () => {
    const container = renderTerritory();
    click(container, '.territory-sidebar > button[aria-label="Mesa de Trabalho"]');
    expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Mesa de Trabalho");
    expect(container.textContent).toContain("As jornadas e atividades serão incluídas quando esta área for implementada.");
    expect(container.querySelector('.territory-sidebar > button[aria-label="Mesa de Trabalho"]')?.getAttribute("aria-current")).toBe("page");
  });
});
