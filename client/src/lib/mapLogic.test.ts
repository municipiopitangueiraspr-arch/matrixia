import { describe, expect, it } from "vitest";
import {
  assignLotsToZone,
  decodeDxfBytes,
  fitMapFeatureToViewport,
  fitGeometryToViewport,
  getMapWheelZoomFactor,
  getDxfLayerKey,
  getDxfLayerPresentationLabel,
  getGeometryBounds,
  getLotGeometryBounds,
  mergeSelectedLotKeys,
  normalizeDxfLayerName,
  parseDxfLotBoundaries,
  prepareDraftLotsForImport,
  summarizeDxfEntities,
  selectLotKeysInRect,
  zoomMapViewAtOffset,
  type MapGeometryBounds,
  type MapLotPoint,
} from "../components/mapLogic";

const fullMapBounds: MapGeometryBounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
const focusedRectangle: readonly MapLotPoint[] = [[20, 30], [40, 30], [40, 50], [20, 50]];

function getScreenBoundsAfterFit(
  geometry: readonly MapLotPoint[],
  mapBounds: MapGeometryBounds,
  viewport: { width: number; height: number },
  view: { zoom: number; pan: { x: number; y: number } },
) {
  const bounds = getGeometryBounds(geometry)!;
  const scale = Math.min(
    viewport.width / (mapBounds.maxX - mapBounds.minX),
    viewport.height / (mapBounds.maxY - mapBounds.minY),
  ) * view.zoom;
  const mapCenterX = (mapBounds.minX + mapBounds.maxX) / 2;
  const mapCenterY = (mapBounds.minY + mapBounds.maxY) / 2;
  const targetCenterX = (bounds.minX + bounds.maxX) / 2;
  const targetCenterY = (bounds.minY + bounds.maxY) / 2;
  const centerX = viewport.width / 2 + (targetCenterX - mapCenterX) * scale + view.pan.x;
  const centerY = viewport.height / 2 + (targetCenterY - mapCenterY) * scale + view.pan.y;
  const width = (bounds.maxX - bounds.minX) * scale;
  const height = (bounds.maxY - bounds.minY) * scale;
  return { left: centerX - width / 2, right: centerX + width / 2, top: centerY - height / 2, bottom: centerY + height / 2, centerX, centerY };
}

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

  it("atinge o limite global de zoom para um lote diminuto sem sair do viewport", () => {
    const tinyLot: readonly MapLotPoint[] = [[50, 50], [50.1, 50], [50.1, 50.1], [50, 50.1]];
    const viewport = { width: 100, height: 100 };
    const marginPx = 10;
    const result = fitGeometryToViewport(tinyLot, fullMapBounds, viewport, {
      marginPx: 10,
      minZoom: 0.65,
      targetOccupancy: 0.45,
    });

    expect(result?.zoom).toBe(64);
    const screenBounds = getScreenBoundsAfterFit(tinyLot, fullMapBounds, viewport, result!);
    expect(screenBounds.left).toBeGreaterThanOrEqual(marginPx);
    expect(screenBounds.right).toBeLessThanOrEqual(viewport.width - marginPx);
    expect(screenBounds.top).toBeGreaterThanOrEqual(marginPx);
    expect(screenBounds.bottom).toBeLessThanOrEqual(viewport.height - marginPx);
  });

  it.each([
    { name: "lote comum", geometry: focusedRectangle },
    { name: "lote muito alongado horizontalmente", geometry: [[5, 45], [95, 45], [95, 55], [5, 55]] as const },
    { name: "lote muito alongado verticalmente", geometry: [[45, 5], [55, 5], [55, 95], [45, 95]] as const },
    { name: "lote junto às bordas do mapa", geometry: [[0, 40], [100, 40], [100, 60], [0, 60]] as const },
  ])("enquadra $name com ocupação visível, centralização e margem", ({ geometry }) => {
    const viewport = { width: 744, height: 553 };
    const marginPx = 24;
    const targetOccupancy = 0.45;
    const result = fitGeometryToViewport(geometry, fullMapBounds, viewport, { marginPx, targetOccupancy });
    expect(result).not.toBeNull();

    const screenBounds = getScreenBoundsAfterFit(geometry, fullMapBounds, viewport, result!);
    const bounds = getGeometryBounds(geometry)!;
    const availableWidth = viewport.width - marginPx * 2;
    const availableHeight = viewport.height - marginPx * 2;
    const widthFitScale = availableWidth / (bounds.maxX - bounds.minX);
    const heightFitScale = availableHeight / (bounds.maxY - bounds.minY);
    const limitingAxis = widthFitScale <= heightFitScale ? "width" : "height";
    const occupancy = limitingAxis === "width"
      ? (screenBounds.right - screenBounds.left) / viewport.width
      : (screenBounds.bottom - screenBounds.top) / viewport.height;

    expect(occupancy).toBeGreaterThanOrEqual(0.35);
    expect(occupancy).toBeLessThanOrEqual(0.55);
    expect(screenBounds.centerX).toBeCloseTo(viewport.width / 2);
    expect(screenBounds.centerY).toBeCloseTo(viewport.height / 2);
    expect(screenBounds.left).toBeGreaterThanOrEqual(marginPx);
    expect(screenBounds.right).toBeLessThanOrEqual(viewport.width - marginPx);
    expect(screenBounds.top).toBeGreaterThanOrEqual(marginPx);
    expect(screenBounds.bottom).toBeLessThanOrEqual(viewport.height - marginPx);
  });

  it("preserva o enquadramento seguro quando o zoom mínimo excede o permitido pela margem", () => {
    const viewport = { width: 100, height: 100 };
    const result = fitGeometryToViewport(
      [[0, 0], [100, 0], [100, 100], [0, 100]],
      fullMapBounds,
      viewport,
      { marginPx: 10, minZoom: 2, maxZoom: 8, targetOccupancy: 0.45 },
    );

    expect(result?.zoom).toBeCloseTo(0.36);
    const screenBounds = getScreenBoundsAfterFit([[0, 0], [100, 0], [100, 100], [0, 100]], fullMapBounds, viewport, result!);
    expect(screenBounds.left).toBeCloseTo(32);
    expect(screenBounds.right).toBeCloseTo(68);
    expect(screenBounds.top).toBeCloseTo(32);
    expect(screenBounds.bottom).toBeCloseTo(68);
  });

  it("enquadra uma linha horizontal real sem exigir polígono e mantém seu centro no viewport", () => {
    const line: readonly MapLotPoint[] = [[20, 40], [80, 40]];
    const viewport = { width: 744, height: 553 };
    const result = fitMapFeatureToViewport(line, fullMapBounds, viewport, { targetOccupancy: 0.45 });

    expect(result).not.toBeNull();
    const bounds = getGeometryBounds(line)!;
    const mapCenterX = (fullMapBounds.minX + fullMapBounds.maxX) / 2;
    const mapCenterY = (fullMapBounds.minY + fullMapBounds.maxY) / 2;
    const scale = Math.min(viewport.width / 100, viewport.height / 100) * result!.zoom;
    const centerX = viewport.width / 2 + ((bounds.minX + bounds.maxX) / 2 - mapCenterX) * scale + result!.pan.x;
    const centerY = viewport.height / 2 + ((bounds.minY + bounds.maxY) / 2 - mapCenterY) * scale + result!.pan.y;
    expect(centerX).toBeCloseTo(viewport.width / 2);
    expect(centerY).toBeCloseTo(viewport.height / 2);
    expect(scale * (bounds.maxX - bounds.minX)).toBeGreaterThan(100);
  });

  it("localiza um ponto isolado sem fabricar contorno e limita o zoom", () => {
    const point: readonly MapLotPoint[] = [[75, 25]];
    const result = fitMapFeatureToViewport(point, fullMapBounds, { width: 480, height: 320 }, { targetOccupancy: 0.45 });

    expect(result).not.toBeNull();
    expect(result!.zoom).toBeGreaterThan(0.65);
    expect(result!.zoom).toBeLessThanOrEqual(64);
    const screen = getScreenBoundsAfterFit(point, fullMapBounds, { width: 480, height: 320 }, result!);
    expect(screen.centerX).toBeCloseTo(240);
    expect(screen.centerY).toBeCloseTo(160);
  });

  it("não retorna transformação para viewport, bounds ou geometria inválidos", () => {
    expect(fitGeometryToViewport(undefined, fullMapBounds, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport([[0, 0], [1, 1]], fullMapBounds, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, null, { width: 100, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 0, height: 100 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 100, height: 100 }, { marginPx: 50 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 100, height: 100 }, { targetOccupancy: 0 })).toBeNull();
    expect(fitGeometryToViewport(focusedRectangle, fullMapBounds, { width: 100, height: 100 }, { targetOccupancy: 1.1 })).toBeNull();
    expect(fitMapFeatureToViewport(undefined, fullMapBounds, { width: 100, height: 100 })).toBeNull();
    expect(fitMapFeatureToViewport([[0, 0], [1, 1]], null, { width: 100, height: 100 })).toBeNull();
    expect(fitMapFeatureToViewport([[0, 0]], fullMapBounds, { width: 0, height: 100 })).toBeNull();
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

  it("mantém a coordenada sob o cursor fixa no zoom da roda", () => {
    const initial = { zoom: 2, pan: { x: 34, y: -18 } };
    const anchor = { x: 137, y: -62 };
    const factor = getMapWheelZoomFactor(-80);
    const before = { x: (anchor.x - initial.pan.x) / initial.zoom, y: (anchor.y - initial.pan.y) / initial.zoom };
    const next = zoomMapViewAtOffset(initial, factor, anchor);
    const after = { x: (anchor.x - next.pan.x) / next.zoom, y: (anchor.y - next.pan.y) / next.zoom };

    expect(next.zoom).toBeGreaterThan(initial.zoom);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("normaliza modos de rolagem e ignora deltas inválidos", () => {
    expect(getMapWheelZoomFactor(0)).toBe(1);
    expect(getMapWheelZoomFactor(Number.NaN)).toBe(1);
    expect(getMapWheelZoomFactor(-1, 1)).toBeCloseTo(getMapWheelZoomFactor(-16, 0));
    expect(getMapWheelZoomFactor(1, 2, 800)).toBeCloseTo(getMapWheelZoomFactor(300, 0));
    expect(getMapWheelZoomFactor(-1_000)).toBeLessThan(2);
  });
});

describe("extração DXF sem associação textual presumida", () => {
  it("só vincula rótulos internos ao polígono e preserva textos próximos sem classificar por proximidade", () => {
    const dxf = [
      "0", "SECTION", "2", "ENTITIES",
      "0", "LWPOLYLINE", "5", "A1", "8", "Lotes_Urbanos", "70", "1",
      "10", "0", "20", "0", "10", "10", "20", "0", "10", "10", "20", "10", "10", "0", "20", "10",
      "0", "MTEXT", "8", "Lotes_Urbanos", "1", "LOTE-01", "10", "5", "20", "5",
      "0", "MTEXT", "8", "Sistema_Viario", "1", "Rua Central", "10", "5", "20", "5",
      "0", "MTEXT", "8", "Quadras_Point", "1", "Q1 Jardim", "10", "5", "20", "5",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const parsed = parseDxfLotBoundaries(dxf);

    expect(parsed.lots).toHaveLength(1);
    expect(parsed.lots[0]).toMatchObject({
      label: "LOTE-01",
      cadastral_label: "LOTE-01",
      street_name: null,
      neighborhood_name: null,
      block_reference: null,
    });
    expect(parsed.entities.filter((entity) => entity.entity_type === "MTEXT")).toHaveLength(3);
  });
});

describe("semântica de importação DXF — fase quatro", () => {
  it("decodifica codepage declarada e preserva MTEXT bruto e escapes Unicode", () => {
    const dxf = [
      "0", "SECTION", "2", "HEADER", "9", "$DWGCODEPAGE", "3", "ANSI_1252", "0", "ENDSEC",
      "0", "SECTION", "2", "ENTITIES", "0", "MTEXT", "5", "AA", "8", "Quadras_Point", "1", "ÁÉÊÍÓÔÚÇ", "3", " \\U+00E9\\P\\C1;Jardim\\~", "10", "2", "20", "3", "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const encoded = Uint8Array.from([...dxf].map((character) => character.charCodeAt(0)));
    const decoded = decodeDxfBytes(encoded);
    const parsed = parseDxfLotBoundaries(decoded.text, decoded);
    const annotation = parsed.entities[0];

    expect(decoded).toMatchObject({ codePage: "ANSI_1252", encoding: "windows-1252" });
    expect(annotation.text_content).toBe("ÁÉÊÍÓÔÚÇ é Jardim");
    expect(annotation.raw_text_content).toBe("ÁÉÊÍÓÔÚÇ \\U+00E9\\P\\C1;Jardim\\~");
    expect(annotation.metadata).toMatchObject({ encoding: "windows-1252", code_page: "ANSI_1252" });
  });

  it("fecha a geometria de polilinha e interpreta fronteira HATCH sem inventar lotes fora da camada", () => {
    const dxf = [
      "0", "SECTION", "2", "ENTITIES",
      "0", "LWPOLYLINE", "5", "A1", "8", "Lotes_Urbanos", "70", "1", "90", "4", "10", "0", "20", "0", "10", "10", "20", "0", "10", "10", "20", "10", "10", "0", "20", "10",
      "0", "HATCH", "5", "A2", "8", "Edificacoes", "92", "3", "72", "0", "73", "1", "93", "4", "10", "20", "20", "20", "10", "30", "20", "20", "10", "30", "20", "30", "10", "20", "20", "30", "97", "0",
      "0", "POINT", "5", "A3", "8", "Camada_Desconhecida", "10", "4", "20", "5",
      "0", "LINE", "5", "A4", "8", "Sistema_Viario", "10", "0", "20", "0", "11", "1", "21", "1",
      "0", "INSERT", "5", "A5", "8", "Quadras_Point", "2", "BLOCO", "10", "7", "20", "8",
      "0", "ENDSEC", "0", "EOF",
    ].join("\n");
    const parsed = parseDxfLotBoundaries(dxf);

    expect(parsed.lots).toHaveLength(1);
    expect(parsed.entities[0].geometry?.[0]).toEqual(parsed.entities[0].geometry?.at(-1));
    expect(parsed.entities[1]).toMatchObject({ entity_type: "HATCH", geometry: [[20, 20], [30, 20], [30, 30], [20, 30]], metadata: { closed: true, shape_kind: "hatch-boundary-polyline" } });
    expect(parsed.entities[2]).toMatchObject({ entity_type: "POINT", layer_name: "Camada_Desconhecida", handle: "A3", insertion_point: [4, 5] });
    expect(parsed.entities[3]).toMatchObject({ entity_type: "LINE", layer_name: "Sistema_Viario", geometry: [[0, 0], [1, 1]] });
    expect(parsed.entities[4]).toMatchObject({ entity_type: "INSERT", layer_name: "Quadras_Point", handle: "A5", insertion_point: [7, 8] });
  });

  it("separa as 11.364 entidades não-lote de geometria de lote inválida", () => {
    const valid = Array.from({ length: 1567 }, (_, index) => ({
      entity_index: index, entity_type: "LWPOLYLINE", layer_name: "Lotes_Urbanos", handle: `L${index}`,
      text_content: null, insertion_point: null, geometry: [[0, 0], [1, 0], [1, 1]], raw_pairs: [], metadata: { closed: true },
    }));
    const other = Array.from({ length: 11364 }, (_, index) => ({
      entity_index: 1567 + index, entity_type: index % 2 ? "MTEXT" : "POINT", layer_name: "Camada_Desconhecida",
      handle: `O${index}`, text_content: null, insertion_point: [0, 0] as [number, number], geometry: null, raw_pairs: [], metadata: {},
    }));
    const summary = summarizeDxfEntities([...valid, ...other], 1567);

    expect(summary).toMatchObject({ totalEntities: 12931, lotCandidates: 1567, validLotPolygons: 1567, invalidLotGeometries: 0, otherEntities: 11364 });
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

  it("apresenta rótulos úteis para camadas conhecidas e preserva nomes de origem desconhecidos", () => {
    expect(getDxfLayerPresentationLabel("Edificações")).toBe("Edificações (DXF)");
    expect(getDxfLayerPresentationLabel("  QUADRAS_Point ")).toBe("Pontos de quadra (DXF)");
    expect(getDxfLayerPresentationLabel("Sistema_Viario")).toBe("Sistema viário (DXF)");
    expect(getDxfLayerPresentationLabel("Sistema Viário")).toBe("Sistema viário (DXF)");
    expect(getDxfLayerPresentationLabel("Rede_Hidrografica")).toBe("Rede hidrográfica (DXF)");
    expect(getDxfLayerPresentationLabel("Rede Hidrográfica")).toBe("Rede hidrográfica (DXF)");
    expect(getDxfLayerPresentationLabel("  Camada_Customizada-X  ")).toBe("Camada_Customizada-X");
    expect(getDxfLayerPresentationLabel(null)).toBe("Camada sem nome");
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

describe("preservação segura de zona cartográfica entre versões", () => {
  it("herda zone_id apenas em correspondência geométrica exata e única", () => {
    const exactDraft = [[0, 0], [4, 0], [4, 3], [0, 3]] as [number, number][];
    const exactCurrent = [[4, 3], [4, 0], [0, 0], [0, 3]] as [number, number][];
    const ambiguousGeometry = [[20, 0], [24, 0], [24, 3], [20, 3]] as [number, number][];
    const imported = prepareDraftLotsForImport([
      { id: "draft-exact", geometry: exactDraft, zone_id: "stale-zone", zone_number: 7 },
      { id: "draft-changed", geometry: [[10, 0], [14, 0], [14, 3], [10, 3]] as [number, number][], zone_id: "stale-zone", zone_number: 7 },
      { id: "draft-ambiguous", geometry: ambiguousGeometry, zone_id: "stale-zone", zone_number: 7 },
    ], [
      { id: "current-exact", geometry: exactCurrent, zone_id: "official-zone" },
      { id: "current-ambiguous-a", geometry: ambiguousGeometry, zone_id: "zone-a" },
      { id: "current-ambiguous-b", geometry: ambiguousGeometry, zone_id: "zone-b" },
    ]);

    expect(imported[0]).toMatchObject({ matched_lot_id: "current-exact", merge_status: "MATCHED", zone_id: "official-zone", zone_number: null });
    expect(imported[1]).toMatchObject({ matched_lot_id: null, merge_status: "NEW", zone_id: null, zone_number: null });
    expect(imported[2]).toMatchObject({ matched_lot_id: null, merge_status: "NEW", zone_id: null, zone_number: null });
  });
});



describe("classificação manual lote→zona em rascunho", () => {
  it("atribui somente os lotes selecionados e preserva as demais classificações", () => {
    const lots = [
      { id: "draft-a", source_handle: "A", zone_id: "old-zone", zone_number: 2 },
      { id: "draft-b", source_handle: "B", zone_id: null, zone_number: null },
    ];
    expect(assignLotsToZone(lots, ["draft-a"], "new-zone")).toEqual([
      { id: "draft-a", source_handle: "A", zone_id: "new-zone", zone_number: null },
      { id: "draft-b", source_handle: "B", zone_id: null, zone_number: null },
    ]);
  });

  it("limpa explicitamente zone_id sem tocar na identidade ou geometria do lote", () => {
    const lots = [
      { id: "draft-a", source_handle: "A", zone_id: "zone-1", zone_number: 1, geometry: [[0, 0], [1, 0], [1, 1]] },
      { id: "draft-b", source_handle: "B", zone_id: "zone-2", zone_number: 2, geometry: [[2, 2], [3, 2], [3, 3]] },
    ];
    const result = assignLotsToZone(lots, ["draft-a"], null);
    expect(result[0]).toMatchObject({ id: "draft-a", zone_id: null, zone_number: null, geometry: lots[0].geometry });
    expect(result[1]).toEqual(lots[1]);
  });
});
