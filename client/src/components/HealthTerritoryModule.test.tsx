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
const auditRows: Array<Record<string, unknown>> = [];
const auditQueries: Array<{ table: string; filters: Array<[string, unknown]>; range: [number, number] | null; columns: string }> = [];
const orgRows = [{ id: "org-health", name: "Secretaria de Saúde e Vigilância Sanitária", unit_type: "SECRETARIA", is_active: true }];
const roleRows = [{ id: "ACS", label: "Agente Comunitário de Saúde", is_active: true }];
const userRows = [{ id: 21, nome: "Renan Ricardo", email: "ti@pitangueiras.pr.gov.br", ativo: true }];
const updateCalls: Array<{ table: string; payload: unknown; filters: Array<[string, unknown]> }> = [];
const insertCalls: Array<{ table: string; payload: unknown }> = [];
const rpcCalls: string[] = [];
let clinicalManager=true;
let updateError: { message: string } | null = null;
let auditError: { message: string } | null = null;
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: (name: string) => { rpcCalls.push(name); return Promise.resolve({ data: name === "health_governance_can_manage_clinical" ? clinicalManager : name === "health_current_municipality_id" ? "municipality-test" : name === "health_assignable_users" ? userRows : name === "municipal_governance_scoped_task_context" ? {module_id:"census",catalog:[],assignments:[]} : name === "health_territory_workdesk_summary" ? { metrics: { activeUnits: { available: true, count: 2 }, unitsWithoutTeams: { available: true, count: 0 }, activeTeams: { available: true, count: 1 }, teamsWithoutProfessionals: { available: false, count: null }, activeProfessionals: { available: true, count: 0 }, professionalsWithoutTeams: { available: true, count: 0 }, activeMicroareas: { available: true, count: 0 }, microareasWithoutTeams: { available: false, count: null }, expiredAssignments: { available: false, count: null }, criticalIssues: { available: false, count: null }, recentTransfers: { available: true, count: 0 } } } : { types: [], items: [], page: 0, pageSize: 50, total: 0, hasNext: false }, error: null }); },
    from: (table: string) => {
      const rows = table === "health_establishments" ? establishmentRows : table === "health_teams" ? teamRows : table === "health_microareas" ? microareaRows : table === "census_territory_map_lots" ? mapLotRows : table === "census_zones" ? zoneRows : table === "municipal_audit_events" ? auditRows : table === "municipalities" ? [{ id: "municipality-test" }] : table === "health_professionals" || table === "health_professional_assignments" ? [] : table === "municipal_roles" ? roleRows : table === "usuarios" ? userRows : orgRows;
      const builder: Record<string, unknown> = {};
      let activeUpdate: { table: string; payload: unknown; filters: Array<[string, unknown]> } | null = null;
      let activeInsert: { table: string; payload: Record<string, unknown> } | null = null;
      let activeQuery: (typeof auditQueries)[number] | null = null;
      builder.select = (columns?: string) => { if (table === "municipal_audit_events") { activeQuery = { table, filters: [], range: null, columns: columns || "" }; auditQueries.push(activeQuery); } return builder; };
      builder.order = () => builder; builder.limit = () => builder; builder.range = (start: number, end: number) => { if (activeQuery) activeQuery.range = [start, end]; return builder; };
      builder.insert = (payload: Record<string, unknown>) => { activeInsert = { table, payload }; insertCalls.push(activeInsert); if (table === "health_microareas") microareaRows.push({ ...payload, id: "microarea-created" }); return builder; };
      builder.update = (payload: unknown) => { activeUpdate = { table, payload, filters: [] }; updateCalls.push(activeUpdate); return builder; };
      builder.eq = (column: string, value: unknown) => { if (activeUpdate) activeUpdate.filters.push([column, value]); else activeQuery?.filters.push([column, value]); return builder; };
      builder.gte = (column: string, value: unknown) => { activeQuery?.filters.push([column, value]); return builder; };
      builder.lt = (column: string, value: unknown) => { activeQuery?.filters.push([column, value]); return builder; };
      builder.is = (column: string, value: unknown) => { activeUpdate?.filters.push([column, value]); return builder; };
      builder.single = () => {
        if (activeUpdate && table === "health_microareas") {
          const idFilter = activeUpdate.filters.find(([column]) => column === "id")?.[1];
          const row = microareaRows.find((item) => String(item.id) === String(idFilter));
          if (row) Object.assign(row, activeUpdate.payload);
        }
        return Promise.resolve({ data: activeInsert ? { ...activeInsert.payload, id: "microarea-created" } : rows, error: null });
      };
      builder.maybeSingle = () => Promise.resolve(activeUpdate ? { data: updateError ? null : { id: "microarea-updated" }, error: updateError } : { data: { id: "municipality-test" }, error: null });
      builder.then = (resolve: (value: { data: Array<Record<string, unknown>>; error: { message: string } | null; count: number | null }) => unknown) => {
        let selectedRows = rows;
        activeQuery?.filters.forEach(([column, value]) => { selectedRows = selectedRows.filter((row) => String(row[column] ?? "") === String(value ?? "")); });
        const total = selectedRows.length;
        if (activeQuery?.range) selectedRows = selectedRows.slice(activeQuery.range[0], activeQuery.range[1] + 1);
        return Promise.resolve({ data: selectedRows, error: table === "municipal_audit_events" ? auditError : null, count: table === "municipal_audit_events" ? total : null }).then(resolve);
      };
      return builder;
    },
  },
}));
import { DialogProvider } from "@/contexts/DialogContext";
import { TerritoryModule, municipalHealthDate } from "@/components/HealthTerritoryModule";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const roots: Array<{ root: Root; container: HTMLDivElement }> = [];
const user = { id: "territory-user-test", email: "saude@example.invalid", user_metadata: { full_name: "Usuário de Saúde" } } as never;

