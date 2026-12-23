// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogProvider } from "@/contexts/DialogContext";
import { IntegratedTerritoryModule } from "./IntegratedTerritoryModule";
import { syntheticDraftOnlyEntities, syntheticLots, syntheticPublishedMap } from "./fixtures/integratedLotsFixtures";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { supabaseFromMock, supabaseRpcMock, responseFixtures, delayedLotRows, dmlCalls, queryCalls } = vi.hoisted(() => {
  const responses: Record<string, { data: unknown[]; error: unknown | null }> = {};
  const delayedLotRows: { promise: Promise<unknown> | null } = { promise: null };
  const dmlCalls: Array<{ tableName: string; operation: string }> = [];
  const queryCalls: Array<{ tableName: string; operation: string; args: unknown[] }> = [];
  const from = vi.fn((tableName: string) => {
    const query: Record<string, any> = {};
    const result = () => responses[tableName] || { data: [], error: null };
    for (const operation of ["select", "eq", "is", "order", "limit"]) query[operation] = (...args: unknown[]) => {
      queryCalls.push({ tableName, operation, args }); return query;
    };
    for (const operation of ["insert", "update", "upsert", "delete"]) query[operation] = () => {
      dmlCalls.push({ tableName, operation }); return query;
    };
    query.range = (...args: unknown[]) => {
      queryCalls.push({ tableName, operation: "range", args });
      const paginate = (response: { data: unknown[]; error: unknown | null }) => ({
        ...response,
        data: Array.isArray(response.data) ? response.data.slice(Number(args[0]) || 0, (Number(args[1]) || 0) + 1) : response.data,
      });
      return tableName === "census_territory_map_lots" && delayedLotRows.promise
        ? delayedLotRows.promise.then((response) => paginate(response as { data: unknown[]; error: unknown | null }))
        : Promise.resolve(paginate(result()));
    };
    query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
    return query;
  });
  return { supabaseFromMock: from, supabaseRpcMock: vi.fn(() => Promise.resolve({ data: true, error: null })), responseFixtures: responses, delayedLotRows, dmlCalls, queryCalls };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from: supabaseFromMock, rpc: supabaseRpcMock } }));
