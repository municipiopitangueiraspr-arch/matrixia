import { describe, expect, it } from "vitest";
import type { DxfMapEntity } from "./mapLogic";
import {
  createTerritoryDxfMapFeatures,
  createTerritoryMapFeatureLoadState,
  createTerritoryMapLayers,
  describeTerritoryFeatureGeometry,
  getTerritoryFeatureCoordinates,
} from "./territoryMapFeatures";

const versionId = "synthetic-version-2026-a";
const syntheticEntities: DxfMapEntity[] = [
  {
    entity_index: 0,
    entity_type: "LWPOLYLINE",
    layer_name: "Edificações",
    handle: "A-AREA",
    metadata: { closed: true },
    geometry: [[0, 0], [10, 0], [10, 8], [0, 8]],
    insertion_point: null,
  },
  {
    entity_index: 1,
    entity_type: "LINE",
    layer_name: "Sistema Viário",
    handle: "B-LINE",
    geometry: [[20, 5], [30, 5]],
    insertion_point: null,
  },
  {
    entity_index: 2,
    entity_type: "LWPOLYLINE",
    layer_name: "Sistema Viário",
    geometry: [[20, 10], [25, 15], [30, 10]],
    insertion_point: null,
  },
  {
    entity_index: 3,
    entity_type: "POINT",
    layer_name: "Postes",
    geometry: null,
    insertion_point: [40, 40],
  },
  {
    entity_index: 4,
    entity_type: "INSERT",
    layer_name: "Blocos",
    geometry: [[500_000, 500_000], [501_000, 500_000], [501_000, 501_000]],
    insertion_point: [50, 50],
  },
  {
    entity_index: 5,
    entity_type: "MTEXT",
    layer_name: "Quadras_Point",
    text_content: "Q-01\\P Jardim sintético",
    geometry: null,
    insertion_point: [60, 60],
  },
  {
    entity_index: 6,
    entity_type: "TEXT",
    layer_name: "Anotações",
    text_content: "   ",
    geometry: null,
    insertion_point: [70, 70],
  },
  {
    entity_index: 7,
    entity_type: "CIRCLE",
    layer_name: "Tipo não suportado",
    geometry: [[1_000_000, 1_000_000], [1_001_000, 1_000_000], [1_001_000, 1_001_000]],
    insertion_point: [1_000_500, 1_000_500],
  },
  {
    entity_index: 8,
    entity_type: "LINE",
    layer_name: "Geometria inválida",
    geometry: [[0, 0], [Number.NaN, 10], [10, 20]],
    insertion_point: null,
  },
  {
    entity_index: 9,
    entity_type: "LWPOLYLINE",
    layer_name: "Lotes Urbanos",
    metadata: { closed: true },
    geometry: [[100, 100], [110, 100], [110, 110], [100, 110]],
    insertion_point: null,
  },
];

