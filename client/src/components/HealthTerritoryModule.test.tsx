// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const establishmentRows = [
  { id: "est-central", org_unit_id: "org-health", cnes: "1234567", name: "Unidade Básica Central", establishment_type: "UBS", address: { formatted: "Rua Central, 100 — Centro" }, active: true },
  { id: "est-north", org_unit_id: "org-health", cnes: null, name: "Unidade de Atendimento Norte", establishment_type: "Unidade de saúde", address: {}, active: true },
];
const teamRows = [{ id: "team-center", establishment_id: "est-central", org_unit_id: "org-health", ine: "INE-001", name: "Equipe APS Centro", team_type: "ESF", active: true }];
const microareaRows: Array<Record<string, unknown>> = [];
const mapLotRows: Array<Record<string, unknown>> = [];
const zoneRows: Array<Record<string, unknown>> = [];
const orgRows = [{ id: "org-health", name: "Secretaria de Saúde e Vigilância Sanitária", unit_type: "SECRETARIA", is_active: true }];
const roleRows = [{ id: "ACS", label: "Agente Comunitário de Saúde", is_active: true }];
const userRows = [{ id: 21, nome: "Renan Ricardo", email: "ti@pitangueiras.pr.gov.br", ativo: true }];
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const rows = table === "health_establishments" ? establishmentRows : table === "health_teams" ? teamRows : table === "health_microareas" ? microareaRows : table === "census_territory_map_lots" ? mapLotRows : table === "census_zones" ? zoneRows : table === "municipalities" ? [{ id: "municipality-test" }] : table === "health_professionals" || table === "health_professional_assignments" ? [] : table === "municipal_roles" ? roleRows : table === "usuarios" ? userRows : orgRows;
      const result = { data: rows, error: null };
      const builder: Record<string, unknown> = {};
      builder.select = () => builder; builder.order = () => builder; builder.limit = () => builder; builder.range = () => builder;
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
  await act(async () => { root.render(<TerritoryModule user={user} onBack={() => undefined} onLogout={() => undefined} />); await new Promise((resolve) => setTimeout(resolve, 0)); });
  return container;
}
function click(container: HTMLElement, selector: string) { const button = container.querySelector<HTMLElement>(selector); if (!button) throw new Error(`Elemento não encontrado: ${selector}`); act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); return button; }
function change(container: HTMLElement, selector: string, value: string) { const control = container.querySelector<HTMLSelectElement>(selector); if (!control) throw new Error(`Filtro não encontrado: ${selector}`); act(() => { control.value = value; control.dispatchEvent(new Event("change", { bubbles: true })); }); }
afterEach(() => { while (roots.length) { const mounted = roots.pop()!; act(() => mounted.root.unmount()); mounted.container.remove(); } microareaRows.splice(0); mapLotRows.splice(0); zoneRows.splice(0); });

