import { describe, expect, it } from "vitest";
import {
  fitGeometryToViewport,
  getDxfLayerKey,
  getGeometryBounds,
  getLotGeometryBounds,
  mergeSelectedLotKeys,
  normalizeDxfLayerName,
  selectLotKeysInRect,
  zoomMapViewAtOffset,
  type MapGeometryBounds,
  type MapLotPoint,
} from "../components/mapLogic";

const fullMapBounds: MapGeometryBounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
const focusedRectangle: readonly MapLotPoint[] = [[20, 30], [40, 30], [40, 50], [20, 50]];

describe("limites e validação de geometrias territoriais", () => {
  it("calcula bounds inclusivos para coordenadas de borda e negativas", () => {
    expect(getGeometryBounds([[-5, -10], [5, -10], [5, 0], [-5, 0]])).toEqual({
      minX: -5,
      minY: -10,
      maxX: 5,
      maxY: 0,
    });
  });

  it("retorna null para geometria ausente, vazia ou com coordenadas inválidas", () => {
    expect(getGeometryBounds(undefined)).toBeNull();
    expect(getGeometryBounds(null)).toBeNull();
    expect(getGeometryBounds([])).toBeNull();
    expect(getGeometryBounds([[0, 0], [Number.NaN, 1], [1, 0]])).toBeNull();
    expect(getGeometryBounds([[0, 0], [Number.POSITIVE_INFINITY, 1], [1, 0]])).toBeNull();
  });

  it("aceita polígonos com área e rejeita geometrias incompletas ou degeneradas", () => {
    expect(getLotGeometryBounds(focusedRectangle)).toEqual({ minX: 20, minY: 30, maxX: 40, maxY: 50 });
    expect(getLotGeometryBounds([[0, 0], [1, 1]])).toBeNull();
    expect(getLotGeometryBounds([[0, 0], [1, 1], [2, 2]])).toBeNull();
    expect(getLotGeometryBounds([[0, 0], [1, 0], [Number.NaN, 1]])).toBeNull();
  });
});

describe("enquadramento pelo viewport", () => {
  it("calcula zoom e pan para centralizar a geometria com margem em pixels", () => {
    const result = fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 500, height: 400 }, {
      marginPx: 20,
      minZoom: 0.5,
      maxZoom: 20,
    });

    expect(result?.zoom).toBeCloseTo(4.5);
    expect(result?.pan.x).toBeCloseTo(360);
    expect(result?.pan.y).toBeCloseTo(180);
  });

  it("mantém bounds de borda centralizados e respeita o zoom mínimo configurado", () => {
    const result = fitGeometryToViewport(
      [[0, 0], [100, 0], [100, 100], [0, 100]],
      fullMapBounds,
      { width: 100, height: 100 },
      { marginPx: 10, minZoom: 0.65, maxZoom: 64 },
    );

    expect(result?.zoom).toBeCloseTo(0.8);
    expect(result?.pan).toEqual({ x: 0, y: 0 });

    const clampedAtMinimum = fitGeometryToViewport(
      [[0, 0], [100, 0], [100, 100], [0, 100]],
      fullMapBounds,
      { width: 100, height: 100 },
      { marginPx: 10, minZoom: 2, maxZoom: 8 },
    );
    expect(clampedAtMinimum?.zoom).toBe(2);
  });

  it("limita o zoom máximo ao focar um lote pequeno", () => {
    const tinyLot: readonly MapLotPoint[] = [[50, 50], [50.1, 50], [50.1, 50.1], [50, 50.1]];
    const result = fitGeometryToViewport(tinyLot, fullMapBounds, { width: 100, height: 100 }, {
      marginPx: 10,
      minZoom: 0.65,
      maxZoom: 10,
    });

    expect(result?.zoom).toBe(10);
  });

  it("não retorna transformação para viewport, bounds ou geometria inválidos", () => {
    expect(fitGeometryToViewport(undefined, fullMapBounds, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport([[0, 0], [1, 1]], fullMapBounds, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, null, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 0, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 100, height: 100 }, { marginPx: 50 })).toBeNull();
  });

  it("mantém zoom e pan finitos diante de entradas inválidas e limita extremos", () => {
    expect(zoomMapViewAtOffset({ zoom: 1, pan: { x: 0, y: 0 } }, 100, { x: 0, y: 0 }).zoom).toBe(64);
    expect(zoomMapViewAtOffset({ zoom: 1, pan: { x: 0, y: 0 } }, 0.0001, { x: 0, y: 0 }).zoom).toBe(0.65);
    expect(zoomMapViewAtOffset(
      { zoom: 0, pan: { x: Number.NaN, y: Number.POSITIVE_INFINITY } },
      Number.NaN,
      { x: Number.NaN, y: Number.POSITIVE_INFINITY },
    )).toEqual({ zoom: 1, pan: { x: 0, y: 0 } });
  });
});

describe("normalização de camadas DXF", () => {
  it("normaliza caixa, espaços e separadores sem alterar o nome original", () => {
    const original = "  Lotes__Urbanos  ";
    expect(normalizeDxfLayerName(original)).toBe("lotes urbanos");
    expect(getDxfLayerKey("Lotes-Urbanos")).toBe(getDxfLayerKey(original));
    expect(original).toBe("  Lotes__Urbanos  ");
  });

  it("mantém diacríticos no nome normalizado e trata camadas sem nome", () => {
    expect(normalizeDxfLayerName("Sistema-Viário")).toBe("sistema viário");
    expect(getDxfLayerKey("Sistema-Viário")).toBe("dxf:sistema%20vi%C3%A1rio");
    expect(normalizeDxfLayerName(null)).toBe("");
    expect(getDxfLayerKey("   ")).toBe("dxf:unnamed");
  });
});

describe("seleção múltipla da aba Mapa territorial", () => {
  it("combina sem duplicar, substitui e limpa a seleção", () => {
    expect(mergeSelectedLotKeys(["synthetic-a"], ["synthetic-b", "synthetic-b"], true)).toEqual([
      "synthetic-a",
      "synthetic-b",
    ]);
    expect(mergeSelectedLotKeys(["synthetic-a", "synthetic-b"], ["synthetic-b", "synthetic-c"], false)).toEqual([
      "synthetic-b",
      "synthetic-c",
    ]);
    expect(mergeSelectedLotKeys(["synthetic-a", "synthetic-b"], [], false)).toEqual([]);
  });

  it("preserva seleção window e crossing de polígonos sintéticos", () => {
    const polygons = [
      { key: "synthetic-inside", points: [[1, 1], [4, 1], [4, 4], [1, 4]] as MapLotPoint[] },
      { key: "synthetic-crossing", points: [[7, 1], [10, 1], [10, 4], [7, 4]] as MapLotPoint[] },
    ];
    const rect = { left: 0, top: 0, right: 8, bottom: 8 };

    expect(selectLotKeysInRect(polygons, rect, "window")).toEqual(["synthetic-inside"]);
    expect(selectLotKeysInRect(polygons, rect, "crossing")).toEqual(["synthetic-inside", "synthetic-crossing"]);
  });
});