async function renderTerritory() {
  const container = document.createElement("div"); document.body.appendChild(container); const root = createRoot(container); roots.push({ root, container });
  await act(async () => { root.render(<DialogProvider><TerritoryModule user={user} onBack={() => undefined} onLogout={() => undefined} /></DialogProvider>); await new Promise((resolve) => setTimeout(resolve, 0)); });
  return container;
}
function click(container: HTMLElement, selector: string) { const button = container.querySelector<HTMLElement>(selector); if (!button) throw new Error(`Elemento não encontrado: ${selector}`); act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); return button; }
function change(container: HTMLElement, selector: string, value: string) { const control = container.querySelector<HTMLSelectElement>(selector); if (!control) throw new Error(`Filtro não encontrado: ${selector}`); act(() => { control.value = value; control.dispatchEvent(new Event("change", { bubbles: true })); }); }
function inputValue(container: HTMLElement, selector: string, value: string) { const control = container.querySelector<HTMLInputElement>(selector); if (!control) throw new Error(`Campo não encontrado: ${selector}`); act(() => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set; setter?.call(control, value); control.dispatchEvent(new Event("input", { bubbles: true })); }); }
function clickText(container: HTMLElement, text: string) { const button = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(text)); if (!button) throw new Error(`Botão não encontrado: ${text}`); act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); return button; }
async function clickAndFlush(container: HTMLElement, selector: string) { const button = container.querySelector<HTMLElement>(selector); if (!button) throw new Error(`Elemento não encontrado: ${selector}`); await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); }); }
async function clickTextAndFlush(container: HTMLElement, text: string) { const button = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(text)); if (!button) throw new Error(`Botão não encontrado: ${text}`); await act(async () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); }); }
afterEach(() => { while (roots.length) { const mounted = roots.pop()!; act(() => mounted.root.unmount()); mounted.container.remove(); } microareaRows.splice(0); mapLotRows.splice(0); zoneRows.splice(0); auditRows.splice(0); auditQueries.splice(0); teamRows.splice(1); updateCalls.splice(0); insertCalls.splice(0); rpcCalls.splice(0); updateError = null; auditError = null; });

