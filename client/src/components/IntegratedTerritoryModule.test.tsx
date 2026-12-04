// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogProvider } from "@/contexts/DialogContext";
import { IntegratedTerritoryModule } from "./IntegratedTerritoryModule";
import {
  syntheticDraftOnlyEntities,
  syntheticLots,
  syntheticPublishedMap,
} from "./fixtures/integratedLotsFixtures";
import { getMapWheelZoomFactor } from "./mapLogic";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { supabaseFromMock, supabaseRpcMock, responseFixtures, rpcFixtures, delayedLotRows, dmlCalls, rpcSaveHook } = vi.hoisted(() => {
  const responses: Record<string, { data: unknown[]; error: unknown | null }> = {};
  const rpcResponses: Record<string, { data: unknown; error: unknown | null }> = {};
  const delayedLotRows: { promise: Promise<unknown> | null } = { promise: null };
  const dmlCalls: Array<{ tableName: string; operation: string }> = [];
  const rpcSaveHook: { current: ((args?: Record<string, unknown>) => unknown) | null } = { current: null };
  const from = vi.fn((tableName: string) => {
    const query: Record<string, any> = {};
    const result = () => responses[tableName] || { data: [], error: null };
    const chain = () => query;
    query.select = chain;
    query.eq = chain;
    query.is = chain;
    query.order = chain;
    query.limit = chain;
    for (const operation of ["insert", "update", "upsert", "delete"]) {
      query[operation] = () => {
        dmlCalls.push({ tableName, operation });
        return query;
      };
    }
    query.range = () => tableName === "census_territory_map_lots" && delayedLotRows.promise
      ? delayedLotRows.promise
      : Promise.resolve(result());
    query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
    return query;
  });
  const rpc = vi.fn((functionName: string, args?: Record<string, unknown>) => Promise.resolve(
    functionName === "municipal_lot_registry_save" && rpcSaveHook.current
      ? { data: rpcSaveHook.current(args), error: null }
      : rpcResponses[functionName] || { data: false, error: null },
  ));
  return { supabaseFromMock: from, supabaseRpcMock: rpc, responseFixtures: responses, rpcFixtures: rpcResponses, delayedLotRows, dmlCalls, rpcSaveHook };
});

vi.mock("@/lib/supabase", () => ({
  supabase: { from: supabaseFromMock, rpc: supabaseRpcMock },
}));

const roots: Array<{ root: Root; container: HTMLDivElement }> = [];
let blockedFetch: ReturnType<typeof vi.fn>;
let blockedXhrOpen: ReturnType<typeof vi.spyOn>;

function makePublishedLotRows() {
  return syntheticLots.slice(0, 2).map((lot, index) => ({
    id: lot.id,
    source_handle: `synthetic-source-${index + 1}`,
    label: lot.label,
    geometry: lot.displayGeometry.map(({ x, y }) => [x, y]),
    is_valid: lot.status === "Conferido",
    cadastral_label: lot.label,
    street_name: lot.street,
    neighborhood_name: lot.neighborhood,
    block_reference: lot.block,
    zone_id: null,
  }));
}

function seedSyntheticResponses() {
  Object.keys(responseFixtures).forEach((key) => delete responseFixtures[key]);
  Object.keys(rpcFixtures).forEach((key) => delete rpcFixtures[key]);
  dmlCalls.length = 0;
  responseFixtures.census_map_imports = { data: [], error: null };
  responseFixtures.census_zones = { data: [], error: null };
  responseFixtures.census_territory_map_imports = {
    data: [{
      id: syntheticPublishedMap.id,
      file_name: syntheticPublishedMap.fileName,
      status: "PUBLISHED",
      published_at: syntheticPublishedMap.publishedAt,
      division_saved_at: syntheticPublishedMap.divisionSavedAt,
      is_current: true,
    }],
    error: null,
  };
  responseFixtures.census_territory_map_lots = { data: makePublishedLotRows(), error: null };
  responseFixtures.census_map_dxf_entities = { data: [], error: null };
  responseFixtures.municipal_lot_types = {
    data: [
      { code: "DOMICILIO", label: "Domicílio", display_order: 10, is_active: true },
      { code: "COMERCIO", label: "Comércio", display_order: 20, is_active: true },
      { code: "ESCOLA", label: "Escola", display_order: 50, is_active: true },
    ],
    error: null,
  };
  responseFixtures.municipal_lots = { data: [], error: null };
  rpcFixtures.municipal_lot_registry_can_manage = { data: false, error: null };
  rpcFixtures.municipal_lot_registry_save = { data: {}, error: null };
}

