// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const establishmentRows = [
  { id: "est-central", org_unit_id: "org-health", cnes: "1234567", name: "Unidade Básica Central", establishment_type: "UBS", address: { formatted: "Rua Central, 100 — Centro" }, active: true },
  { id: "est-north", org_unit_id: "org-health", cnes: null, name: "Unidade de Atendimento Norte", establishment_type: "Unidade de saúde", address: {}, active: true },
];
const teamRows = [{ id: "team-center", establishment_id: "est-central", org_unit_id: "org-health", ine: "INE-001", name: "Equipe APS Centro", team_type: "ESF", active: true }];
const orgRows = [{ id: "org-health", name: "Secretaria de Saúde e Vigilância Sanitária", unit_type: "SECRETARIA", is_active: true }];
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const rows = table === "health_establishments" ? establishmentRows : table === "health_teams" ? teamRows : table === "municipalities" ? [{ id: "municipality-test" }] : orgRows;
      const result = { data: rows, error: null };
      const builder: Record<string, unknown> = {};
      builder.select = () => builder; builder.order = () => builder; builder.limit = () => builder;
      builder.insert = () => builder; builder.update = () => builder; builder.eq = () => builder; builder.single = () => Promise.resolve(result); builder.maybeSingle = () => Promise.resolve({ data: { id: "municipality-test" }, error: null });
      builder.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
      return builder;
    },
  },
}));
import { TerritoryModule } from "@/components/HealthTerritoryModule";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const roots: Array<{ root: Root; container: HTMLDivElement }> = [];
const user = { id: "territory-user-test", email: "saude@example.invalid", user_metadata: { full_name: "Usuário de Saúde" } } as never;

async function renderTerritory() {
  const container = document.createElement("div"); document.body.appendChild(container); const root = createRoot(container); roots.push({ root, container });
  await act(async () => { root.render(<TerritoryModule user={user} onBack={() => undefined} onLogout={() => undefined} />); await Promise.resolve(); await Promise.resolve(); });
  return container;
}
function click(container: HTMLElement, selector: string) { const button = container.querySelector<HTMLButtonElement>(selector); if (!button) throw new Error(`Botão não encontrado: ${selector}`); act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); return button; }
afterEach(() => { while (roots.length) { const mounted = roots.pop()!; act(() => mounted.root.unmount()); mounted.container.remove(); } });

describe("Território da Saúde — navegação MatrixIA", () => {
  it("usa o cabeçalho compartilhado e lista as sete seções", async () => { const container = await renderTerritory(); expect(container.querySelector(".central-header-context")?.textContent).toContain("Território, Unidades e Equipes"); expect([...container.querySelectorAll<HTMLButtonElement>(".territory-sidebar > button")].map((item) => item.getAttribute("aria-label"))).toEqual(["Mesa de Trabalho", "Mapa territorial", "Unidades", "Equipes", "Profissionais", "Áreas de atuação", "Catálogos"]); });
  it("mantém a navegação no trilho compacto e seleciona as seções", async () => { const container = await renderTerritory(); expect(container.querySelector(".territory-sidebar-toggle")).toBeNull(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Unidades"); expect(container.querySelectorAll(".territory-sidebar > button")).toHaveLength(7); });
  it("exibe a Mesa de Trabalho como área reservada", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Mesa de Trabalho"]'); expect(container.textContent).toContain("As jornadas e atividades serão incluídas quando esta área for implementada."); });
  it("carrega unidades do Supabase com mapa e edição", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-shared-map")).not.toBeNull(); expect(container.textContent).toContain("Unidade Básica Central"); expect(container.textContent).toContain("Unidade de Atendimento Norte"); click(container, 'button[aria-label="Editar Unidade de Atendimento Norte"]'); expect(container.textContent).toContain("Editar unidade"); expect(container.textContent).toContain("Confirmação antes de gravar"); });
  it("exige estabelecimento responsável ao iniciar uma equipe", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Nova equipe"]'); expect(container.querySelector(".territory-entity-form")).not.toBeNull(); expect(container.querySelector('select[required]')).not.toBeNull(); expect(container.textContent).toContain("Confirmar equipe"); });
});