describe("Território da Saúde — navegação MatrixIA", () => {
  it("consulta somente contas vinculáveis pelo RPC municipal e respeita a data local", async () => {
    await renderTerritory();
    expect(rpcCalls).toContain("health_assignable_users");
    expect(municipalHealthDate(new Date("2026-12-24T01:30:00Z"))).toBe("2026-12-23");
  });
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
  it("bloqueia o vínculo de lote sem zona oficial sem chamar a RPC", async () => {
    microareaRows.push({ id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true });
    mapLotRows.push({ id: "lot-unzoned", import_id: "published-map", zone_id: null, is_valid: true, geometry: [[0, 0], [12, 0], [12, 8], [0, 8]] });
    const container = await renderTerritory();
    await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]');
    click(container, ".territory-microarea-list button");
    click(container, 'polygon[data-lot-id="lot-unzoned"]');
    const alert = container.querySelector<HTMLElement>(".territory-inline-error[role=alert]");
    expect(alert?.textContent).toContain("zona cartográfica oficial");
    expect(alert?.textContent).toContain("lot.zone_id → census_zones.id → census_zones.microarea_id");
    expect(alert?.textContent).toContain("Nada foi gravado");
    expect(rpcCalls).not.toContain("health_territory_assign_zones_to_microarea");
    expect(zoneRows).toHaveLength(0);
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
  it("pesquisa e filtra microáreas por unidade, equipe e situação", async () => {
    teamRows.push({ id: "team-north", establishment_id: "est-north", org_unit_id: "org-health", ine: "INE-002", name: "Equipe APS Norte", team_type: "ESF", active: true });
    microareaRows.push(
      { id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true },
      { id: "microarea-north", team_id: "team-north", code: "M-02", name: "Norte", population_reference: 80, active: false },
    );
    zoneRows.push({ id: "zone-center", microarea_id: "microarea-center" }, { id: "zone-north", microarea_id: "microarea-north" });
    mapLotRows.push(
      { id: "lot-center", import_id: "published-map", zone_id: "zone-center", is_valid: true, geometry: [[0, 0], [5, 0], [5, 5], [0, 5]] },
      { id: "lot-north", import_id: "published-map", zone_id: "zone-north", is_valid: true, geometry: [[6, 0], [11, 0], [11, 5], [6, 5]] },
    );
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]');
    const list = () => container.querySelector(".territory-microarea-list")?.textContent || "";
    expect(container.querySelectorAll(".territory-microarea-list li")).toHaveLength(2); expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(2);
    inputValue(container, 'input[aria-label="Buscar microárea"]', "Norte"); expect(list()).toContain("M-02"); expect(list()).not.toContain("M-01"); expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(1); expect(container.querySelector('polygon[data-lot-id="lot-north"]')).not.toBeNull();
    inputValue(container, 'input[aria-label="Buscar microárea"]', ""); change(container, 'select[aria-label="Filtrar por unidade"]', "est-north"); expect(list()).toContain("M-02"); expect(list()).not.toContain("M-01"); expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(1);
    change(container, 'select[aria-label="Filtrar por unidade"]', "all"); change(container, 'select[aria-label="Filtrar situação das microáreas"]', "inactive"); expect(list()).toContain("M-02"); expect(list()).not.toContain("M-01"); expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(1);
    change(container, 'select[aria-label="Filtrar situação das microáreas"]', "all"); change(container, 'select[aria-label="Filtrar por equipe"]', "team-center"); expect(list()).toContain("M-01"); expect(list()).not.toContain("M-02"); expect(container.querySelectorAll("polygon[data-lot-id]")).toHaveLength(1); expect(container.querySelector('polygon[data-lot-id="lot-center"]')).not.toBeNull();
  });
  it("revisa transferência, permite cancelar e grava somente após confirmação explícita", async () => {
    teamRows.push({ id: "team-north", establishment_id: "est-north", org_unit_id: "org-health", ine: "INE-002", name: "Equipe APS Norte", team_type: "ESF", active: true });
    microareaRows.push({ id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]'); click(container, ".territory-microarea-list button");
    change(container, 'select[aria-label="Equipe de destino"]', "team-north"); clickText(container, "Revisar transferência");
    expect(container.querySelector('[aria-label="Revisão do vínculo da microárea"]')?.textContent).toContain("Unidade Básica Central");
    expect(container.querySelector('[aria-label="Revisão do vínculo da microárea"]')?.textContent).toContain("Unidade de Atendimento Norte"); expect(updateCalls).toHaveLength(0);
    clickText(container, "Voltar para ajustar"); expect(updateCalls).toHaveLength(0);
    clickText(container, "Revisar transferência"); await clickTextAndFlush(container, "Confirmar transferência");
    expect(updateCalls).toHaveLength(1); expect(updateCalls[0].table).toBe("health_microareas"); expect(updateCalls[0].payload).toEqual({ team_id: "team-north" }); expect(updateCalls[0].filters).toContainEqual(["id", "microarea-center"]); expect(updateCalls[0].filters).toContainEqual(["team_id", "team-center"]); expect(container.textContent).toContain("Transferência confirmada e registrada."); expect(container.querySelector(".territory-microarea-details")?.textContent).toContain("Equipe APS Norte"); expect(container.querySelector(".territory-microarea-details")?.textContent).toContain("Unidade de Atendimento Norte");
  });
  it("vincula uma microárea sem equipe após revisar e preserva o estado se o backend negar a autorização", async () => {
    teamRows.push({ id: "team-north", establishment_id: "est-north", org_unit_id: "org-health", ine: "INE-002", name: "Equipe APS Norte", team_type: "ESF", active: true });
    microareaRows.push({ id: "microarea-unassigned", team_id: null, code: "M-03", name: "Leste", population_reference: null, active: true });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]'); click(container, ".territory-microarea-list button");
    change(container, 'select[aria-label="Equipe de destino"]', "team-north"); clickText(container, "Revisar vínculo"); expect(container.querySelector('[aria-label="Revisão do vínculo da microárea"]')?.textContent).toContain("Sem equipe");
    updateError = { message: "new row violates row-level security policy" }; await clickTextAndFlush(container, "Confirmar vínculo");
    expect(updateCalls).toHaveLength(1); expect(updateCalls[0].filters).toContainEqual(["team_id", null]); expect(container.textContent).toContain("new row violates row-level security policy"); expect(container.querySelector(".territory-area-success")).toBeNull();
  });
  it("captura coordenadas da seleção poligonal antes da atualização de estado", async () => {
    microareaRows.push({ id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true });
    mapLotRows.push({ id: "lot-select", import_id: "published-map", zone_id: null, is_valid: true, geometry: [[0, 0], [12, 0], [12, 8], [0, 8]] });
    const container = await renderTerritory();
    await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]');
    click(container, ".territory-microarea-list button");
    await clickTextAndFlush(container, "Desenhar seleção");
    const svg = container.querySelector<SVGSVGElement>(".territory-functional-map-svg")!;
    const lot = container.querySelector<SVGPolygonElement>('polygon[data-lot-id="lot-select"]')!;
    const bounds = { left: 10, top: 20, width: 100, height: 100 } as DOMRect;
    Object.defineProperty(svg, "getBoundingClientRect", { configurable: true, value: () => bounds });
    Object.defineProperty(lot, "getBoundingClientRect", { configurable: true, value: () => bounds });
    const dispatchMapClick = (target: SVGElement, clientX: number, clientY: number) => act(() => {
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }));
    });
    dispatchMapClick(lot, 40, 50);
    dispatchMapClick(svg, 70, 60);
    const points = [...container.querySelectorAll<SVGCircleElement>(".territory-selection-point")];
    expect(points).toHaveLength(2);
    const [viewX, viewY, viewWidth, viewHeight] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(Number(points[0].getAttribute("cx"))).toBeCloseTo(viewX + ((40 - bounds.left) / bounds.width) * viewWidth);
    expect(Number(points[0].getAttribute("cy"))).toBeCloseTo(viewY + ((50 - bounds.top) / bounds.height) * viewHeight);
    expect(Number(points[1].getAttribute("cx"))).toBeCloseTo(viewX + ((70 - bounds.left) / bounds.width) * viewWidth);
    expect(Number(points[1].getAttribute("cy"))).toBeCloseTo(viewY + ((60 - bounds.top) / bounds.height) * viewHeight);
  });
  it("carrega o mapa compartilhado na gestão e cadastra microárea apenas com código, nome, cor e situação", async () => {
    mapLotRows.push({ id: "lot-shared", import_id: "published-map", zone_id: null, is_valid: true, geometry: [[0, 0], [12, 0], [12, 8], [0, 8]] });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]');
    expect(container.querySelector('polygon[data-lot-id="lot-shared"]')).not.toBeNull();
    click(container, 'button[aria-label="Nova microárea"]');
    const form = container.querySelector<HTMLFormElement>('form[aria-label="Nova microárea"]')!;
    expect(form).not.toBeNull();
    expect([...form.querySelectorAll<HTMLElement>(".territory-form-fields > label")].map((label) => label.childNodes[0]?.textContent?.trim())).toEqual(["Código", "Nome", "Cor da microárea", "Situação"]);
    expect(form.querySelectorAll("input")).toHaveLength(3);
    expect(form.querySelector('input[type="number"]')).toBeNull(); expect(form.querySelector('select[aria-label="Equipe responsável"]')).toBeNull();
    inputValue(form, 'input[placeholder="Ex.: M-01"]', "M-09"); inputValue(form, 'input[placeholder="Ex.: Centro"]', "Jardim Novo"); inputValue(form, 'input[aria-label="Cor da microárea"]', "#c04a35");
    change(form, 'select[aria-label="Situação da microárea"]', "Inativa");
    await act(async () => { form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(insertCalls).toHaveLength(1); expect(insertCalls[0]).toEqual({ table: "health_microareas", payload: { municipality_id: "municipality-test", code: "M-09", name: "Jardim Novo", population_reference: null, active: false, team_id: null, color: "#c04a35" } });
    expect(zoneRows).toHaveLength(0); expect(mapLotRows).toHaveLength(1); expect(container.querySelector('form[aria-label="Nova microárea"]')).toBeNull(); expect(container.textContent).toContain("M-09 · Jardim Novo");
  });
  it("edita uma microárea existente e permite inativá-la sem alterar lotes ou zonas", async () => {
    microareaRows.push({ id: "microarea-center", team_id: "team-center", code: "M-01", name: "Centro", population_reference: 125, active: true });
    zoneRows.push({ id: "zone-center", microarea_id: "microarea-center" }); mapLotRows.push({ id: "lot-center", import_id: "published-map", zone_id: "zone-center", is_valid: true, geometry: [[0, 0], [12, 0], [12, 8], [0, 8]] });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Áreas de atuação"]'); click(container, ".territory-microarea-list button"); clickText(container, "Editar microárea");
    const form = container.querySelector<HTMLFormElement>('form[aria-label="Editar microárea"]')!;
    expect(form).not.toBeNull();
    expect([...form.querySelectorAll<HTMLElement>(".territory-form-fields > label")].map((label) => label.childNodes[0]?.textContent?.trim())).toEqual(["Código", "Nome", "Cor da microárea", "Situação"]);
    expect(form.querySelector('input[type="number"]')).toBeNull(); expect(form.querySelector('select[aria-label="Equipe responsável"]')).toBeNull();
    inputValue(form, 'input[placeholder="Ex.: Centro"]', "Centro Expandido"); change(form, 'select[aria-label="Situação da microárea"]', "Inativa");
    await act(async () => { form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const update = updateCalls.find((call) => call.table === "health_microareas");
    expect(update?.payload).toEqual({ municipality_id: "municipality-test", code: "M-01", name: "Centro Expandido", population_reference: 125, active: false, team_id: "team-center", color: "#2c7892" });
    expect(update?.filters).toContainEqual(["id", "microarea-center"]); expect(zoneRows).toEqual([{ id: "zone-center", microarea_id: "microarea-center" }]); expect(mapLotRows[0].zone_id).toBe("zone-center"); expect(container.textContent).toContain("Centro Expandido");
  });
  it("consulta e apresenta somente eventos de auditoria de microáreas, destacando a transferência e detalhes relevantes", async () => {
    auditRows.push(
      { id: 41, municipality_id: "municipality-test", actor_user_id: "actor-user-12345678", entity_type: "health_microareas", entity_id: "microarea-center", action: "UPDATE", before_data: { id: "microarea-center", code: "M-01", name: "Centro", team_id: "team-center", population_reference: 100, active: true }, after_data: { id: "microarea-center", code: "M-01", name: "Centro", team_id: "team-north", population_reference: 100, active: true }, reason: "Reorganização territorial", metadata: { private_payload: "não exibir" }, created_at: "2026-12-18T15:30:00.000Z" },
      { id: 42, municipality_id: "municipality-test", actor_user_id: null, entity_type: "health_establishments", entity_id: "est-central", action: "DELETE", before_data: { name: "Unidade secreta" }, after_data: null, reason: null, metadata: {}, created_at: "2026-12-18T15:00:00.000Z" },
    );
    teamRows.push({ id: "team-north", establishment_id: "est-north", org_unit_id: "org-health", ine: "INE-002", name: "Equipe APS Norte", team_type: "ESF", active: true });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Auditoria"]');
    expect(auditQueries).toHaveLength(1); expect(auditQueries[0].table).toBe("municipal_audit_events"); expect(auditQueries[0].filters).toContainEqual(["entity_type", "health_microareas"]); expect(auditQueries[0].filters).toContainEqual(["municipality_id", "municipality-test"]); expect(auditQueries[0].range).toEqual([0, 19]); expect(auditQueries[0].columns).not.toContain("entity_type");
    expect(container.textContent).toContain("M-01 · Centro"); expect(container.textContent).toContain("Transferência"); expect(container.textContent).toContain("Equipe APS Centro"); expect(container.textContent).toContain("Equipe APS Norte"); expect(container.textContent).toContain("Reorganização territorial"); expect(container.textContent).not.toContain("Unidade secreta"); expect(container.textContent).not.toContain("não exibir");
    click(container, ".territory-audit-details summary"); expect(container.textContent).toContain("Equipe responsável"); expect(container.textContent).toContain("Responsável");
    change(container, 'select[aria-label="Filtrar operação da auditoria"]', "DELETE"); await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); expect(auditQueries.at(-1)?.filters).toContainEqual(["action", "DELETE"]);
  });
  it("exibe estado vazio e pagina os eventos da auditoria", async () => {
    for (let id = 1; id <= 21; id += 1) auditRows.push({ id, municipality_id: "municipality-test", actor_user_id: "actor-12345678", entity_type: "health_microareas", entity_id: `microarea-${id}`, action: "INSERT", before_data: null, after_data: { code: `M-${id}`, name: `Área ${id}`, team_id: null, active: true }, reason: null, metadata: {}, created_at: `2026-12-18T12:${String(id % 60).padStart(2, "0")}:00.000Z` });
    const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Auditoria"]');
    expect(container.textContent).toContain("1–20 de 21 evento(s)"); await clickAndFlush(container, 'button[aria-label="Próxima página da auditoria"]'); expect(auditQueries.at(-1)?.range).toEqual([20, 39]); expect(container.textContent).toContain("21–21 de 21 evento(s)");
    auditRows.splice(0); await clickTextAndFlush(container, "Atualizar"); expect(container.textContent).toContain("Nenhum evento de microárea encontrado.");
  });
  it("permite tentar novamente quando a consulta da auditoria falha", async () => {
    auditError = { message: "Falha de leitura" }; const container = await renderTerritory(); await clickAndFlush(container, '.territory-sidebar > button[aria-label="Auditoria"]'); expect(container.textContent).toContain("Falha de leitura");
    auditError = null; await clickTextAndFlush(container, "Tentar novamente"); expect(container.textContent).toContain("Nenhum evento de microárea encontrado.");
  });
  it("usa o cabeçalho compartilhado e lista as seções autorizadas", async () => { const container = await renderTerritory(); expect(container.querySelector(".central-header-context")?.textContent).toContain("Território, Unidades e Equipes"); expect([...container.querySelectorAll<HTMLButtonElement>(".territory-sidebar > button")].map((item) => item.getAttribute("aria-label"))).toEqual(["Mesa de Trabalho", "Mapa territorial", "Unidades", "Equipes", "Profissionais", "Áreas de atuação", "Vínculos ACS", "Jornadas e permissões", "Catálogos", "Relatórios ACS", "Auditoria"]); });
  it("preserva a gestão territorial sem abrir catálogos ou relatórios clínicos",async()=>{
    clinicalManager=false;
    try{
      const container=await renderTerritory();
      expect(container.querySelector('.territory-sidebar > button[aria-label="Catálogos"]')).toBeNull();
      expect(container.querySelector('.territory-sidebar > button[aria-label="Relatórios ACS"]')).toBeNull();
      expect(container.querySelector('.territory-sidebar > button[aria-label="Unidades"]')).not.toBeNull();
      expect(container.querySelector('.territory-sidebar > button[aria-label="Auditoria"]')).not.toBeNull();
    }finally{clinicalManager=true}
  });
  it("mantém a navegação no trilho compacto e seleciona as seções", async () => { const container = await renderTerritory(); expect(container.querySelector(".territory-sidebar-toggle")).toBeNull(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Unidades"); expect(container.querySelectorAll(".territory-sidebar > button")).toHaveLength(11); });
  it("abre as concessões por atribuição no contexto da Saúde", async () => {
    const container=await renderTerritory();await clickAndFlush(container,'.territory-sidebar > button[aria-label="Jornadas e permissões"]');
    expect(rpcCalls).toContain("municipal_governance_scoped_task_context");
    expect(container.textContent).toContain("Nenhum profissional com o módulo liberado nesta secretaria");
  });
  it("exibe os 12 cards mapeados, abre pendências determinísticas e encaminha às retaguardas disponíveis", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Mesa de Trabalho"]'); expect(container.querySelectorAll(".territory-work-journey-card")).toHaveLength(12); expect(container.querySelectorAll(".territory-work-journey-icon")).toHaveLength(12); expect(container.querySelectorAll(".territory-work-journey-group")).toHaveLength(3); expect(container.textContent).toContain("fluxos conversacionais assistidos ainda serão implementados"); await clickAndFlush(container, '[aria-label="Abrir: Revisar pendências de vínculos"]'); expect(container.textContent).toContain("Pendências determinísticas"); expect(container.textContent).toContain("Nenhuma pendência para este filtro."); click(container, '[aria-label="Abrir: Cadastrar ou atualizar unidade"]'); expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Unidades"); });
  it("carrega unidades do Supabase com mapa e edição", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Unidades"]'); expect(container.querySelector(".territory-shared-map")).not.toBeNull(); expect(container.textContent).toContain("Unidade Básica Central"); expect(container.textContent).toContain("Unidade de Atendimento Norte"); click(container, 'button[aria-label="Editar Unidade de Atendimento Norte"]'); expect(container.textContent).toContain("Editar unidade"); expect(container.textContent).toContain("Confirmação antes de gravar"); });
  it("exige estabelecimento responsável ao iniciar uma equipe", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Nova equipe"]'); expect(container.querySelector(".territory-entity-form")).not.toBeNull(); expect(container.querySelector('select[required]')).not.toBeNull(); expect(container.textContent).toContain("Confirmar equipe"); });
  it("orienta o cadastro do profissional antes do vínculo", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Editar Equipe APS Centro"]'); expect(container.textContent).toContain("Integrantes da equipe"); expect(container.textContent).toContain("Nenhum profissional ativo está cadastrado neste município."); expect(container.textContent).toContain("Remover integrante preserva o histórico do vínculo"); });
  it("centraliza a gestão das microáreas na tela Áreas de atuação", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Equipes"]'); click(container, 'button[aria-label="Editar Equipe APS Centro"]'); expect(container.textContent).toContain("Microáreas da equipe"); expect(container.textContent).toContain("Nenhuma microárea vinculada a esta equipe."); await clickTextAndFlush(container, "Gerenciar áreas de atuação"); expect(container.querySelector(".territory-page-heading h1")?.textContent).toBe("Áreas de atuação"); expect(container.querySelector('input[aria-label="Buscar microárea"]')).not.toBeNull(); });
  it("abre o cadastro de profissional com identidade municipal obrigatória", async () => { const container = await renderTerritory(); click(container, '.territory-sidebar > button[aria-label="Profissionais"]'); expect(container.textContent).toContain("Diretório oficial de profissionais de Saúde"); click(container, 'button[aria-label="Novo profissional"]'); expect(container.textContent).toContain("Novo profissional"); expect(container.querySelector('select[aria-label="Selecionar conta municipal"]')).not.toBeNull(); expect(container.textContent).toContain("Confirmar profissional"); });
});