describe("Território da Saúde — navegação MatrixIA", () => {
  it("desenha lotes publicados e relaciona microáreas pela chave oficial da zona", async () => {
    microareaRows.push({ id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true });
    zoneRows.push({ id: "zone-center", microarea_id: "microarea-center" });
    mapLotRows.push({ id: "lot-center", import_id: "published-map", zone_id: "zone-center", is_valid: true, geometry: [[0, 0], [12, 0], [12, 8], [0, 8]] });
    const container = await renderTerritory();
    const lot = container.querySelector<SVGPolygonElement>('polygon[data-lot-id="lot-center"]');
    expect(lot).not.toBeNull();
    expect(lot?.getAttribute("data-microarea-id")).toBe("microarea-center");
    expect(lot?.getAttribute("role")).toBe("button");
    expect(lot?.getAttribute("tabindex")).toBe("0");
    act(() => lot?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(lot?.classList.contains("is-selected")).toBe(true);
    click(container, 'polygon[data-lot-id="lot-center"]');
    expect(container.textContent).toContain("M-01 · Centro");
    expect(container.textContent).toContain("125");
    expect(container.textContent).toContain("Equipe APS Centro");
    expect(container.textContent).toContain("Ativa");
    click(container, 'button[aria-label="Abrir equipe responsável Equipe APS Centro"]');
    expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Equipes");
    expect(container.textContent).toContain("Editar equipe");
    expect(container.textContent).toContain("Equipe APS Centro");
  });
  it("filtra lotes e microáreas por equipe e situação, incluindo inativas", async () => {
    microareaRows.push(
      { id: "microarea-active", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true },
      { id: "microarea-inactive", team_id: "team-center", code: "M-02", name: "Norte", population_reference: 80, active: false },
    );
    zoneRows.push({ id: "zone-active", microarea_id: "microarea-active" }, { id: "zone-inactive", microarea_id: "microarea-inactive" });
    mapLotRows.push(
      { id: "lot-active", import_id: "published-map", zone_id: "zone-active", is_valid: true, geometry: [[0, 0], [5, 0], [5, 5], [0, 5]] },
      { id: "lot-inactive", import_id: "published-map", zone_id: "zone-inactive", is_valid: true, geometry: [[6, 0], [11, 0], [11, 5], [6, 5]] },
    );
    const container = await renderTerritory();
    expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(2);
    change(container, 'select[aria-label="Filtrar situação das microáreas"]', "inactive");
    expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(1);
    expect(container.querySelector('polygon[data-lot-id="lot-inactive"]')).not.toBeNull();
    expect(container.querySelector('polygon[data-lot-id="lot-active"]')).toBeNull();
    change(container, 'select[aria-label="Filtrar por equipe"]', "team-center");
    expect(container.textContent).toContain("M-02 · Norte");
  });
  it("usa o cabeçalho compartilhado e lista as sete seções", async () => { const container = await renderTerritory(); expect(container.querySelector(".central-header-context")?.textContent).toContain("Território, Unidades e Equipes"); expect([...container.querySelectorAll<HTMLButtonElement>(".territory-sidebar > button")].map((item) => item.getAttribute("aria-label"))).toEqual(["Mesa de Trabalho", "Mapa territorial", "Unidades", "Equipes", "Profissionais", "Áreas de atuação", "Catálogos"]); });
  it("mantém a navegação no trilho compacto e seleciona as seções", async () => { const container = await renderTerritory(); expect(container.querySelector(".territory-sidebar-toggle")).toBeNull(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Unidades"); expect(container.querySelectorAll(".territory-sidebar > button")).toHaveLength(7); });
  it("exibe a Mesa de Trabalho como área reservada", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Mesa de Trabalho"]'); expect(container.textContent).toContain("As jornadas e atividades serão incluídas quando esta área for implementada."); });
  it("carrega unidades do Supabase com mapa e edição", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-shared-map")).not.toBeNull(); expect(container.textContent).toContain("Unidade Básica Central"); expect(container.textContent).toContain("Unidade de Atendimento Norte"); click(container, 'button[aria-label="Editar Unidade de Atendimento Norte"]'); expect(container.textContent).toContain("Editar unidade"); expect(container.textContent).toContain("Confirmação antes de gravar"); });
  it("exige estabelecimento responsável ao iniciar uma equipe", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Nova equipe"]'); expect(container.querySelector(".territory-entity-form")).not.toBeNull(); expect(container.querySelector('select[required]')).not.toBeNull(); expect(container.textContent).toContain("Confirmar equipe"); });
  it("orienta o cadastro do profissional antes do vínculo", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Editar Equipe APS Centro"]'); expect(container.textContent).toContain("Integrantes da equipe"); expect(container.textContent).toContain("Nenhum profissional ativo está cadastrado neste município."); expect(container.textContent).toContain("Remover integrante preserva o histórico do vínculo"); });
  it("exibe o estado vazio das microáreas ativas", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Editar Equipe APS Centro"]'); expect(container.textContent).toContain("Microáreas da equipe"); expect(container.textContent).toContain("Nenhuma microárea ativa foi cadastrada neste município."); expect(container.querySelector('select[aria-label="Selecionar microárea"]')).not.toBeNull(); });
  it("abre o cadastro de profissional com identidade municipal obrigatória", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Profissionais"]'); expect(container.textContent).toContain("Diretório oficial de profissionais de Saúde"); click(container, 'button[aria-label="Novo profissional"]'); expect(container.textContent).toContain("Novo profissional"); expect(container.querySelector('select[aria-label="Selecionar conta municipal"]')).not.toBeNull(); expect(container.textContent).toContain("Confirmar profissional"); });
});
