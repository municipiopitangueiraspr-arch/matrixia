// @vitest-environment jsdom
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

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { supabaseFromMock, responseFixtures } = vi.hoisted(() => {
  const responses: Record<string, { data: unknown[]; error: null }> = {};
  const from = vi.fn((tableName: string) => {
    const query: Record<string, any> = {};
    const result = () => responses[tableName] || { data: [], error: null };
    const chain = () => query;
    query.select = chain;
    query.eq = chain;
    query.is = chain;
    query.order = chain;
    query.limit = chain;
    query.update = chain;
    query.range = () => Promise.resolve(result());
    query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
    return query;
  });
  return { supabaseFromMock: from, responseFixtures: responses };
});

vi.mock("@/lib/supabase", () => ({
  supabase: { from: supabaseFromMock },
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
  responseFixtures.census_households = { data: [], error: null };
  responseFixtures.census_families = { data: [], error: null };
  responseFixtures.census_citizens = { data: [], error: null };
  responseFixtures.census_family_members = { data: [], error: null };
  responseFixtures.pessoa_identificadores = { data: [], error: null };
  responseFixtures.census_territory_map_lots = { data: makePublishedLotRows(), error: null };
  responseFixtures.census_map_dxf_entities = { data: [], error: null };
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

beforeEach(() => {
  seedSyntheticResponses();
  supabaseFromMock.mockClear();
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
    const lotsNavigation = [...container.querySelectorAll<HTMLButtonElement>(".integrated-sidebar button")]
      .find((button) => button.getAttribute("aria-label") === "Lotes")!;
    clickElement(lotsNavigation);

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
  });
});