async function renderTerritoryModule() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  const syntheticUser = {
    id: "synthetic-user-001",
    email: "synthetic@example.invalid",
    user_metadata: { full_name: "Usuário Sintético" },
  } as never;

  await act(async () => {
    root.render(
      <DialogProvider>
        <IntegratedTerritoryModule user={syntheticUser} onBack={() => undefined} onLogout={() => undefined} />
      </DialogProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return container;
}

function clickElement(element: Element) {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!nativeSetter) throw new Error("Setter nativo de input indisponível no DOM de teste.");
  act(() => {
    nativeSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function setSelectValue(select: HTMLSelectElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  if (!nativeSetter) throw new Error("Setter nativo de select indisponível no DOM de teste.");
  act(() => {
    nativeSetter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function openLots(container: HTMLElement) {
  const lotsNavigation = [...container.querySelectorAll<HTMLButtonElement>(".integrated-sidebar button")]
    .find((button) => button.getAttribute("aria-label") === "Lotes")!;
  clickElement(lotsNavigation);
  const releaseButton = [...container.querySelectorAll<HTMLButtonElement>(".integrated-lots-load-dialog button")]
    .find((button) => button.textContent?.includes("Acessar funcionalidades") || button.textContent?.includes("Continuar para os lotes"));
  if (releaseButton) clickElement(releaseButton);
}

function getRegistryDialog() {
  return document.body.querySelector<HTMLElement>(".integrated-lot-registry-dialog");
}

beforeEach(() => {
  seedSyntheticResponses();
  delayedLotRows.promise = null;
  rpcSaveHook.current = null;
  supabaseFromMock.mockClear();
  supabaseRpcMock.mockClear();
  blockedFetch = vi.fn(() => {
    throw new Error("Chamadas externas estão bloqueadas nos testes territoriais.");
  });
  vi.stubGlobal("fetch", blockedFetch);
  blockedXhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => {
    throw new Error("XMLHttpRequest externo está bloqueado nos testes territoriais.");
  });
});

afterEach(() => {
  while (roots.length) {
    const mounted = roots.pop()!;
    act(() => mounted.root.unmount());
    mounted.container.remove();
  }
  expect(blockedFetch).not.toHaveBeenCalled();
  expect(blockedXhrOpen).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("regressão dos controles da aba Mapa territorial", () => {
  it("não consulta nem pesquisa dados pessoais, famílias ou domicílios para montar o mapa", async () => {
    const container = await renderTerritoryModule();
    const queriedTables = supabaseFromMock.mock.calls.map(([tableName]) => tableName);

    for (const tableName of [
      "census_households",
      "census_families",
      "census_citizens",
      "census_family_members",
      "pessoa_identificadores",
    ]) {
      expect(queriedTables).not.toContain(tableName);
    }

    const search = container.querySelector<HTMLInputElement>('input[aria-label="Buscar lotes"]');
    expect(search?.getAttribute("placeholder")).toBe("Lote, rua, rótulo ou identificador DXF");
    expect(search?.getAttribute("placeholder")).not.toMatch(/cpf|cns|rg|pessoa|família/i);
  });

  it("mantém a confirmação das camadas visível desde a aba inicial até a liberação de Lotes", async () => {
    responseFixtures.census_map_dxf_entities = {
      data: [{
        entity_index: 1,
        entity_type: "LINE",
        layer_name: "Sistema viário",
        geometry: [[0, 0], [1, 1]],
        insertion_point: null,
      }],
      error: null,
    };
    const container = await renderTerritoryModule();
    const workspace = container.querySelector<HTMLElement>(".integrated-lots-workspace")!;
    expect(container.querySelector(".integrated-lots-load-dialog")).toBeNull();
    expect(workspace.classList.contains("is-hidden")).toBe(true);

    const lotsNavigation = [...container.querySelectorAll<HTMLButtonElement>(".integrated-sidebar button")]
      .find((button) => button.getAttribute("aria-label") === "Lotes")!;
    clickElement(lotsNavigation);
    const dialog = container.querySelector<HTMLElement>(".integrated-lots-load-dialog")!;

    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.textContent).toContain("Camadas da versão publicada carregadas");
    expect(workspace.classList.contains("is-hidden")).toBe(false);
    expect(workspace.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(true);

    const releaseButton = [...dialog.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.trim() === "Acessar funcionalidades")!;
    clickElement(releaseButton);
    expect(container.querySelector(".integrated-lots-load-dialog")).toBeNull();
    expect(workspace.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(false);
    expect(workspace.querySelector(".integrated-lots-map-panel")).not.toBeNull();
  });

  it("não exibe lista vazia enquanto a consulta dos lotes publicados está pendente", async () => {
    let resolveLotRows: (value: unknown) => void = () => undefined;
    delayedLotRows.promise = new Promise<unknown>((resolve) => { resolveLotRows = resolve; });
    const container = await renderTerritoryModule();
    openLots(container);

    const results = container.querySelector<HTMLElement>(".integrated-lots-list-scroll")!;
    expect(results.getAttribute("aria-busy")).toBe("true");
    expect(container.querySelector(".integrated-lots-result-count")?.textContent).toBe("Carregando…");
    expect(container.querySelector(".integrated-lots-loading")?.textContent).toContain("Carregando lotes…");
    expect(container.querySelector(".integrated-lots-empty-list")).toBeNull();

    await act(async () => {
      resolveLotRows({ data: makePublishedLotRows(), error: null });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(results.getAttribute("aria-busy")).toBe("false");
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(2);
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-load-dialog button")!);
    delayedLotRows.promise = null;
  });

  it("distingue valores de quadra nos atributos dos lotes de elementos da camada DXF", async () => {
    responseFixtures.census_territory_map_lots = {
      data: makePublishedLotRows().map((row) => ({ ...row, block_reference: null })),
      error: null,
    };
    responseFixtures.census_map_dxf_entities = {
      data: Array.from({ length: 57 }, (_, index) => ({
        entity_index: index + 1,
        entity_type: "POINT",
        layer_name: "Quadras_Point",
        geometry: null,
        insertion_point: [index + 1, index + 1],
      })),
      error: null,
    };

    const container = await renderTerritoryModule();
    const blockMetric = [...container.querySelectorAll<HTMLElement>(".integrated-metrics > div")]
      .find((metric) => metric.querySelector("span")?.textContent?.trim() === "Quadras")!;
    expect(blockMetric.querySelector("strong")?.textContent).toBe("0");
    expect(blockMetric.querySelector("small")?.textContent).toBe("Valores distintos de quadra nos atributos dos lotes");
    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const metricDescriptionRule = stylesheet.match(/\.integrated-metrics > div:nth-child\(2\) small\s*\{([^}]+)\}/)?.[1];
    expect(metricDescriptionRule).toMatch(/white-space:\s*normal/);
    expect(metricDescriptionRule).toMatch(/overflow-wrap:\s*anywhere/);
    expect(metricDescriptionRule).toMatch(/text-overflow:\s*clip/);

    openLots(container);
    const legend = container.querySelector<HTMLElement>(".integrated-lots-map-legend")!;
    const layerSummary = container.querySelector<HTMLElement>(".integrated-lots-layer-control summary")!;
    act(() => layerSummary.click());
    const quadras = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Quadras_Point"]')!;
    expect(quadras.checked).toBe(false);
    act(() => quadras.click());
    expect(quadras.checked).toBe(true);
    expect(legend.textContent).toContain("Pontos de quadra (DXF) · 57 elementos DXF");
  });

  it("seleciona vários lotes, seleciona resultados e limpa a seleção", async () => {
    const container = await renderTerritoryModule();
    const shapes = [...container.querySelectorAll<SVGGElement>(".integrated-map .integrated-lot-shape")];
    expect(shapes).toHaveLength(2);
    expect(supabaseFromMock).toHaveBeenCalled();
    expect(container.textContent).toContain("Usuário Sintético");

    clickElement(shapes[0]);
    clickElement(shapes[1]);
    expect(shapes.every((shape) => shape.classList.contains("selected"))).toBe(true);

    const selectResults = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.trim() === "Selecionar resultados")!;
    clickElement(selectResults);
    expect([...container.querySelectorAll(".integrated-map .integrated-lot-shape.selected")]).toHaveLength(2);

    const clearSelection = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.trim() === "Limpar seleção")!;
    clickElement(clearSelection);
    expect(container.querySelectorAll(".integrated-map .integrated-lot-shape.selected")).toHaveLength(0);
  });

  it("ancora o zoom no cursor mesmo com pan prévio, respeita os limites e cancela a rolagem da página", async () => {
    const container = await renderTerritoryModule();
    const viewport = container.querySelector<HTMLDivElement>(".integrated-map")!;
    const bounds = {
      left: 100,
      top: 200,
      width: 500,
      height: 400,
      right: 600,
      bottom: 600,
      x: 100,
      y: 200,
      toJSON: () => ({}),
    } as DOMRect;
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(bounds);
    const svg = container.querySelector<SVGSVGElement>(".integrated-map-svg")!;
    const readTransform = () => {
      const values = svg.style.transform.match(/^translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)$/);
      expect(values).not.toBeNull();
      return { x: Number(values?.[1]), y: Number(values?.[2]), zoom: Number(values?.[3]) };
    };
    const dispatchWheel = (deltaY: number, clientX: number, clientY: number) => {
      const wheel = new WheelEvent("wheel", {
        deltaY,
        deltaMode: WheelEvent.DOM_DELTA_PIXEL,
        clientX,
        clientY,
        bubbles: true,
        cancelable: true,
      });
      act(() => viewport.dispatchEvent(wheel));
      expect(wheel.defaultPrevented).toBe(true);
    };

    dispatchWheel(-120, 150, 250);
    const beforeSecondZoom = readTransform();
    const cursorX = 420;
    const cursorY = 320;
    const anchorX = cursorX - (bounds.left + bounds.width / 2);
    const anchorY = cursorY - (bounds.top + bounds.height / 2);
    const secondFactor = getMapWheelZoomFactor(80, WheelEvent.DOM_DELTA_PIXEL, bounds.height);
    const nextZoom = Math.max(0.7, Math.min(3.2, beforeSecondZoom.zoom * secondFactor));
    const ratio = nextZoom / beforeSecondZoom.zoom;
    const expectedX = anchorX - (anchorX - beforeSecondZoom.x) * ratio;
    const expectedY = anchorY - (anchorY - beforeSecondZoom.y) * ratio;
    dispatchWheel(80, cursorX, cursorY);
    const afterSecondZoom = readTransform();
    expect(afterSecondZoom.x).toBeCloseTo(expectedX);
    expect(afterSecondZoom.y).toBeCloseTo(expectedY);
    expect(afterSecondZoom.zoom).toBeCloseTo(nextZoom);

    for (let index = 0; index < 5; index += 1) dispatchWheel(-300, 150, 250);
    expect(readTransform().zoom).toBeCloseTo(3.2);
    const panAtMaximum = readTransform();
    dispatchWheel(-300, 500, 550);
    expect(readTransform().x).toBeCloseTo(panAtMaximum.x);
    expect(readTransform().y).toBeCloseTo(panAtMaximum.y);

    for (let index = 0; index < 5; index += 1) dispatchWheel(300, 150, 250);
    expect(readTransform().zoom).toBeCloseTo(0.7);
    const panAtMinimum = readTransform();
    dispatchWheel(300, 500, 550);
    expect(readTransform().x).toBeCloseTo(panAtMinimum.x);
    expect(readTransform().y).toBeCloseTo(panAtMinimum.y);

    clickElement(container.querySelector<HTMLButtonElement>('button[aria-label="Redefinir zoom"]')!);
    expect(svg.style.transform).toBe("translate(0px, 0px) scale(1)");
    const panLeft = container.querySelector<HTMLButtonElement>('button[aria-label="Deslocar mapa para esquerda"]')!;
    panLeft.focus();
    expect(document.activeElement).toBe(panLeft);
    clickElement(panLeft);
    expect(readTransform().x).toBe(-48);
    clickElement(container.querySelector<HTMLButtonElement>('button[aria-label="Aumentar zoom"]')!);
    expect(readTransform().x).toBeCloseTo(-52.8);
    expect(readTransform().zoom).toBeCloseTo(1.1);
    clickElement(container.querySelector<HTMLButtonElement>('button[aria-label="Redefinir zoom"]')!);
    expect(svg.style.transform).toBe("translate(0px, 0px) scale(1)");
  });

  it("permite deslocar o mapa por arrasto sem iniciar pan sobre um lote clicável", async () => {
    const container = await renderTerritoryModule();
    const viewport = container.querySelector<HTMLDivElement>(".integrated-map")!;
    const shape = container.querySelector<SVGGElement>(".integrated-map .integrated-lot-shape")!;
    const pointer = (target: Element, type: string, clientX: number, clientY: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { button: 0, clientX, clientY, pointerId: 1, pointerType: "touch" });
      act(() => target.dispatchEvent(event));
    };

    pointer(shape, "pointerdown", 120, 160);
    expect(viewport.classList.contains("is-dragging")).toBe(false);
    pointer(shape, "pointerup", 120, 160);

    pointer(viewport, "pointerdown", 100, 150);
    expect(viewport.classList.contains("is-dragging")).toBe(true);
    pointer(viewport, "pointermove", 140, 180);
    expect(container.querySelector<SVGSVGElement>(".integrated-map-svg")?.style.transform)
      .toBe("translate(40px, 30px) scale(1)");
    pointer(viewport, "pointerup", 140, 180);
    expect(viewport.classList.contains("is-dragging")).toBe(false);

    pointer(viewport, "pointerdown", 140, 180);
    pointer(viewport, "pointermove", 160, 200);
    pointer(viewport, "pointercancel", 160, 200);
    expect(viewport.classList.contains("is-dragging")).toBe(false);

    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    expect(stylesheet).toMatch(/\.integrated-map\s*\{[^}]*touch-action:\s*none/);
  });

  it("limpa a captura e o movimento pendente ao trocar de aba durante um arrasto", async () => {
    const container = await renderTerritoryModule();
    const viewport = container.querySelector<HTMLDivElement>(".integrated-map")!;
    const pointer = (target: Element, type: string, clientX: number, clientY: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { button: 0, clientX, clientY, pointerId: 2, pointerType: "touch" });
      act(() => target.dispatchEvent(event));
    };
    const navigationButton = (label: string) => [...container.querySelectorAll<HTMLButtonElement>(".integrated-sidebar button")]
      .find((button) => button.getAttribute("aria-label") === label)!;

    pointer(viewport, "pointerdown", 100, 150);
    pointer(viewport, "pointermove", 130, 180);
    expect(viewport.classList.contains("is-dragging")).toBe(true);

    clickElement(navigationButton("Importar e preparar DXF"));
    expect(container.querySelector(".integrated-map")).toBeNull();
    clickElement(navigationButton("Mapa territorial"));
    const returnedViewport = container.querySelector<HTMLDivElement>(".integrated-map")!;
    expect(returnedViewport.classList.contains("is-dragging")).toBe(false);

    const shape = returnedViewport.querySelector<SVGGElement>(".integrated-lot-shape")!;
    clickElement(shape);
    expect(shape.classList.contains("selected")).toBe(true);
  });

  it("enquadra a lista de lotes sem deixar uma entidade DXF distante comprimir os polígonos", async () => {
    responseFixtures.census_map_dxf_entities = {
      data: [{
        entity_index: 999,
        entity_type: "POINT",
        layer_name: "Camada distante sintética",
        geometry: null,
        insertion_point: [1_000_000, 1_000_000],
      }],
      error: null,
    };
    const container = await renderTerritoryModule();
    openLots(container);

    const polygons = [...container.querySelectorAll<SVGPolygonElement>(".integrated-lot-map-shape")];
    expect(polygons).toHaveLength(2);
    const xCoordinates = polygons[0].getAttribute("points")!.trim().split(/\s+/).map((point) => Number(point.split(",")[0]));
    expect(Math.max(...xCoordinates) - Math.min(...xCoordinates)).toBeGreaterThan(20);
  });

  it("não usa rascunho com entidades como fallback quando falta versão publicada", async () => {
    const draftId = "synthetic-draft-import-001";
    const draftLayerName = syntheticDraftOnlyEntities[0].layer_name!;
    responseFixtures.census_map_imports = {
      data: [{ id: draftId, file_name: "rascunho-sintetico.dxf", status: "DRAFT" }],
      error: null,
    };
    responseFixtures.census_territory_map_imports = { data: [], error: null };
    responseFixtures.census_map_dxf_entities = {
      data: syntheticDraftOnlyEntities.map((entity) => ({ ...entity, import_id: draftId })),
      error: null,
    };

    const container = await renderTerritoryModule();
    const queriedTables = supabaseFromMock.mock.calls.map(([tableName]) => tableName);

    expect(container.textContent).toContain("Nenhum mapa publicado");
    expect(container.textContent).not.toContain(draftLayerName);
    expect(container.querySelectorAll(".integrated-map .integrated-lot-shape")).toHaveLength(0);
    expect(queriedTables).toContain("census_map_imports");
    expect(queriedTables).not.toContain("census_map_dxf_entities");

    openLots(container);
    expect(container.querySelector(".integrated-lots-empty-list")?.textContent).toContain("Nenhum lote disponível.");
  });

  it("usa a RPC municipal de autorização e oculta a gestão para perfil sem permissão", async () => {
    const container = await renderTerritoryModule();
    openLots(container);

    expect(supabaseRpcMock).toHaveBeenCalledWith("municipal_lot_registry_can_manage");
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lot-row")!);
    expect(container.querySelector(".integrated-lots-permission-note")?.textContent)
      .toContain("A gestão do cadastro exige permissão municipal autorizada");
    expect(container.querySelector(".integrated-lots-registry-actions")).toBeNull();
    expect(dmlCalls).toEqual([]);
  });

  it("não pré-preenche campos cadastrais com fallbacks visuais da row publicada", async () => {
    const fallbackRow = {
      ...makePublishedLotRows()[0],
      label: "Lote sem identificação",
      cadastral_label: null,
      block_reference: null,
      street_name: null,
      neighborhood_name: null,
    };
    responseFixtures.census_territory_map_lots = { data: [fallbackRow], error: null };
    rpcFixtures.municipal_lot_registry_can_manage = { data: true, error: null };

    const container = await renderTerritoryModule();
    openLots(container);
    const lotRow = container.querySelector<HTMLButtonElement>(".integrated-lot-row")!;
    expect(lotRow.textContent).toContain("Lote sem identificação");
    expect(lotRow.textContent).toContain("Não identificado");
    clickElement(lotRow);
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-registry-actions button")!);

    const dialog = getRegistryDialog()!;
    expect([...dialog.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value))
      .toEqual(["", "", "", "", "", ""]);
    expect(dmlCalls).toEqual([]);
  });

  it("transfere metadados existentes da row publicada e deixa Número sem origem no esquema", async () => {
    const sourceRow = {
      ...makePublishedLotRows()[0],
      label: "Lote sem identificação",
      cadastral_label: "Cadastro de origem 21",
      block_reference: "Quadra B",
      street_name: "Rua de Origem",
      neighborhood_name: "Centro",
    };
    responseFixtures.census_territory_map_lots = { data: [sourceRow], error: null };
    rpcFixtures.municipal_lot_registry_can_manage = { data: true, error: null };

    const container = await renderTerritoryModule();
    openLots(container);
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lot-row")!);
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-registry-actions button")!);

    const dialog = getRegistryDialog()!;
    expect([...dialog.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value))
      .toEqual(["", "Cadastro de origem 21", "Quadra B", "", "Rua de Origem", "Centro"]);
    expect(dmlCalls).toEqual([]);
  });

  it("persiste o cadastro pela RPC, relê o dado compartilhado e não grava na geometria nem nos domicílios", async () => {
    rpcFixtures.municipal_lot_registry_can_manage = { data: true, error: null };
    const persistedRegistry = {
      id: "municipal-registry-synthetic-001",
      map_lot_id: syntheticLots[0].id,
      registry_code: "PM-001",
      property_type_code: "ESCOLA",
      registration_status: "CONFIRMADO",
      cadastral_label: "Escola Municipal Sintética",
      block_reference: "Q-001",
      street_name: "Rua do Teste",
      address_number: "10",
      neighborhood_name: "Centro",
      version: 1,
    };
    rpcSaveHook.current = () => {
      responseFixtures.municipal_lots = { data: [persistedRegistry], error: null };
      return persistedRegistry;
    };

    const container = await renderTerritoryModule();
    openLots(container);
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-heading-actions .integrated-lots-new-button")!);
    const dialog = getRegistryDialog()!;
    const inputs = [...dialog.querySelectorAll<HTMLInputElement>("input")];
    setInputValue(inputs[0], "PM-001");
    setInputValue(inputs[1], "Escola Municipal Sintética");
    setInputValue(inputs[2], "Q-001");
    setInputValue(inputs[3], "10");
    setInputValue(inputs[4], "Rua do Teste");
    setInputValue(inputs[5], "Centro");
    const selects = [...dialog.querySelectorAll<HTMLSelectElement>("select")];
    setSelectValue(selects[0], "ESCOLA");
    setSelectValue(selects[1], "CONFIRMADO");
    setSelectValue(selects[2], syntheticLots[0].id);

    await act(async () => {
      dialog.querySelector<HTMLFormElement>("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(supabaseRpcMock).toHaveBeenCalledWith("municipal_lot_registry_save", expect.objectContaining({
      p_lot_id: null,
      p_map_lot_id: syntheticLots[0].id,
      p_registry_code: "PM-001",
      p_cadastral_label: "Escola Municipal Sintética",
      p_block_reference: "Q-001",
      p_street_name: "Rua do Teste",
      p_address_number: "10",
      p_neighborhood_name: "Centro",
      p_property_type_code: "ESCOLA",
      p_registration_status: "CONFIRMADO",
      p_expected_version: null,
    }));
    expect(getRegistryDialog()).toBeNull();
    expect(container.querySelectorAll(".integrated-lot-row")[0]?.textContent)
      .toContain("Escola Municipal Sintética");
    expect(supabaseFromMock.mock.calls.filter(([tableName]) => tableName === "municipal_lots").length)
      .toBeGreaterThan(1);
    expect(supabaseFromMock.mock.calls.some(([tableName]) => tableName === "census_map_lots")).toBe(false);
    expect(dmlCalls).toEqual([]);
  });

  it("abre o drawer, mantém o foco dentro dele e fecha com Escape restaurando o gatilho", async () => {
    const container = await renderTerritoryModule();
    const toggle = container.querySelector<HTMLButtonElement>(".integrated-sidebar-toggle")!;
    const close = container.querySelector<HTMLButtonElement>(".integrated-sidebar-close")!;
    clickElement(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".integrated-sidebar")?.getAttribute("aria-modal")).toBe("true");
    expect(container.querySelector(".integrated-nav-scrim")?.classList.contains("is-visible")).toBe(true);
    expect(container.querySelector(".integrated-workspace")?.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(close);

    const lastNavigationItem = [...container.querySelectorAll<HTMLButtonElement>(".integrated-nav-group button")].at(-1)!;
    act(() => {
      lastNavigationItem.focus();
      lastNavigationItem.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(toggle);

    act(() => close.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
    expect(container.querySelector(".integrated-workspace")?.hasAttribute("inert")).toBe(false);
  });

  it("fecha o drawer por scrim ou depois da escolha de uma seção", async () => {
    const container = await renderTerritoryModule();
    const toggle = container.querySelector<HTMLButtonElement>(".integrated-sidebar-toggle")!;
    clickElement(toggle);
    clickElement(container.querySelector(".integrated-nav-scrim")!);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);

    clickElement(toggle);
    const lotsNavigation = [...container.querySelectorAll<HTMLButtonElement>(".integrated-nav-group button")]
      .find((button) => button.getAttribute("aria-label") === "Lotes")!;
    clickElement(lotsNavigation);
    const releaseButton = container.querySelector<HTMLButtonElement>(".integrated-lots-load-dialog button")!;
    clickElement(releaseButton);
    expect(container.querySelector(".integrated-lots-workspace")).not.toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".integrated-lots-load-dialog")).toBeNull();
  });
});