describe("read model do visualizador territorial", () => {
  it("classifica somente geometrias observadas e preserva tipos sem representação inventada", () => {
    const features = createTerritoryDxfMapFeatures(versionId, syntheticEntities);
    const byIndex = new Map(features.map((feature) => [feature.entityIndex, feature]));

    expect(features.map((feature) => feature.entityIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(byIndex.get(0)?.geometry).toEqual({ kind: "area", coordinates: syntheticEntities[0].geometry });
    expect(byIndex.get(1)?.geometry).toEqual({ kind: "line", coordinates: syntheticEntities[1].geometry });
    expect(byIndex.get(2)?.geometry).toEqual({ kind: "line", coordinates: syntheticEntities[2].geometry });
    expect(byIndex.get(3)?.geometry).toEqual({ kind: "point", coordinate: [40, 40] });
    expect(byIndex.get(4)?.geometry).toEqual({ kind: "insertion", coordinate: [50, 50] });
    expect(getTerritoryFeatureCoordinates(byIndex.get(4)!)).toEqual([[50, 50]]);
    expect(byIndex.get(5)?.geometry).toEqual({ kind: "text", anchor: [60, 60], text: "Q-01\\P Jardim sintético" });
    expect(byIndex.get(6)?.geometry).toEqual({ kind: "insertion", coordinate: [70, 70] });
    expect(byIndex.get(7)?.geometry).toBeNull();
    expect(byIndex.get(7)?.location).toBeNull();
    expect(byIndex.get(8)?.geometry).toBeNull();
    expect(byIndex.get(8)?.location).toBeNull();
    expect(byIndex.get(9)).toBeUndefined();
  });

  it("usa identidade por versão e índice e registra procedência sem converter referências em IDs globais", () => {
    const first = createTerritoryDxfMapFeatures(versionId, [syntheticEntities[0]])[0];
    const second = createTerritoryDxfMapFeatures("synthetic-version-2026-b", [syntheticEntities[0]])[0];

    expect(first.id).toBe(`${versionId}:dxf:0`);
    expect(first.source).toMatchObject({
      kind: "versioned-dxf-entity",
      importId: versionId,
      entityIndex: 0,
      handle: "A-AREA",
      layerName: "Edificações",
      entityType: "LWPOLYLINE",
    });
    expect(second.id).not.toBe(first.id);
    expect(createTerritoryDxfMapFeatures("  ", syntheticEntities)).toEqual([]);
  });

  it("nunca encurta uma linha removendo vértices inválidos e descreve geometria ausente", () => {
    const [invalid, circle] = createTerritoryDxfMapFeatures(versionId, [syntheticEntities[8], syntheticEntities[7]]);

    expect(invalid.geometry).toBeNull();
    expect(describeTerritoryFeatureGeometry(invalid)).toBe("Geometria/localização indisponível");
    expect(circle.geometry).toBeNull();
    expect(getTerritoryFeatureCoordinates(circle)).toBeNull();
  });

  it("deriva camadas por entidade real, conta renderizáveis e mantém todas desligadas por padrão", () => {
    const features = createTerritoryDxfMapFeatures(versionId, syntheticEntities);
    const layers = createTerritoryMapLayers(syntheticEntities, features, new Set(), (name) => `color:${name}`);
    const byName = new Map(layers.map((layer) => [layer.label, layer]));

    expect(byName.get("Sistema Viário")).toMatchObject({ entityCount: 2, renderableFeatureCount: 2, visible: false, availability: "ready" });
    expect(byName.get("Tipo não suportado")).toMatchObject({ entityCount: 1, renderableFeatureCount: 0, visible: false, availability: "no-renderable-features" });
    expect(byName.get("Lotes Urbanos")).toBeUndefined();
    expect(layers.every((layer) => !layer.visible)).toBe(true);
    expect(byName.get("Edificações")?.color).toBe("color:Edificações");
  });

  it("projeta carregamento paginado e erro com a versão e contagens explícitas", () => {
    const loading = createTerritoryMapFeatureLoadState(versionId, {
      status: "loading",
      data: null,
      error: null,
      progress: { pagesLoaded: 2, entitiesLoaded: 1_200 },
    }, []);
    const ready = createTerritoryMapFeatureLoadState(versionId, {
      status: "ready",
      data: syntheticEntities,
      error: null,
      progress: { pagesLoaded: 3, entitiesLoaded: 1_201 },
    }, createTerritoryDxfMapFeatures(versionId, syntheticEntities));
    const failed = createTerritoryMapFeatureLoadState(versionId, {
      status: "error",
      data: null,
      error: "falha sintética",
      progress: { pagesLoaded: 1, entitiesLoaded: 1_000 },
    }, []);

    expect(loading).toMatchObject({ versionId, state: { status: "loading", progress: { pagesLoaded: 2, entitiesLoaded: 1_200 } }, loadedPages: 2, loadedEntities: 1_200 });
    expect(ready).toMatchObject({ versionId, state: { status: "ready" }, loadedPages: 3, loadedEntities: 1_201 });
    expect(failed).toMatchObject({ versionId, state: { status: "error", error: "falha sintética" }, loadedPages: 1, loadedEntities: 1_000 });
  });
});
