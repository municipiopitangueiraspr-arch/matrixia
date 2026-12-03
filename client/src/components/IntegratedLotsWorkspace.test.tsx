// @vitest-environment jsdom
import * as React from "react";
import { act, useMemo, useState } from "react";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntegratedLotsWorkspace } from "./IntegratedLotsWorkspace";
import {
  syntheticDraftOnlyEntities,
  syntheticLots,
  syntheticPublishedEntities,
  syntheticPublishedMap,
  type SyntheticLot,
} from "./fixtures/integratedLotsFixtures";
import { fitGeometryToViewport, getGeometryBounds, type DxfMapEntity, type MapLoadState, type PublishedMapVersion } from "./mapLogic";

type WorkspaceOptions = {
  lots?: Array<SyntheticLot & {
    mapLotId?: string | null;
    registry?: {
      id: string;
      mapLotId: string | null;
      registryCode: string;
      cadastralLabel: string;
      blockReference: string;
      streetName: string;
      addressNumber: string;
      neighborhoodName: string;
      propertyTypeCode: string | null;
      registrationStatus: "PENDENTE" | "CONFIRMADO" | "INATIVO";
      version: number;
    } | null;
    propertyTypeLabel?: string;
    sourceCadastralLabel?: string;
    sourceBlockReference?: string;
    sourceStreetName?: string;
    sourceNeighborhoodName?: string;
  }>;
  publishedMap?: PublishedMapVersion | null;
  dxfEntityState?: MapLoadState<DxfMapEntity[]>;
  isLoading?: boolean;
  loadError?: string | null;
  registryError?: string | null;
  canManageLots?: boolean;
  lotTypes?: Array<{ code: string; label: string }>;
  onReload?: () => void;
  isVisible?: boolean;
  onSaveLot?: (input: {
    lotId: string | null;
    mapLotId: string | null;
    registryCode: string;
    cadastralLabel: string;
    blockReference: string;
    streetName: string;
    addressNumber: string;
    neighborhoodName: string;
    propertyTypeCode: string | null;
    registrationStatus: "PENDENTE" | "CONFIRMADO" | "INATIVO";
    expectedVersion: number | null;
  }) => Promise<void>;
  initialFocusedLotId?: string | null;
  initialSearch?: string;
};

const readyPublishedEntities: MapLoadState<DxfMapEntity[]> = {
  status: "ready",
  data: syntheticPublishedEntities,
  error: null,
};
const noPublishedEntities: MapLoadState<DxfMapEntity[]> = {
  status: "ready",
  data: [],
  error: null,
};
const activeRoots: Array<{ root: Root; container: HTMLDivElement }> = [];
const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
const originalClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
let blockedFetch: ReturnType<typeof vi.fn>;
let blockedXhrOpen: ReturnType<typeof vi.spyOn>;

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function WorkspaceHarness({
  lots = syntheticLots,
  publishedMap = syntheticPublishedMap,
  dxfEntityState = readyPublishedEntities,
  isLoading = false,
  loadError = null,
  registryError = null,
  canManageLots = false,
  lotTypes = [],
  onReload = () => undefined,
  isVisible = true,
  onSaveLot = async () => undefined,
  initialFocusedLotId = null,
  initialSearch = "",
}: WorkspaceOptions) {
  const [focusedLotId, setFocusedLotId] = useState<string | null>(initialFocusedLotId);
  const [search, setSearch] = useState(initialSearch);
  const workspaceLots = useMemo(() => lots.map((lot) => ({
    ...lot,
    mapLotId: lot.mapLotId ?? (lot.displayGeometry.length >= 3 ? lot.id : null),
    registry: lot.registry ?? null,
    propertyTypeLabel: lot.propertyTypeLabel ?? "",
  })), [lots]);
  const filteredLots = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    if (!term) return workspaceLots;
    return workspaceLots.filter((lot) => [lot.id, lot.label, lot.block, lot.number, lot.street, lot.neighborhood]
      .join(" ")
      .toLocaleLowerCase("pt-BR")
      .includes(term));
  }, [workspaceLots, search]);

  return (
    <IntegratedLotsWorkspace
      lots={workspaceLots}
      filteredLots={filteredLots}
      publishedMap={publishedMap}
      dxfEntityState={dxfEntityState}
      isLoading={isLoading}
      loadError={loadError}
      focusedLotId={focusedLotId}
      onFocusLot={setFocusedLotId}
      search={search}
      onSearchChange={setSearch}
      registryError={registryError}
      onReload={onReload}
      isVisible={isVisible}
      lotTypes={lotTypes}
      canManageLots={canManageLots}
      onSaveLot={onSaveLot}
    />
  );
}

function renderWorkspace(options: WorkspaceOptions = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  activeRoots.push({ root, container });
  act(() => root.render(<WorkspaceHarness {...options} />));
  return container;
}

function getRegistryDialog() {
  return document.body.querySelector<HTMLElement>(".integrated-lot-registry-dialog");
}