const roots: Array<{ root: Root; container: HTMLDivElement }> = [];
let blockedFetch: ReturnType<typeof vi.fn>;
let blockedXhrOpen: ReturnType<typeof vi.spyOn>;
function makePublishedLotRows() {
  return syntheticLots.slice(0, 2).map((lot, index) => ({
    id: lot.id, source_handle: `synthetic-source-${index + 1}`, layer_name: "Lotes_Urbanos", label: lot.label,
    geometry: lot.displayGeometry.map(({ x, y }) => [x, y]), is_valid: true,
    cadastral_label: lot.label, street_name: lot.street, neighborhood_name: lot.neighborhood, block_reference: lot.block,
  }));
}
function seedSyntheticResponses() {
  Object.keys(responseFixtures).forEach(key => delete responseFixtures[key]);
  dmlCalls.length = 0; queryCalls.length = 0;
  responseFixtures.census_map_imports = { data: [], error: null };
  responseFixtures.census_territory_map_imports = { data: [{
    id: syntheticPublishedMap.id, file_name: syntheticPublishedMap.fileName, status: "PUBLISHED", published_at: syntheticPublishedMap.publishedAt,
    division_saved_at: syntheticPublishedMap.divisionSavedAt, is_current: true,
  }], error: null };
  responseFixtures.census_territory_map_lots = { data: makePublishedLotRows(), error: null };
  responseFixtures.census_map_dxf_entities = { data: [], error: null };
  // Contaminação setorial deliberada: o Território não deve ler nem expor estes dados.
  responseFixtures.municipal_lots = { data: [{ id: "cadastro-sintetico", cadastral_label: "Escola Municipal Sintética", map_lot_id: syntheticLots[0].id }], error: null };
  responseFixtures.municipal_lot_types = { data: [{ code: "ESCOLA", label: "Escola" }], error: null };
  responseFixtures.census_zones = { data: [{ id: "zona-sintetica", name: "Zona ACS" }], error: null };
}
async function renderTerritoryModule() {
  const container = document.createElement("div"); document.body.appendChild(container);
  const root = createRoot(container); roots.push({ root, container });
  await act(async () => {
    root.render(<DialogProvider><IntegratedTerritoryModule user={{ id: "synthetic-user-001", email: "synthetic@example.invalid", user_metadata: { full_name: "Usuário Sintético" } } as never} onBack={() => undefined} onLogout={() => undefined} /></DialogProvider>);
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  return container;
}
function clickElement(element: Element) { act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); }
function navigate(container: HTMLElement, label: string) { clickElement(container.querySelector(`.integrated-nav-group button[aria-label="${label}"]`)!); }
async function navigateAndFlush(container: HTMLElement, label: string) {
  await act(async () => {
    container.querySelector(`.integrated-nav-group button[aria-label="${label}"]`)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}
function releaseMap(container: HTMLElement) { const button = container.querySelector<HTMLButtonElement>(".integrated-lots-load-dialog button"); if (button) clickElement(button); }
function metric(container: HTMLElement, label: string) { return [...container.querySelectorAll<HTMLElement>(".integrated-metrics > div")].find(div => div.querySelector("span")?.textContent === label)!; }
beforeEach(() => {
  seedSyntheticResponses(); delayedLotRows.promise = null; supabaseFromMock.mockClear(); supabaseRpcMock.mockClear();
  blockedFetch = vi.fn(() => { throw new Error("Chamadas externas bloqueadas nos testes territoriais."); }); vi.stubGlobal("fetch", blockedFetch);
  blockedXhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw new Error("XMLHttpRequest externo bloqueado."); });
});
afterEach(() => {
  while (roots.length) { const mounted = roots.pop()!; act(() => mounted.root.unmount()); mounted.container.remove(); }
  expect(blockedFetch).not.toHaveBeenCalled(); expect(blockedXhrOpen).not.toHaveBeenCalled(); expect(dmlCalls).toEqual([]);
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("Território — shell e navegação cartográfica", () => {
  it("exibe somente Território e as três áreas aprovadas, com Mapa como área inicial", async () => {
    const container = await renderTerritoryModule();
    expect(container.querySelector(".integrated-header-context")?.textContent).toBe("Território");
    expect(container.querySelector(".integrated-sidebar")?.getAttribute("aria-label")).toBe("Navegação do Território");
    const buttons = [...container.querySelectorAll<HTMLButtonElement>(".integrated-nav-group button")];
    expect(buttons.map(button => button.getAttribute("aria-label"))).toEqual(["Mapa", "Importações e versões", "Pendências cartográficas"]);
    expect(buttons[0].getAttribute("aria-current")).toBe("page");
    expect(container.querySelector(".integrated-lots-workspace")?.classList.contains("is-hidden")).toBe(false);
    expect(container.textContent).not.toMatch(/Território Integrado|Núcleo compartilhado|Cadastros posteriores|Família|Pessoas|Zonas cadastradas|Exportar lotes/);
  });
  it("consulta somente o catálogo oficial de zonas, sem acessar cadastros municipais, pessoas ou domicílios", async () => {
    const container = await renderTerritoryModule(); releaseMap(container);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const queriedTables = supabaseFromMock.mock.calls.map(([table]) => table);
    expect(queriedTables.filter(table => table === "census_zones")).toHaveLength(1);
    for (const table of ["municipal_lots", "municipal_lot_types", "census_households", "census_families", "census_citizens", "census_family_members", "pessoas", "pessoa_identificadores"]) expect(queriedTables).not.toContain(table);
    expect(supabaseRpcMock).not.toHaveBeenCalled();
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Buscar lotes"]')!;
    expect(search.placeholder).not.toMatch(/cpf|cns|rg|pessoa|família/i);
  });
  it("reutiliza lista e foco no mapa sem ações de cadastro mesmo com dados setoriais disponíveis", async () => {
    const container = await renderTerritoryModule(); releaseMap(container);
    clickElement(container.querySelector(".integrated-lot-row")!);
    expect(container.querySelector(".integrated-lot-row")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain(syntheticLots[0].label);
    expect(container.textContent).not.toMatch(/Novo lote|Salvar cadastro|Gerir cadastro|Cadastrar e vincular|Vincular cadastro|Tipo de uso|Escola Municipal Sintética/);
    expect(document.body.querySelector(".integrated-lot-registry-dialog")).toBeNull();
  });
  it("exibe o popup de camadas na área Mapa e libera a inspeção após confirmação", async () => {
    responseFixtures.census_map_dxf_entities = { data: [{ entity_index: 1, entity_type: "LINE", layer_name: "Sistema viário", geometry: [[0, 0], [1, 1]], insertion_point: null }], error: null };
    const container = await renderTerritoryModule();
    const dialog = container.querySelector(".integrated-lots-load-dialog")!;
    expect(dialog.getAttribute("role")).toBe("dialog"); expect(dialog.textContent).toContain("Camadas da versão publicada carregadas");
    expect(dialog.textContent).not.toMatch(/gestão|vínculos cadastrais/);
    expect(container.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(true);
    releaseMap(container);
    expect(container.querySelector(".integrated-lots-load-dialog")).toBeNull();
    expect(container.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(false);
  });
  it("mantém carregamento explícito em vez de afirmar que a lista está vazia", async () => {
    let resolveRows: (value: unknown) => void = () => undefined;
    delayedLotRows.promise = new Promise(resolve => { resolveRows = resolve; });
    const container = await renderTerritoryModule();
    expect(container.querySelector(".integrated-lots-list-scroll")?.getAttribute("aria-busy")).toBe("true");
    expect(container.querySelector(".integrated-lots-result-count")?.textContent).toBe("Carregando…");
    expect(container.querySelector(".integrated-lots-empty-list")).toBeNull();
    expect(metric(container, "Lotes carregados").querySelector("strong")?.textContent).toBe("—");
    await act(async () => { resolveRows({ data: makePublishedLotRows(), error: null }); await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(2);
    expect(container.querySelector(".integrated-lots-list-scroll")?.getAttribute("aria-busy")).toBe("false");
    delayedLotRows.promise = null;
  });
  it("conta apenas geometrias e camadas efetivamente carregadas, sem inferir quadras ou zonas", async () => {
    responseFixtures.census_territory_map_lots = { data: makePublishedLotRows().map(row => ({ ...row, block_reference: null, cadastral_label: null, street_name: null, neighborhood_name: null })), error: null };
    responseFixtures.census_map_dxf_entities = { data: Array.from({ length: 57 }, (_, index) => ({ entity_index: index + 1, entity_type: "POINT", layer_name: "Quadras_Point", geometry: null, insertion_point: [index + 1, index + 1] })), error: null };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(metric(container, "Lotes carregados").querySelector("strong")?.textContent).toBe("2");
    expect(metric(container, "Camadas DXF").querySelector("strong")?.textContent).toBe("1");
    expect(metric(container, "Alertas geométricos").querySelector("strong")?.textContent).toBe("0");
    expect([...container.querySelectorAll(".integrated-metrics span")].map(span => span.textContent)).not.toContain("Quadras");
    const points = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Quadras_Point"]')!;
    expect(points.checked).toBe(false); clickElement(points);
    expect(container.querySelector(".integrated-lots-map-legend")?.textContent).toContain("Pontos de quadra (DXF) · 57 elementos DXF");
    navigate(container, "Pendências cartográficas");
    expect(container.querySelector(".integrated-pending-list")?.textContent).toContain("Nenhuma pendência cartográfica detectada pelas regras disponíveis nesta versão.");
  });
  it("página mais de mil entidades publicadas e mantém origem e lista do inspetor limitadas", async () => {
    responseFixtures.census_map_dxf_entities = {
      data: Array.from({ length: 1_001 }, (_, index) => ({
        entity_index: index + 1,
        entity_type: "POINT",
        layer_name: "Camada progressiva sintética",
        handle: `SYN-${index + 1}`,
        text_content: null,
        metadata: null,
        geometry: null,
        insertion_point: [index + 1, index + 1],
      })),
      error: null,
    };
    const container = await renderTerritoryModule();
    releaseMap(container);

    expect(queryCalls.filter((call) => call.tableName === "census_map_dxf_entities" && call.operation === "range").map((call) => call.args)).toEqual([[0, 999], [1_000, 1_999]]);
    const selectCall = queryCalls.find((call) => call.tableName === "census_map_dxf_entities" && call.operation === "select");
    expect(selectCall?.args[0]).toContain("handle,text_content,metadata");
    expect(container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Camada progressiva sintética"]')?.getAttribute("aria-label")).toContain("1.001 elementos DXF");
    expect(container.querySelector(".territory-inspector-count")?.textContent).toContain("1.001 entidades na camada");
    expect(container.querySelectorAll('select[aria-label="Selecionar feição para inspeção"] option')).toHaveLength(251);
  });
  it("não reconecta vértices quando a geometria DXF contém coordenada inválida", async () => {
    responseFixtures.census_map_dxf_entities = {
      data: [{
        entity_index: 5,
        entity_type: "LINE",
        layer_name: "Linha com origem incompleta",
        handle: "SYN-INVALID-LINE",
        text_content: null,
        metadata: null,
        geometry: [[1_000_000, 1_000_000], ["coordenada-inválida", 1_000_001], [1_000_002, 1_000_002]],
        insertion_point: null,
      }],
      error: null,
    };
    const container = await renderTerritoryModule();
    releaseMap(container);
    const layer = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Linha com origem incompleta"]')!;

    expect(layer.getAttribute("aria-label")).toContain("sem geometria representável");
    clickElement(layer);
    expect(container.querySelectorAll(".territory-map-feature--line")).toHaveLength(0);
    expect(container.querySelector(".territory-layer-availability")?.textContent).toContain("não há geometria suportada para desenhar");
  });
  it("leva uma pendência geométrica para inspeção no mapa e limpa o filtro", async () => {
    responseFixtures.census_territory_map_lots = { data: [{ ...makePublishedLotRows()[0], geometry: [], is_valid: false }], error: null };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(metric(container, "Alertas geométricos").querySelector("strong")?.textContent).toBe("1");
    navigate(container, "Pendências cartográficas");
    expect(container.querySelector(".integrated-pending-row")?.textContent).toContain("Geometria indisponível ou não validada");
    clickElement(container.querySelector(".integrated-pending-row button")!);
    expect(container.querySelector('.integrated-nav-group button[aria-label="Mapa"]')?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("Geometria indisponível");
    expect(container.querySelector(".integrated-lot-row")?.getAttribute("aria-pressed")).toBe("true");
  });
  it("expõe diagnóstico técnico para handle duplicado, localiza a entidade e informa Quadras_Point sem tratá-la como erro", async () => {
    responseFixtures.census_map_dxf_entities = { data: [
      { entity_index: 1, entity_type: "LINE", layer_name: "Sistema_Viario", handle: "DUP-1", text_content: null, metadata: null, geometry: [[0, 0], [1, 1]], insertion_point: null },
      { entity_index: 2, entity_type: "MTEXT", layer_name: "Quadras_Point", handle: "DUP-1", text_content: "Quadra Centro", metadata: null, geometry: null, insertion_point: [2, 2] },
    ], error: null };
    const container = await renderTerritoryModule(); releaseMap(container);
    navigate(container, "Pendências cartográficas");
    const issue = container.querySelector('[data-issue-rule="DXF_DUPLICATE_HANDLE"]')!;
    expect(issue.textContent).toContain("Handle DXF duplicado");
    expect(issue.textContent).toContain("entidade 2");
    expect(issue.textContent).toContain("Ação proposta");
    expect(container.querySelector(".integrated-pending-guidance")?.textContent).toContain("estado “Aberta” é derivado, não gravado");
    expect(container.querySelector(".integrated-pending-info")?.textContent).toContain("1 entidades textuais · 1 valores distintos");
    expect(container.querySelector(".integrated-pending-info")?.textContent).toContain("não são polígonos de quadra");
    clickElement(issue.querySelector("button")!);
    expect(container.querySelector('.integrated-nav-group button[aria-label="Mapa"]')?.getAttribute("aria-current")).toBe("page");
    expect(container.querySelector(".territory-feature-inspector")?.textContent).toContain("Quadra Centro");
    expect(dmlCalls).toEqual([]);
    expect(supabaseRpcMock).not.toHaveBeenCalled();
  });
  it("não usa rascunho ou cadastro municipal como fallback quando falta versão publicada", async () => {
    responseFixtures.census_map_imports = { data: [{ id: "draft-only", file_name: "rascunho-sintetico.dxf", status: "DRAFT" }], error: null };
    responseFixtures.census_territory_map_imports = { data: [], error: null };
    responseFixtures.census_map_dxf_entities = { data: syntheticDraftOnlyEntities, error: null };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(container.textContent).toContain("Nenhum mapa publicado");
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(0);
    expect(container.textContent).not.toContain(syntheticDraftOnlyEntities[0].layer_name);
    expect(supabaseFromMock.mock.calls.map(([table]) => table)).not.toContain("census_map_dxf_entities");
    navigate(container, "Pendências cartográficas");
    expect(container.querySelector(".integrated-pending-list")?.textContent).toContain("Nenhuma versão publicada disponível para conferência.");
  });
  it("consolida importações, rascunhos, versão atual e histórico real na mesma área", async () => {
    responseFixtures.census_map_imports = { data: [
      { id: syntheticPublishedMap.id, file_name: "publicado-sintetico.dxf", status: "PUBLISHED", created_at: "2026-01-01T00:00:00Z", published_at: "2026-01-02T00:00:00Z", is_current: true, total_features: 99, valid_features: 2, problematic_features: 0, raw_metadata: { count_semantics_version: "territory-import-counts-v1", counts: { invalid_lot_geometries: 0 } } },
      { id: "archive-1", file_name: "arquivado-sintetico.dxf", status: "ARCHIVED", created_at: "2025-12-01T00:00:00Z", total_features: 10, valid_features: 1, problematic_features: 3 },
    ], error: null };
    const container = await renderTerritoryModule(); releaseMap(container); await navigateAndFlush(container, "Importações e versões");
    const history = container.querySelector(".integrated-import-history")!;
    expect(history.textContent).toContain("publicado-sintetico.dxf"); expect(history.textContent).toContain("arquivado-sintetico.dxf");
    expect(history.textContent).toContain("Publicado · Versão atual"); expect(history.textContent).toContain("Arquivado");
    expect(history.textContent).toContain("Indisponível (versão legada)");
    expect(history.textContent).toContain("Geometrias de lote inválidas (auditadas)");
    expect(history.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(history.textContent).not.toContain(syntheticLots[0].id);
    expect(container.querySelector(".census-workspace")).not.toBeNull();
    expect(container.querySelector(".integrated-lots-workspace")?.classList.contains("is-hidden")).toBe(true);
    expect(queryCalls).toContainEqual({ tableName: "census_map_imports", operation: "limit", args: [50] });
  });
  it("mantém Importações e versões sem carregar o catálogo de zonas ou linguagem de atribuição ACS", async () => {
    const container = await renderTerritoryModule();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    supabaseFromMock.mockClear();
    await navigateAndFlush(container, "Importações e versões");
    expect(supabaseFromMock.mock.calls.map(([table]) => table)).not.toContain("census_zones");
    expect(container.querySelector(".census-workspace")).not.toBeNull();
    expect(container.textContent).not.toMatch(/\bACSs?\b|zonas?|microáreas?/i);
  });
  it("exibe falha de histórico sem impedir leitura do mapa e sem substituí-lo por uma lista de lotes", async () => {
    responseFixtures.census_map_imports = { data: [], error: { message: "Histórico sintético indisponível" } };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(2);
    await navigateAndFlush(container, "Importações e versões");
    const history = container.querySelector(".integrated-import-history")!;
    expect(history.textContent).toContain("Histórico indisponível"); expect(history.querySelector("table")).toBeNull();
  });
  it("distingue erro de camadas de zero camadas e conserva os polígonos disponíveis", async () => {
    responseFixtures.census_map_dxf_entities = { data: [], error: { message: "Falha sintética de camadas" } };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(metric(container, "Camadas DXF").querySelector("strong")?.textContent).toBe("—");
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
    navigate(container, "Pendências cartográficas");
    expect(container.querySelector(".integrated-pending-list")?.textContent).toContain("Consulta das camadas indisponível");
    expect(container.querySelector(".integrated-pending-list")?.textContent).not.toContain("Nenhuma pendência");
  });
  it("não mostra métricas zero ou ausência de pendências quando a consulta geométrica falha", async () => {
    responseFixtures.census_territory_map_lots = { data: [], error: { message: "Falha sintética dos lotes" } };
    const container = await renderTerritoryModule(); releaseMap(container);
    expect(metric(container, "Lotes carregados").querySelector("strong")?.textContent).toBe("—");
    expect(metric(container, "Alertas geométricos").querySelector("strong")?.textContent).toBe("—");
    navigate(container, "Pendências cartográficas");
    expect(container.querySelector(".integrated-pending-list")?.textContent).toContain("Consulta das geometrias indisponível");
    expect(container.querySelector(".integrated-pending-list")?.textContent).not.toContain("Nenhuma pendência");
  });
  it("enquadra lotes sem deixar entidades distantes comprimir os polígonos", async () => {
    responseFixtures.census_map_dxf_entities = { data: [{ entity_index: 999, entity_type: "POINT", layer_name: "Camada distante sintética", geometry: null, insertion_point: [1_000_000, 1_000_000] }], error: null };
    const container = await renderTerritoryModule(); releaseMap(container);
    const polygon = container.querySelector(".integrated-lot-map-shape")!;
    const xs = polygon.getAttribute("points")!.split(/\s+/).map(point => Number(point.split(",")[0]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(20);
  });
  it("preserva o drawer acessível com foco contido e Escape restaurando o gatilho", async () => {
    const container = await renderTerritoryModule(); releaseMap(container);
    const toggle = container.querySelector<HTMLButtonElement>(".integrated-sidebar-toggle")!, close = container.querySelector<HTMLButtonElement>(".integrated-sidebar-close")!;
    clickElement(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true"); expect(document.activeElement).toBe(close);
    expect(container.querySelector(".integrated-workspace")?.hasAttribute("inert")).toBe(true);
    const last = [...container.querySelectorAll<HTMLButtonElement>(".integrated-nav-group button")].at(-1)!;
    act(() => { last.focus(); last.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(toggle);
    act(() => close.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(toggle.getAttribute("aria-expanded")).toBe("false"); expect(document.activeElement).toBe(toggle);
    expect(container.querySelector(".integrated-workspace")?.hasAttribute("inert")).toBe(false);
  });
  it("fecha o drawer por scrim e após escolher uma das novas áreas", async () => {
    const container = await renderTerritoryModule(); releaseMap(container);
    const toggle = container.querySelector<HTMLButtonElement>(".integrated-sidebar-toggle")!;
    clickElement(toggle); clickElement(container.querySelector(".integrated-nav-scrim")!);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    clickElement(toggle); navigate(container, "Pendências cartográficas");
    expect(toggle.getAttribute("aria-expanded")).toBe("false"); expect(document.activeElement).toBe(toggle);
  });
  it("renomeia o card do dashboard e preserva a abertura independente do nome literal", async () => {
    const home = await readFile(resolve(process.cwd(), "client/src/pages/Home.tsx"), "utf8");
    expect(home).toContain('name: "Território", description: "Base cartográfica, camadas e versões de mapas da Prefeitura"');
    expect(home).toContain('item.art === "territorio" ? setIntegratedTerritoryScreen(true)');
    expect(home).toContain('className="territory-card-description">{item.description}');
    expect(home).not.toContain('"Território Integrado"');
  });
});