function rerenderWorkspace(container: HTMLDivElement, options: WorkspaceOptions) {
  const mounted = activeRoots.find((item) => item.container === container);
  if (!mounted) throw new Error("Workspace de teste não encontrada para atualização.");
  act(() => mounted.root.render(<WorkspaceHarness {...options} />));
}

function getRow(container: HTMLElement, lotId: string) {
  return [...container.querySelectorAll<HTMLButtonElement>(".integrated-lot-row")]
    .find((row) => row.getAttribute("aria-label")?.startsWith(`Lote ${lotId} ·`)) || null;
}

function getPolygon(container: HTMLElement, lotId: string) {
  return [...container.querySelectorAll<SVGPolygonElement>(".integrated-lot-map-shape")]
    .find((polygon) => polygon.getAttribute("aria-label")?.startsWith(`Focar lote ${lotId} ·`)) || null;
}

function clickElement(element: Element) {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

function setSearchValue(input: HTMLInputElement, value: string) {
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

function keyDown(target: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  act(() => target.dispatchEvent(event));
  return event;
}

beforeEach(() => {
  blockedFetch = vi.fn(() => {
    throw new Error("Chamadas externas estão bloqueadas nos testes da workspace Lotes.");
  });
  vi.stubGlobal("fetch", blockedFetch);
  blockedXhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => {
    throw new Error("XMLHttpRequest externo está bloqueado nos testes da workspace Lotes.");
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() { return this.classList?.contains("integrated-lots-map-viewport") ? 480 : 0; },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get() { return this.classList?.contains("integrated-lots-map-viewport") ? 320 : 0; },
  });
});

afterEach(() => {
  while (activeRoots.length) {
    const mounted = activeRoots.pop()!;
    act(() => mounted.root.unmount());
    mounted.container.remove();
  }
  expect(blockedFetch).not.toHaveBeenCalled();
  expect(blockedXhrOpen).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalClientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", originalClientWidth);
  else Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  if (originalClientHeight) Object.defineProperty(HTMLElement.prototype, "clientHeight", originalClientHeight);
  else Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
});

describe("workspace de Lotes com fixtures sintéticas", () => {
  it("distingue carregamento pendente, lista realmente vazia e erro de consulta", () => {
    const loadingContainer = renderWorkspace({ lots: [], isLoading: true });
    const loadingRegion = loadingContainer.querySelector<HTMLElement>(".integrated-lots-list-scroll")!;

    expect(loadingRegion.getAttribute("aria-busy")).toBe("true");
    expect(loadingContainer.querySelector(".integrated-lots-result-count")?.textContent).toBe("Carregando…");
    expect(loadingContainer.querySelector(".integrated-lots-loading")?.textContent).toContain("Carregando lotes…");
    expect(loadingContainer.querySelector(".integrated-lots-empty-list")).toBeNull();

    const emptyContainer = renderWorkspace({ lots: [] });
    expect(emptyContainer.querySelector(".integrated-lots-empty-list")?.textContent).toContain("Nenhum lote disponível.");

    const errorContainer = renderWorkspace({ lots: [], loadError: "Falha sintética de rede" });
    expect(errorContainer.querySelector('[role="alert"]')?.textContent).toContain("Não foi possível carregar os lotes.");
    expect(errorContainer.querySelector('[role="alert"]')?.textContent).toContain("Falha sintética de rede");
    expect(errorContainer.querySelector(".integrated-lots-result-count")?.textContent).toBe("Indisponível");
    expect(errorContainer.querySelector(".integrated-lots-empty-list")).toBeNull();
  });

  it("mantém os registros atuais visíveis durante a atualização", () => {
    const container = renderWorkspace({ isLoading: true });

    expect(container.querySelector(".integrated-lots-list-scroll")?.getAttribute("aria-busy")).toBe("true");
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(syntheticLots.length);
    expect(container.querySelector(".integrated-lots-refresh-status")?.textContent).toContain("permanecem visíveis");
    expect(container.querySelector(".integrated-lots-empty-list")).toBeNull();
  });

  it("sincroniza a linha selecionada com polígono, dossiê e enquadramento do mapa", () => {
    const container = renderWorkspace();
    const row = getRow(container, "synthetic-lot-001");
    expect(row).not.toBeNull();

    act(() => row!.click());

    expect(row!.getAttribute("aria-pressed")).toBe("true");
    expect(row!.classList.contains("is-focused")).toBe(true);
    expect(getPolygon(container, "synthetic-lot-001")?.classList.contains("is-focused")).toBe(true);
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("Lote sintético Alfa");
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-001");
    expect(container.querySelector("#integrated-lots-map-panel")?.classList.contains("is-compact-active")).toBe(true);
    expect(container.querySelector(".integrated-lots-map-svg")?.getAttribute("style")).not.toBe("transform: translate(0px, 0px) scale(1);");
  });

  it("usa a ocupação-alvo de 45% ao enquadrar o lote selecionado pela lista", () => {
    const container = renderWorkspace();
    const selectedLot = syntheticLots[0];
    act(() => getRow(container, selectedLot.id)!.click());

    const mapGeometry = syntheticLots.slice(0, 2).flatMap((lot) => lot.displayGeometry.map(({ x, y }) => [x, y] as const));
    const mapBounds = getGeometryBounds(mapGeometry)!;
    const focusedGeometry = selectedLot.displayGeometry.map(({ x, y }) => [x, y] as const);
    const expectedView = fitGeometryToViewport(focusedGeometry, mapBounds, { width: 480, height: 320 }, { targetOccupancy: 0.45 });
    const transform = container.querySelector(".integrated-lots-map-svg")?.getAttribute("style") || "";
    const actualZoom = Number(transform.match(/scale\(([-+\d.eE]+)\)/)?.[1]);

    expect(expectedView).not.toBeNull();
    expect(actualZoom).toBeCloseTo(expectedView!.zoom);
  });

  it("sincroniza clique no polígono com a linha e rola somente o painel da lista", () => {
    const container = renderWorkspace();
    const listViewport = container.querySelector<HTMLElement>(".integrated-lots-list-scroll")!;
    const row = getRow(container, "synthetic-lot-002")!;
    const mapButton = [...container.querySelectorAll<HTMLButtonElement>(".integrated-lots-compact-switch button")]
      .find((button) => button.textContent?.includes("Mapa"))!;
    act(() => mapButton.click());

    Object.defineProperty(listViewport, "scrollTop", { configurable: true, writable: true, value: 0 });
    vi.spyOn(listViewport, "getBoundingClientRect").mockReturnValue({ top: 100, bottom: 200, left: 0, right: 300, width: 300, height: 100, x: 0, y: 100, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue({ top: 260, bottom: 300, left: 0, right: 300, width: 300, height: 40, x: 0, y: 260, toJSON: () => ({}) } as DOMRect);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    clickElement(getPolygon(container, "synthetic-lot-002")!);

    expect(row.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-002");
    expect(listViewport.scrollTop).toBe(100);
    expect(document.documentElement.scrollTop).toBe(0);
    expect(document.body.scrollTop).toBe(0);
  });

  it("mantém o enquadramento nos lotes quando uma camada DXF tem um ponto distante", () => {
    const distantEntity: DxfMapEntity = {
      entity_index: 999,
      entity_type: "LINE",
      layer_name: "Camada distante sintética",
      geometry: [[1_000_000, 1_000_000], [1_000_010, 1_000_010]],
      insertion_point: null,
    };
    const container = renderWorkspace({
      dxfEntityState: { status: "ready", data: [...syntheticPublishedEntities, distantEntity], error: null },
    });

    expect(container.querySelector(".integrated-lots-map-svg")?.getAttribute("viewBox")).toBe("10 10 75 25");
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);

    const fullExtent = container.querySelector<HTMLButtonElement>('button[aria-label="Mostrar extensão completa do DXF"]')!;
    clickElement(fullExtent);
    const expandedViewBox = container.querySelector(".integrated-lots-map-svg")?.getAttribute("viewBox") || "";
    expect(Number(expandedViewBox.split(" ")[2])).toBeGreaterThan(1_000);

    clickElement(container.querySelector<HTMLButtonElement>('button[aria-label="Enquadrar todos os lotes"]')!);
    expect(container.querySelector(".integrated-lots-map-svg")?.getAttribute("viewBox")).toBe("10 10 75 25");
  });

  it("filtra resultados, informa busca vazia e limpa sem perder o lote focado", () => {
    const container = renderWorkspace();
    const firstRow = getRow(container, "synthetic-lot-001")!;
    act(() => firstRow.click());
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Buscar lotes"]')!;

    setSearchValue(search, "Avenida Modelo");
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(1);
    expect(getRow(container, "synthetic-lot-002")).not.toBeNull();
    expect(container.querySelector(".integrated-lots-filter-note")?.textContent).toContain("fora dos resultados filtrados");

    setSearchValue(search, "sem-correspondencia-sintetica");
    expect(container.querySelector(".integrated-lots-empty-list")?.textContent).toContain("Nenhum lote corresponde à busca.");
    expect(container.querySelector(".integrated-lots-filter-note")?.textContent).toContain("fora dos resultados filtrados");

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Limpar busca de lotes"]')!.click());
    expect(search.value).toBe("");
    expect(container.querySelectorAll(".integrated-lot-row")).toHaveLength(syntheticLots.length);
    expect(getRow(container, "synthetic-lot-001")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".integrated-lots-filter-note")).toBeNull();
  });

  it("mantém lote sem geometria e geometria inválida na lista, sem aproximar outro polígono", () => {
    const container = renderWorkspace();
    const noGeometryRow = getRow(container, "synthetic-lot-no-geometry")!;

    act(() => noGeometryRow.click());

    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-no-geometry");
    expect(container.querySelector(".integrated-lots-geometry-note")?.textContent).toContain("Geometria indisponível");
    expect(getPolygon(container, "synthetic-lot-no-geometry")).toBeNull();
    expect([...container.querySelectorAll(".integrated-lot-map-shape.is-focused")]).toHaveLength(0);

    const unlabeledRow = getRow(container, "synthetic-lot-invalid-geometry")!;
    expect(unlabeledRow.textContent).toContain("Lote sem identificação");
    act(() => unlabeledRow.click());
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("Lote sem identificação");
    expect(container.querySelector(".integrated-lots-geometry-note")?.textContent).toContain("Geometria indisponível");
    expect(getPolygon(container, "synthetic-lot-invalid-geometry")).toBeNull();
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
  });

  it("mantém uma única parada de Tab no mapa e navega com setas, Enter e Espaço", () => {
    const container = renderWorkspace();
    const first = getPolygon(container, "synthetic-lot-001")!;
    const second = getPolygon(container, "synthetic-lot-002")!;
    const getTabStops = () => [...container.querySelectorAll<SVGPolygonElement>(".integrated-lot-map-shape")]
      .filter((polygon) => polygon.tabIndex === 0);

    expect(getTabStops()).toEqual([first]);
    act(() => first.focus());
    expect(document.activeElement).toBe(first);
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-001");

    keyDown(first, "ArrowDown");
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute("aria-pressed")).toBe("true");
    expect(getTabStops()).toEqual([second]);

    expect(keyDown(second, "Enter").defaultPrevented).toBe(true);
    expect(keyDown(second, " ").defaultPrevented).toBe(true);
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-002");
    expect(getTabStops()).toEqual([second]);
  });

  it("mostra foco visível para os polígonos cartográficos", async () => {
    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const rule = stylesheet.match(/\.integrated-lot-map-shape:focus-visible\s*\{([^}]+)\}/);

    expect(rule?.[1]).toMatch(/stroke:\s*#[\da-f]{3,8}/i);
    expect(rule?.[1]).toMatch(/filter:\s*drop-shadow\(/);
  });

  it("destaca o lote em foco pelo preenchimento sem contorno especial", async () => {
    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const rule = stylesheet.match(/\.integrated-lot-map-shape\.is-focused\s*\{([^}]+)\}/);
    const legendRule = stylesheet.match(/\.integrated-lots-map-legend i\.is-focused\s*\{([^}]+)\}/);
    const focusFill = stylesheet.match(/--integrated-lot-focus-fill:\s*([^;]+);/)?.[1].trim();

    expect(focusFill).toBe("rgba(219, 39, 119, .88)");
    expect(rule?.[1]).toContain("fill: var(--integrated-lot-focus-fill)");
    expect(rule?.[1]).toMatch(/stroke:\s*none/);
    expect(rule?.[1]).toMatch(/stroke-width:\s*0/);
    expect(rule?.[1]).toMatch(/filter:\s*none/);
    expect(legendRule?.[1]).toMatch(/border:\s*none/);
    expect(legendRule?.[1]).toContain("background: var(--integrated-lot-focus-fill)");
  });

  it("atenua polígonos vizinhos e camadas DXF sem desativar a seleção do mapa", () => {
    const container = renderWorkspace();
    const firstPolygon = getPolygon(container, "synthetic-lot-001")!;
    const secondPolygon = getPolygon(container, "synthetic-lot-002")!;
    const dxfOverlays = container.querySelector<SVGGElement>(".integrated-lots-dxf-overlays")!;

    expect(firstPolygon.classList.contains("is-muted")).toBe(false);
    expect(secondPolygon.classList.contains("is-muted")).toBe(false);
    expect(dxfOverlays.classList.contains("is-focus-context")).toBe(false);

    act(() => getRow(container, "synthetic-lot-001")!.click());
    expect(firstPolygon.classList.contains("is-focused")).toBe(true);
    expect(firstPolygon.classList.contains("is-muted")).toBe(false);
    expect(secondPolygon.classList.contains("is-muted")).toBe(true);
    expect(dxfOverlays.classList.contains("is-focus-context")).toBe(true);
    expect(dxfOverlays.getAttribute("pointer-events")).toBe("none");
    expect(secondPolygon.getAttribute("role")).toBe("button");

    clickElement(secondPolygon);
    expect(secondPolygon.getAttribute("aria-pressed")).toBe("true");
    expect(secondPolygon.classList.contains("is-focused")).toBe(true);
    expect(firstPolygon.classList.contains("is-muted")).toBe(true);
  });

  it("traduz nomes conhecidos na legenda e mantém a origem, unidade e contagem no controle", () => {
    const extraEntities: DxfMapEntity[] = [
      { entity_index: 6, entity_type: "POINT", layer_name: "Quadras_Point", geometry: null, insertion_point: [115, 75] },
      { entity_index: 7, entity_type: "POINT", layer_name: "Quadras_Point", geometry: null, insertion_point: [116, 76] },
      { entity_index: 8, entity_type: "LINE", layer_name: "Camada interna desconhecida", geometry: [[120, 80], [121, 81]], insertion_point: null },
    ];
    const container = renderWorkspace({
      dxfEntityState: { status: "ready", data: [...syntheticPublishedEntities, ...extraEntities], error: null },
    });
    const legend = container.querySelector<HTMLElement>(".integrated-lots-map-legend")!;
    const layerSummary = container.querySelector<HTMLElement>(".integrated-lots-layer-control summary")!;
    act(() => layerSummary.click());
    const quadras = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Quadras_Point"]')!;
    expect(quadras.checked).toBe(false);
    act(() => quadras.click());
    expect(quadras.checked).toBe(true);

    expect(legend.textContent).toContain("Pontos de quadra (DXF) · 2 elementos DXF");
    expect(legend.textContent).not.toContain("Quadras_Point");

    const unknown = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Camada interna desconhecida"]')!;
    expect(unknown.getAttribute("aria-label")).toContain("1 elemento DXF");
    expect(unknown.closest("label")?.textContent).toContain("Camada interna desconhecida");
    act(() => unknown.click());
    expect(legend.textContent).toContain("Camada interna desconhecida · 1 elemento DXF");
  });

  it("deixa a legenda rolável por teclado e sem corte ou reticências nos nomes longos", async () => {
    const container = renderWorkspace();
    const legend = container.querySelector<HTMLElement>(".integrated-lots-map-legend")!;
    expect(legend.getAttribute("role")).toBe("region");
    expect(legend.tabIndex).toBe(0);
    expect(legend.getAttribute("aria-label")).toContain("Camadas");
    expect(legend.textContent).toContain("Visibilidade das camadas no controle Camadas acima.");
    act(() => legend.focus());
    expect(document.activeElement).toBe(legend);

    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const legendRule = stylesheet.match(/\.integrated-lots-map-legend\s*\{([^}]+)\}/)?.[1];
    const legendHintRule = stylesheet.match(/\.integrated-lots-map-legend \.integrated-lots-map-legend-hint\s*\{([^}]+)\}/)?.[1];
    const layerNameRule = stylesheet.match(/\.integrated-lots-layer-option > span\s*\{([^}]+)\}/)?.[1];
    expect(legendRule).toMatch(/font-size:\s*11px/);
    expect(legendHintRule).toMatch(/font-size:\s*11px/);
    expect(legendRule).toMatch(/max-height:/);
    expect(legendRule).toMatch(/overflow-y:\s*auto/);
    expect(legendRule).toMatch(/pointer-events:\s*auto/);
    expect(legendRule).not.toMatch(/overflow:\s*hidden/);
    expect(layerNameRule).toMatch(/white-space:\s*normal/);
    expect(layerNameRule).not.toMatch(/text-overflow:\s*ellipsis/);
  });

  it("inicia apenas com lotes visíveis, permite ativar camadas publicadas e mantém os polígonos clicáveis", () => {
    const container = renderWorkspace();
    act(() => getRow(container, "synthetic-lot-001")!.click());
    const layerSummary = container.querySelector<HTMLElement>(".integrated-lots-layer-control summary")!;
    act(() => layerSummary.click());

    const roads = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Sistema Viário"]')!;
    const buildings = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Edificações"]')!;
    const point = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Ponto de referência sintético"]')!;
    const unknown = container.querySelector<HTMLInputElement>('[aria-label^="Exibir camada Camada desconhecida sintética"]')!;
    expect(roads.checked).toBe(false);
    expect(buildings.checked).toBe(false);
    expect(point.checked).toBe(false);
    expect(unknown.checked).toBe(false);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path")).toHaveLength(0);
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);

    act(() => roads.click());
    expect(roads.checked).toBe(true);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path").length).toBeGreaterThan(0);
    expect(getRow(container, "synthetic-lot-001")?.getAttribute("aria-pressed")).toBe("true");
    expect(getPolygon(container, "synthetic-lot-001")?.classList.contains("is-focused")).toBe(true);

    act(() => roads.click());
    expect(roads.checked).toBe(false);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path")).toHaveLength(0);
    expect(getRow(container, "synthetic-lot-001")?.getAttribute("aria-pressed")).toBe("true");
    expect(getPolygon(container, "synthetic-lot-001")?.classList.contains("is-focused")).toBe(true);

    act(() => buildings.click());
    act(() => point.click());
    expect(buildings.checked).toBe(true);
    expect(point.checked).toBe(true);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path").length).toBeGreaterThan(0);
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);

    clickElement(getPolygon(container, "synthetic-lot-002")!);
    expect(getRow(container, "synthetic-lot-002")?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".integrated-lots-dossier")?.textContent).toContain("synthetic-lot-002");
  });

  it("mantém o contorno normal do lote fino sem reduzir o destaque acessível ou a seleção", async () => {
    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const normalStrokeWidths = [...stylesheet.matchAll(/\.integrated-lot-map-shape\s*\{([^}]+)\}/g)]
      .map(([, rule]) => rule.match(/stroke-width:\s*([^;]+)/)?.[1].trim())
      .filter(Boolean);
    const focusRule = stylesheet.match(/\.integrated-lot-map-shape:focus-visible\s*\{([^}]+)\}/)?.[1] || "";
    const selectedRule = stylesheet.match(/\.integrated-lot-map-shape\.is-focused\s*\{([^}]+)\}/)?.[1] || "";

    expect(normalStrokeWidths).toEqual([".7px"]);
    expect(focusRule).toMatch(/stroke-width:\s*3\.2/);
    expect(focusRule).toMatch(/drop-shadow/);
    expect(selectedRule).toMatch(/fill:\s*var\(--integrated-lot-focus-fill\)/);
    expect(selectedRule).toMatch(/stroke:\s*none/);
  });

  it("não usa entidades de rascunho quando não existe vínculo publicado", () => {
    const draftLayerName = syntheticDraftOnlyEntities[0].layer_name!;
    const container = renderWorkspace({ publishedMap: null, dxfEntityState: noPublishedEntities });

    expect(container.textContent).toContain("não há uma versão publicada acessível");
    expect(container.textContent).not.toContain(draftLayerName);
    expect(container.querySelector(`[aria-label^="Exibir camada ${draftLayerName}"]`)).toBeNull();
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path")).toHaveLength(0);
  });

  it("mantém os lotes acessíveis enquanto as camadas publicadas carregam", () => {
    const container = renderWorkspace({
      dxfEntityState: { status: "loading", data: null, error: null },
    });

    expect(container.textContent).toContain("Carregando camadas da versão publicada");
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path")).toHaveLength(0);
  });

  it("informa camadas publicadas vazias ou com falha sem desativar os lotes", () => {
    const emptyContainer = renderWorkspace({ dxfEntityState: noPublishedEntities });
    expect(emptyContainer.textContent).toContain("Nenhuma entidade de camada extra foi retornada");
    expect(emptyContainer.textContent).toContain("Nenhum rascunho será usado como alternativa");
    expect(emptyContainer.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);

    const errorContainer = renderWorkspace({
      publishedMap: syntheticPublishedMap,
      dxfEntityState: { status: "error", data: null, error: "erro sintético de leitura" },
    });
    expect(errorContainer.textContent).toContain("Não foi possível ler completamente as camadas extras");
    expect(errorContainer.textContent).toContain("Nenhum rascunho será usado como alternativa");
    expect(errorContainer.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
  });

  it("mantém popup modal durante o carregamento e exige confirmação para liberar as funcionalidades", () => {
    const container = renderWorkspace({
      dxfEntityState: { status: "loading", data: null, error: null },
    });
    const dialog = container.querySelector<HTMLElement>(".integrated-lots-load-dialog")!;

    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-busy")).toBe("true");
    expect(dialog.textContent).toContain("Carregando Camadas da Versão Publicada");
    expect(container.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(true);

    rerenderWorkspace(container, { dxfEntityState: readyPublishedEntities });

    const confirmation = container.querySelector<HTMLElement>(".integrated-lots-load-dialog.is-loaded")!;
    expect(confirmation.textContent).toContain("As camadas publicadas foram carregadas");
    expect(confirmation.textContent).toContain("funcionalidades");
    const acknowledge = [...confirmation.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.includes("Acessar funcionalidades"))!;
    clickElement(acknowledge);
    expect(container.querySelector(".integrated-lots-load-dialog")).toBeNull();
    expect(container.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(false);

    const layerSummary = container.querySelector<HTMLElement>(".integrated-lots-layer-control summary")!;
    clickElement(layerSummary);
    const extraLayers = [...container.querySelectorAll<HTMLInputElement>('.integrated-lots-layer-option input[type="checkbox"]')];
    expect(extraLayers.length).toBeGreaterThan(0);
    expect(extraLayers.every((layer) => !layer.checked)).toBe(true);
    expect(container.querySelectorAll(".integrated-lot-map-shape")).toHaveLength(2);
    expect(container.querySelectorAll(".integrated-lots-dxf-overlays path")).toHaveLength(0);
  });

  it("ancora a roda do mouse ao cursor e aplica transição visual suave ao mapa", async () => {
    const container = renderWorkspace();
    const viewport = container.querySelector<HTMLDivElement>(".integrated-lots-map-viewport")!;
    const svg = container.querySelector<SVGSVGElement>(".integrated-lots-map-svg")!;
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue({
      top: 20, left: 40, right: 520, bottom: 340, width: 480, height: 320,
      x: 40, y: 20, toJSON: () => ({}),
    } as DOMRect);
    const wheel = new WheelEvent("wheel", {
      bubbles: true, cancelable: true, deltaY: -80, deltaMode: 0,
      clientX: 400, clientY: 180,
    });
    act(() => viewport.dispatchEvent(wheel));

    expect(wheel.defaultPrevented).toBe(true);
    const transform = svg.getAttribute("style") || "";
    const panX = Number(transform.match(/translate\(([-+\d.eE]+)px/)?.[1]);
    const zoom = Number(transform.match(/scale\(([-+\d.eE]+)\)/)?.[1]);
    expect(panX).toBeLessThan(0);
    expect(zoom).toBeGreaterThan(1);

    const stylesheet = await readFile(resolve(process.cwd(), "client/src/index.css"), "utf8");
    const mapRule = stylesheet.match(/\.integrated-lots-map-svg\s*\{([^}]+)\}/)?.[1];
    const lotRule = stylesheet.match(/\.integrated-lot-map-shape\s*\{([^}]+)\}/)?.[1];
    expect(mapRule).toMatch(/transition:\s*transform/);
    expect(lotRule).toMatch(/fill:\s*rgba\(/);
    expect(lotRule).toMatch(/transition:\s*fill/);
  });

  it("mantém a rolagem interna da legenda sem convertê-la em zoom do mapa", () => {
    const container = renderWorkspace();
    const legend = container.querySelector<HTMLElement>(".integrated-lots-map-legend")!;
    const svg = container.querySelector<SVGSVGElement>(".integrated-lots-map-svg")!;
    const before = svg.getAttribute("style");
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120, deltaMode: 0 });

    act(() => legend.dispatchEvent(wheel));

    expect(wheel.defaultPrevented).toBe(false);
    expect(svg.getAttribute("style")).toBe(before);
  });

  it("ignora CIRCLE e INSERT indevidos tanto no desenho quanto na extensão total do DXF", () => {
    const hugeGeometry = [[1_000_000, 1_000_000], [1_001_000, 1_000_000], [1_001_000, 1_001_000], [1_000_000, 1_001_000]] as const;
    const invalidEntities: DxfMapEntity[] = [
      { entity_index: 997, entity_type: "CIRCLE", layer_name: "Camada de círculos inválidos", geometry: [...hugeGeometry], insertion_point: [1_000_500, 1_000_500] },
      { entity_index: 998, entity_type: "INSERT", layer_name: "Blocos inválidos", geometry: [...hugeGeometry], insertion_point: [1_000_500, 1_000_500] },
    ];
    const container = renderWorkspace({
      dxfEntityState: { status: "ready", data: [...syntheticPublishedEntities, ...invalidEntities], error: null },
    });
    const layerSummary = container.querySelector<HTMLElement>(".integrated-lots-layer-control summary")!;
    clickElement(layerSummary);
    for (const name of ["Camada de círculos inválidos", "Blocos inválidos"]) {
      const toggle = container.querySelector<HTMLInputElement>(`[aria-label^="Exibir camada ${name}"]`)!;
      clickElement(toggle);
    }

    expect([...container.querySelectorAll<SVGPathElement>(".integrated-lots-dxf-overlays path")]
      .some((path) => path.getAttribute("d")?.includes("1000000"))).toBe(false);
    clickElement(container.querySelector<HTMLButtonElement>('button[aria-label="Mostrar extensão completa do DXF"]')!);
    const viewBoxWidth = Number(container.querySelector(".integrated-lots-map-svg")?.getAttribute("viewBox")?.split(" ")[2]);
    expect(viewBoxWidth).toBeLessThan(1_000);
  });

  it("mostra erro cadastral com recarga e bloqueia ações de gestão até o catálogo ser verificável", () => {
    const onReload = vi.fn();
    const container = renderWorkspace({ registryError: "Falha sintética no catálogo", onReload });

    expect(container.querySelector(".integrated-lots-registry-alert")?.textContent).toContain("Falha sintética no catálogo");
    expect(container.querySelector(".integrated-lots-heading-actions .integrated-lots-new-button")).toBeNull();
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-registry-alert button")!);
    expect(onReload).toHaveBeenCalledOnce();
  });

  it("focaliza o cadastro, prende Tab e Shift+Tab e restaura o acionador ao fechar", () => {
    const container = renderWorkspace({ canManageLots: true });
    const opener = container.querySelector<HTMLButtonElement>(".integrated-lots-heading-actions .integrated-lots-new-button")!;
    opener.focus();
    clickElement(opener);
    const dialog = getRegistryDialog()!;
    const firstField = dialog.querySelector<HTMLInputElement>("input")!;
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')];

    expect(document.activeElement).toBe(firstField);
    expect(container.querySelector(".integrated-lots-workspace-content")?.hasAttribute("inert")).toBe(true);
    expect(container.hasAttribute("inert")).toBe(true);
    opener.focus();
    expect(document.activeElement).toBe(firstField);
    focusable[0].focus();
    const shiftTab = keyDown(dialog, "Tab", { shiftKey: true });
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[focusable.length - 1]);
    const tab = keyDown(dialog, "Tab");
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[0]);

    keyDown(dialog, "Escape");
    expect(getRegistryDialog()).toBeNull();
    expect(container.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener);

    clickElement(opener);
    const cancel = getRegistryDialog()!.querySelector<HTMLButtonElement>(".integrated-lot-registry-cancel")!;
    clickElement(cancel);
    expect(document.activeElement).toBe(opener);
  });

  it("fecha o cadastro e limpa o retorno ao ocultar a workspace", () => {
    const container = renderWorkspace({ canManageLots: true });
    const opener = container.querySelector<HTMLButtonElement>(".integrated-lots-heading-actions .integrated-lots-new-button")!;
    const focusSpy = vi.spyOn(opener, "focus");
    opener.focus();
    clickElement(opener);
    expect(getRegistryDialog()).not.toBeNull();
    const focusCallsBeforeHide = focusSpy.mock.calls.length;

    rerenderWorkspace(container, { canManageLots: true, isVisible: false });
    expect(getRegistryDialog()).toBeNull();
    expect(focusSpy).toHaveBeenCalledTimes(focusCallsBeforeHide);
    rerenderWorkspace(container, { canManageLots: true, isVisible: true });
    expect(getRegistryDialog()).toBeNull();
  });

  it("cadastra um lote classificado sem alterar a geometria e envia situação/versionamento ao callback persistente", async () => {
    const onSaveLot = vi.fn(async () => undefined);
    const container = renderWorkspace({
      canManageLots: true,
      lotTypes: [{ code: "ESCOLA", label: "Escola" }],
      onSaveLot,
    });
    const opener = container.querySelector<HTMLButtonElement>(".integrated-lots-heading-actions .integrated-lots-new-button")!;
    opener.focus();
    clickElement(opener);
    const dialog = getRegistryDialog()!;
    const inputs = [...dialog.querySelectorAll<HTMLInputElement>("input")];
    setSearchValue(inputs[0], "PM-001");
    setSearchValue(inputs[1], "Escola Municipal Sintética");
    const selects = [...dialog.querySelectorAll<HTMLSelectElement>("select")];
    setSelectValue(selects[0], "ESCOLA");
    setSelectValue(selects[1], "CONFIRMADO");
    setSelectValue(selects[2], "synthetic-lot-001");

    await act(async () => {
      dialog.querySelector<HTMLFormElement>("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(onSaveLot).toHaveBeenCalledWith(expect.objectContaining({
      lotId: null,
      mapLotId: "synthetic-lot-001",
      registryCode: "PM-001",
      cadastralLabel: "Escola Municipal Sintética",
      propertyTypeCode: "ESCOLA",
      registrationStatus: "CONFIRMADO",
      expectedVersion: null,
    }));
    expect(getRegistryDialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("não pré-preenche fallbacks de apresentação como valores cadastrais", () => {
    const lotWithoutSourceValues = {
      ...syntheticLots[0],
      label: "Lote sem identificação",
      block: "Não identificado",
      number: "Não identificado",
      street: "Não identificado",
      neighborhood: "Não identificado",
    };
    const container = renderWorkspace({
      lots: [lotWithoutSourceValues],
      canManageLots: true,
      initialFocusedLotId: lotWithoutSourceValues.id,
    });
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-registry-actions button")!);
    const dialog = getRegistryDialog()!;

    expect([...dialog.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value))
      .toEqual(["", "", "", "", "", ""]);
  });

  it("pré-preenche somente metadados brutos disponíveis para revisão cadastral", () => {
    const lotWithSourceValues = {
      ...syntheticLots[0],
      label: "Lote sem identificação",
      block: "Não identificado",
      number: "Não identificado",
      street: "Não identificado",
      neighborhood: "Não identificado",
      sourceCadastralLabel: "Lote 21",
      sourceBlockReference: "Quadra B",
      sourceStreetName: "Rua de Origem",
      sourceNeighborhoodName: "Centro",
    };
    const container = renderWorkspace({
      lots: [lotWithSourceValues],
      canManageLots: true,
      initialFocusedLotId: lotWithSourceValues.id,
    });
    clickElement(container.querySelector<HTMLButtonElement>(".integrated-lots-registry-actions button")!);
    const dialog = getRegistryDialog()!;

    expect([...dialog.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value))
      .toEqual(["", "Lote 21", "Quadra B", "", "Rua de Origem", "Centro"]);
  });

  it("vincula cadastro existente à geometria focada sem criar correspondência presumida", async () => {
    const existingRegistryLot = {
      ...syntheticLots[2],
      id: "synthetic-registry-001",
      label: "Cadastro municipal sintético",
      mapLotId: null,
      registry: {
        id: "synthetic-registry-001",
        mapLotId: null,
        registryCode: "CAD-001",
        cadastralLabel: "Cadastro municipal sintético",
        blockReference: "Q-S3",
        streetName: "Rua de Teste",
        addressNumber: "303",
        neighborhoodName: "Bairro Sintético",
        propertyTypeCode: null,
        registrationStatus: "PENDENTE" as const,
        version: 2,
      },
    };
    const onSaveLot = vi.fn(async () => undefined);
    const container = renderWorkspace({
      lots: [syntheticLots[0], existingRegistryLot],
      canManageLots: true,
      lotTypes: [{ code: "COMERCIO", label: "Comércio" }],
      onSaveLot,
      initialFocusedLotId: syntheticLots[0].id,
    });
    const linkChoice = container.querySelector<HTMLSelectElement>('[aria-label="Cadastro sem geometria para vincular"]')!;
    setSelectValue(linkChoice, "synthetic-registry-001");
    clickElement([...container.querySelectorAll<HTMLButtonElement>(".integrated-lots-link-existing button")]
      .find((button) => button.textContent?.includes("Vincular à geometria focada"))!);
    const dialog = getRegistryDialog()!;

    await act(async () => {
      dialog.querySelector<HTMLFormElement>("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(onSaveLot).toHaveBeenCalledWith(expect.objectContaining({
      lotId: "synthetic-registry-001",
      mapLotId: syntheticLots[0].id,
      expectedVersion: 2,
    }));
  });
});
