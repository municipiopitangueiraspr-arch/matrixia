import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefCallback } from "react";
import { CheckCircle2, CircleAlert, Layers3, List, LoaderCircle, Map as MapIcon, Maximize2, Minus, Plus, RotateCcw, Search } from "lucide-react";
import {
  fitMapFeatureToViewport,
  fitGeometryToViewport,
  getDxfLayerPresentationLabel,
  getGeometryBounds,
  getLotGeometryBounds,
  getMapWheelZoomFactor,
  normalizeDxfLayerName,
  zoomMapViewAtOffset,
  type DxfMapEntity,
  type FocusedLotId,
  type MapLoadState,
  type MapLotPoint,
  type MapViewState,
  type PublishedMapVersion,
} from "./mapLogic";
import { TerritoryFeatureInspector } from "./TerritoryFeatureInspector";
import { TerritoryMapRenderer } from "./TerritoryMapRenderer";
import {
  createTerritoryMapFeatureLoadState,
  createTerritoryDxfMapFeatures,
  createTerritoryMapLayers,
  getTerritoryFeatureCoordinates,
  type TerritoryDxfMapFeature,
  type TerritoryMapFeatureSelection,
  type TerritoryMapFocusRequest,
} from "./territoryMapFeatures";

type LotStatus = "Conferido" | "Pendente";
type Point = { x: number; y: number };
type IntegratedLot = {
  id: string;
  mapLotId: string | null;
  label: string;
  block: string;
  street: string;
  neighborhood: string;
  status: LotStatus;
  displayGeometry: Point[];
  sourceHandle?: string | null;
  layerName?: string | null;
};
type ProjectedLot = { lot: IntegratedLot; geometry: readonly MapLotPoint[]; points: string };
type IntegratedLotsWorkspaceProps = {
  lots: IntegratedLot[];
  filteredLots: IntegratedLot[];
  publishedMap: PublishedMapVersion | null;
  dxfEntityState: MapLoadState<DxfMapEntity[]>;
  isLoading: boolean;
  loadError: string | null;
  onReload: () => void;
  isVisible: boolean;
  focusedLotId: FocusedLotId;
  onFocusLot: (lotId: FocusedLotId) => void;
  focusEntityIndex?: number | null;
  onFocusEntityHandled?: () => void;
  search: string;
  onSearchChange: (value: string) => void;
};
type LotListRowProps = { lot: IntegratedLot; isFocused: boolean; rowRef: RefCallback<HTMLButtonElement>; onSelect: (lotId: string) => void };
type LotMapPolygonProps = { lot: IntegratedLot; points: string; isFocused: boolean; isDimmed: boolean; tabIndex: number; polygonRef: RefCallback<SVGPolygonElement>; onFocusLot: (lotId: string) => void; onKeyDown: (event: KeyboardEvent<SVGPolygonElement>, index: number) => void; index: number };
type LotMapLayerProps = { renderableLots: ProjectedLot[]; focusedLotId: FocusedLotId; filteredLotIds: ReadonlySet<string>; hasActiveSearch: boolean; hasFocusedGeometry: boolean; mapTabStopId: string | null; getPolygonRef: (lotId: string) => RefCallback<SVGPolygonElement>; onFocusLot: (lotId: string) => void; onKeyDown: (event: KeyboardEvent<SVGPolygonElement>, index: number) => void };

const INITIAL_VIEW: MapViewState = { zoom: 1, pan: { x: 0, y: 0 } };
const FOCUSED_LOT_TARGET_OCCUPANCY = 0.45;
const EMPTY_DXF_ENTITIES: DxfMapEntity[] = [];
const DXF_LAYER_COLORS: Record<string, string> = {
  edificacoes: "#f97316",
  "quadras point": "#a855f7",
  "sistema viario": "#475569",
  "sistema viário": "#475569",
  "rede hidrografica": "#0891b2",
  "meio fio": "#64748b",
  postes: "#eab308",
  "perimetro urbano 2025": "#dc2626",
};
const FALLBACK_LAYER_COLORS = ["#475569", "#4f46e5", "#0f766e", "#b45309", "#be123c", "#0369a1", "#7c3aed", "#15803d"];

function getLayerColor(layerName: string) {
  const normalized = normalizeDxfLayerName(layerName);
  const known = DXF_LAYER_COLORS[normalized];
  if (known) return known;
  const hash = Array.from(normalized).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 0);
  return FALLBACK_LAYER_COLORS[hash % FALLBACK_LAYER_COLORS.length];
}

function formatCount(count: number) {
  return count.toLocaleString("pt-BR");
}

function formatDxfElementCount(count: number) {
  return `${formatCount(count)} ${count === 1 ? "elemento" : "elementos"} DXF`;
}

const LotListRow = memo(function LotListRow({ lot, isFocused, rowRef, onSelect }: LotListRowProps) {
  const geometryId = lot.mapLotId || lot.id;
  return (
    <button
      ref={rowRef}
      type="button"
      className={`integrated-lot-row${isFocused ? " is-focused" : ""}`}
      aria-label={`Lote DXF ${geometryId} · ${lot.label || "sem identificação"} · ${lot.street || "logradouro não identificado"} · quadra ${lot.block || "não identificada"}`}
      aria-pressed={isFocused}
      onClick={() => onSelect(lot.id)}
    >
      <span className="integrated-lot-row-main">
        <strong>{lot.label || "Lote sem identificação"}</strong>
        <small>{lot.street || "Logradouro não identificado"} · {lot.neighborhood || "Bairro não identificado"}</small>
        <small>Quadra {lot.block || "não identificada"} · Identificador {geometryId}</small>
      </span>
      <span className={`integrated-lot-status${lot.status === "Pendente" ? " is-pending" : ""}`} aria-label={`Verificação geométrica: ${lot.status}`}>
        {lot.status}
      </span>
    </button>
  );
});

const LotMapPolygon = memo(function LotMapPolygon({ lot, points, isFocused, isDimmed, tabIndex, polygonRef, onFocusLot, onKeyDown, index }: LotMapPolygonProps) {
  const geometryId = lot.mapLotId || lot.id;
  return (
    <polygon
      ref={polygonRef}
      className={`integrated-lot-map-shape${isFocused ? " is-focused" : ""}${isDimmed ? " is-muted" : ""}`}
      points={points}
      tabIndex={tabIndex}
      role="button"
      aria-label={`Focar lote DXF ${geometryId} · ${lot.label || "sem identificação"} · ${lot.street || "logradouro não identificado"} · quadra ${lot.block || "não identificada"}`}
      aria-pressed={isFocused}
      onFocus={() => onFocusLot(lot.id)}
      onClick={() => onFocusLot(lot.id)}
      onKeyDown={(event) => onKeyDown(event, index)}
    >
      <title>{`${geometryId} · ${lot.label || "Lote sem identificação"} · ${lot.street || "Logradouro não identificado"} · Quadra ${lot.block || "não identificada"}`}</title>
    </polygon>
  );
});

const LotMapLayer = memo(function LotMapLayer({ renderableLots, focusedLotId, filteredLotIds, hasActiveSearch, hasFocusedGeometry, mapTabStopId, getPolygonRef, onFocusLot, onKeyDown }: LotMapLayerProps) {
  return <>
    {renderableLots.map(({ lot, points }, index) => {
      const isFocused = lot.id === focusedLotId;
      const isDimmed = !isFocused && ((hasActiveSearch && !filteredLotIds.has(lot.id)) || hasFocusedGeometry);
      return <LotMapPolygon key={lot.id} lot={lot} points={points} isFocused={isFocused} isDimmed={isDimmed} tabIndex={lot.id === mapTabStopId ? 0 : -1} polygonRef={getPolygonRef(lot.id)} onFocusLot={onFocusLot} onKeyDown={onKeyDown} index={index} />;
    })}
  </>;
});

export function IntegratedLotsWorkspace({
  lots,
  filteredLots,
  publishedMap,
  dxfEntityState,
  isLoading,
  loadError,
  onReload,
  isVisible,
  focusedLotId,
  onFocusLot,
  focusEntityIndex = null,
  onFocusEntityHandled = () => undefined,
  search,
  onSearchChange,
}: IntegratedLotsWorkspaceProps) {
  const mapViewportRef = useRef<HTMLDivElement | null>(null);
  const mapPanelRef = useRef<HTMLElement | null>(null);
  const listViewportRef = useRef<HTMLDivElement | null>(null);
  const lotRowRefs = useRef(new Map<string, HTMLButtonElement>());
  const lotRowRefCallbacks = useRef(new Map<string, RefCallback<HTMLButtonElement>>());
  const polygonRefs = useRef(new Map<string, SVGPolygonElement>());
  const polygonRefCallbacks = useRef(new Map<string, RefCallback<SVGPolygonElement>>());
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [mapView, setMapView] = useState<MapViewState>(INITIAL_VIEW);
  const [visibleLayerKeys, setVisibleLayerKeys] = useState<Set<string>>(() => new Set());
  const [selectedLayerId, setSelectedLayerId] = useState("");
  const [selectedDxfFeatureId, setSelectedDxfFeatureId] = useState("");
  const [focusedDxfFeatureId, setFocusedDxfFeatureId] = useState("");
  const [compactView, setCompactView] = useState<"list" | "map">("list");
  const [showFullExtent, setShowFullExtent] = useState(false);
  const [layerDialogMode, setLayerDialogMode] = useState<"loading" | "loaded" | "empty" | "error" | null>(() => dxfEntityState.status === "loading" ? "loading" : null);
  const layerDialogWasOpenRef = useRef(false);
  const layerDialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const layerDialogRef = useRef<HTMLDivElement | null>(null);
  const layerDialogActionRef = useRef<HTMLButtonElement | null>(null);

  const dxfEntities = dxfEntityState.status === "ready" ? dxfEntityState.data : EMPTY_DXF_ENTITIES;
  const mapFeatures = useMemo(
    () => createTerritoryDxfMapFeatures(publishedMap?.id || "", dxfEntities),
    [dxfEntities, publishedMap?.id],
  );
  const featureLoad = useMemo(
    () => createTerritoryMapFeatureLoadState(publishedMap?.id || null, dxfEntityState, mapFeatures),
    [dxfEntityState, mapFeatures, publishedMap?.id],
  );
  const projectedLots = useMemo<ProjectedLot[]>(() => lots.map((lot) => {
    const geometry = lot.displayGeometry.map(({ x, y }) => [x, y] as const);
    return { lot, geometry, points: geometry.map(([x, y]) => `${x},${y}`).join(" ") };
  }), [lots]);
  const renderableLots = useMemo(
    () => projectedLots.filter(({ geometry }) => Boolean(getLotGeometryBounds(geometry))),
    [projectedLots],
  );
  const projectedLotById = useMemo(() => new Map(projectedLots.map((item) => [item.lot.id, item] as const)), [projectedLots]);
  const lotById = useMemo(() => new Map(lots.map((lot) => [lot.id, lot] as const)), [lots]);
  const layerCatalog = useMemo(
    () => createTerritoryMapLayers(dxfEntities, mapFeatures, visibleLayerKeys, getLayerColor),
    [dxfEntities, mapFeatures, visibleLayerKeys],
  );
  const layers = layerCatalog;
  const featureById = useMemo(() => new Map(mapFeatures.map((feature) => [feature.id, feature] as const)), [mapFeatures]);
  const selectedDxfFeature = selectedDxfFeatureId ? featureById.get(selectedDxfFeatureId) || null : null;
  const focusedDxfFeature = focusedDxfFeatureId ? featureById.get(focusedDxfFeatureId) || null : null;
  const dxfCoordinates = useMemo(
    () => mapFeatures.flatMap((feature) => [...(getTerritoryFeatureCoordinates(feature) || [])]),
    [mapFeatures],
  );
  const lotBounds = useMemo(
    () => getGeometryBounds(renderableLots.flatMap(({ geometry }) => [...geometry])),
    [renderableLots],
  );
  const fullMapBounds = useMemo(
    () => getGeometryBounds([...renderableLots.flatMap(({ geometry }) => [...geometry]), ...dxfCoordinates]),
    [dxfCoordinates, renderableLots],
  );
  const mapBounds = useMemo(
    () => showFullExtent ? fullMapBounds : lotBounds || fullMapBounds,
    [fullMapBounds, lotBounds, showFullExtent],
  );
  const hasGeometricLayerEntities = useMemo(() => layerCatalog.some((layer) => layer.availability === "ready"), [layerCatalog]);
  const hasDrawableOverlay = useMemo(() => layerCatalog.some((layer) => layer.availability === "ready" && layer.visible), [layerCatalog]);
  const hasMapContent = Boolean(mapBounds) && (renderableLots.length > 0 || hasDrawableOverlay);
  const filteredLotIds = useMemo(() => new Set(filteredLots.map((lot) => lot.id)), [filteredLots]);
  const focusedLot = focusedLotId ? lotById.get(focusedLotId) || null : null;
  const selection: TerritoryMapFeatureSelection = selectedDxfFeature
    ? {
        kind: "dxf",
        featureId: selectedDxfFeature.id,
        versionId: selectedDxfFeature.versionId,
        entityIndex: selectedDxfFeature.entityIndex,
        layerId: selectedDxfFeature.layerId,
      }
    : focusedLot
      ? { kind: "lot", featureId: focusedLot.mapLotId || focusedLot.id, versionId: publishedMap?.id || "", lotId: focusedLot.id }
      : null;
  const focusedGeometry = focusedLotId ? projectedLotById.get(focusedLotId)?.geometry : undefined;
  const hasFocusedGeometry = Boolean(getLotGeometryBounds(focusedGeometry));
  const focusedLotIsFiltered = !focusedLotId || filteredLotIds.has(focusedLotId);
  const mapTabStopId = focusedLotId && hasFocusedGeometry ? focusedLotId : renderableLots[0]?.lot.id || null;
  const mapViewBox = mapBounds
    ? `${mapBounds.minX} ${mapBounds.minY} ${Math.max(1, mapBounds.maxX - mapBounds.minX)} ${Math.max(1, mapBounds.maxY - mapBounds.minY)}`
    : "0 0 100 100";

  useEffect(() => {
    setVisibleLayerKeys(new Set());
    setSelectedLayerId("");
    setSelectedDxfFeatureId("");
    setFocusedDxfFeatureId("");
  }, [publishedMap?.id]);

  useEffect(() => {
    if (!layerCatalog.some((layer) => layer.id === selectedLayerId)) {
      setSelectedLayerId(layerCatalog[0]?.id || "");
    }
  }, [layerCatalog, selectedLayerId]);

  useEffect(() => {
    if (selectedDxfFeatureId && !featureById.has(selectedDxfFeatureId)) setSelectedDxfFeatureId("");
  }, [featureById, selectedDxfFeatureId]);

  useEffect(() => {
    if (focusedDxfFeatureId && !featureById.has(focusedDxfFeatureId)) setFocusedDxfFeatureId("");
  }, [featureById, focusedDxfFeatureId]);

  useEffect(() => {
    if (focusedLotId) {
      setSelectedDxfFeatureId("");
      setFocusedDxfFeatureId("");
    }
  }, [focusedLotId]);

  useEffect(() => {
    if (dxfEntityState.status === "loading") {
      setLayerDialogMode("loading");
      return;
    }
    setLayerDialogMode((current) => current === "loading"
      ? dxfEntityState.status === "error" ? "error" : dxfEntities.length && hasGeometricLayerEntities ? "loaded" : "empty"
      : current);
  }, [dxfEntityState.status, dxfEntities.length, hasGeometricLayerEntities]);

  useEffect(() => {
    const isDialogOpen = Boolean(isVisible && layerDialogMode);
    if (isDialogOpen) {
      if (!layerDialogWasOpenRef.current) {
        layerDialogReturnFocusRef.current = document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      }
      if (layerDialogMode === "loading") layerDialogRef.current?.focus();
      else layerDialogActionRef.current?.focus();
    } else if (layerDialogWasOpenRef.current) {
      const returnFocus = layerDialogReturnFocusRef.current;
      requestAnimationFrame(() => {
        if (returnFocus?.isConnected) returnFocus.focus();
      });
      layerDialogReturnFocusRef.current = null;
    }
    layerDialogWasOpenRef.current = isDialogOpen;
  }, [isVisible, layerDialogMode]);

  useEffect(() => {
    const element = mapViewportRef.current;
    if (!element) return;
    const updateSize = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    updateSize();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (showFullExtent) {
      setMapView(INITIAL_VIEW);
      return;
    }
    if (viewport.width <= 0 || viewport.height <= 0 || !mapBounds) return;
    if (!focusedLotId && focusedDxfFeature) {
      const coordinates = getTerritoryFeatureCoordinates(focusedDxfFeature);
      if (coordinates) setMapView(fitMapFeatureToViewport(coordinates, mapBounds, viewport, { targetOccupancy: FOCUSED_LOT_TARGET_OCCUPANCY }) || INITIAL_VIEW);
      return;
    }
    if (!focusedLotId) return;
    const fittedView = focusedGeometry
      ? fitGeometryToViewport(focusedGeometry, mapBounds, viewport, { targetOccupancy: FOCUSED_LOT_TARGET_OCCUPANCY })
      : null;
    setMapView(fittedView || INITIAL_VIEW);
  }, [focusedDxfFeature, focusedGeometry, focusedLotId, mapBounds, showFullExtent, viewport]);

  useEffect(() => {
    if (compactView !== "map" || window.innerWidth > 768) return;
    const focusedPolygon = focusedLotId ? polygonRefs.current.get(focusedLotId) : null;
    (focusedPolygon || mapPanelRef.current)?.focus();
  }, [compactView, focusedLotId]);

  useEffect(() => {
    if (!focusedLotId) return;
    const container = listViewportRef.current;
    const row = lotRowRefs.current.get(focusedLotId);
    if (!container || !row) return;
    const containerRect = container.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < containerRect.top) container.scrollTop -= containerRect.top - rowRect.top;
    else if (rowRect.bottom > containerRect.bottom) container.scrollTop += rowRect.bottom - containerRect.bottom;
  }, [filteredLots, focusedLotId]);

  const getLotRowRef = useCallback((lotId: string): RefCallback<HTMLButtonElement> => {
    const existing = lotRowRefCallbacks.current.get(lotId);
    if (existing) return existing;
    const callback: RefCallback<HTMLButtonElement> = (element) => {
      if (element) lotRowRefs.current.set(lotId, element);
      else {
        lotRowRefs.current.delete(lotId);
        lotRowRefCallbacks.current.delete(lotId);
      }
    };
    lotRowRefCallbacks.current.set(lotId, callback);
    return callback;
  }, []);
  const getPolygonRef = useCallback((lotId: string): RefCallback<SVGPolygonElement> => {
    const existing = polygonRefCallbacks.current.get(lotId);
    if (existing) return existing;
    const callback: RefCallback<SVGPolygonElement> = (element) => {
      if (element) polygonRefs.current.set(lotId, element);
      else {
        polygonRefs.current.delete(lotId);
        polygonRefCallbacks.current.delete(lotId);
      }
    };
    polygonRefCallbacks.current.set(lotId, callback);
    return callback;
  }, []);
  const focusMapLot = useCallback((lotId: string) => {
    setSelectedDxfFeatureId("");
    setFocusedDxfFeatureId("");
    setShowFullExtent(false);
    onFocusLot(lotId);
  }, [onFocusLot]);
  const selectListLot = useCallback((lotId: string) => {
    setSelectedDxfFeatureId("");
    setFocusedDxfFeatureId("");
    setShowFullExtent(false);
    onFocusLot(lotId);
    setCompactView("map");
  }, [onFocusLot]);
  const selectDxfFeature = useCallback((featureId: string) => {
    const feature = featureById.get(featureId);
    if (!feature) return;
    setSelectedLayerId(feature.layerId);
    setSelectedDxfFeatureId(feature.id);
    setFocusedDxfFeatureId("");
    setMapView(INITIAL_VIEW);
    onFocusLot(null);
  }, [featureById, onFocusLot]);
  const locateDxfFeature = useCallback((request: TerritoryMapFocusRequest) => {
    const feature = featureById.get(request.featureId);
    if (!feature || feature.versionId !== request.versionId || feature.layerId !== request.layerId) return;
    selectDxfFeature(feature.id);
    setFocusedDxfFeatureId(feature.id);
    setVisibleLayerKeys((current) => new Set(current).add(feature.layerId));
    setShowFullExtent(false);
    setCompactView("map");
    const coordinates = getTerritoryFeatureCoordinates(feature) || (request.location ? [request.location] : null);
    if (coordinates && viewport.width > 0 && viewport.height > 0 && mapBounds) {
      const fittedView = fitMapFeatureToViewport(coordinates, mapBounds, viewport, { targetOccupancy: FOCUSED_LOT_TARGET_OCCUPANCY });
      if (fittedView) setMapView(fittedView);
    }
  }, [featureById, mapBounds, selectDxfFeature, viewport]);
  useEffect(() => {
    if (!isVisible || focusEntityIndex === null) return;
    const feature = [...featureById.values()].find((candidate) => candidate.entityIndex === focusEntityIndex);
    if (feature) locateDxfFeature({
      featureId: feature.id,
      versionId: feature.versionId,
      layerId: feature.layerId,
      location: feature.location,
    });
    onFocusEntityHandled();
  }, [featureById, focusEntityIndex, isVisible, locateDxfFeature, onFocusEntityHandled]);
  const selectLayer = useCallback((layerId: string) => {
    setSelectedLayerId(layerId);
    setSelectedDxfFeatureId("");
    setFocusedDxfFeatureId("");
    setMapView(INITIAL_VIEW);
    onFocusLot(null);
  }, [onFocusLot]);
  const handleMapWheel = useCallback((event: WheelEvent) => {
    if (!hasMapContent) return;
    if (event.target instanceof Element && event.target.closest(".integrated-lots-map-legend")) return;
    event.preventDefault();
    const bounds = mapViewportRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    const anchor = { x: event.clientX - bounds.left - bounds.width / 2, y: event.clientY - bounds.top - bounds.height / 2 };
    const factor = getMapWheelZoomFactor(event.deltaY, event.deltaMode, bounds.height);
    setMapView((current) => zoomMapViewAtOffset(current, factor, anchor));
  }, [hasMapContent]);
  useEffect(() => {
    const viewport = mapViewportRef.current;
    if (!viewport) return;
    viewport.addEventListener("wheel", handleMapWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleMapWheel);
  }, [handleMapWheel]);
  const handleLayerDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") event.preventDefault();
    if (event.key === "Tab") {
      event.preventDefault();
      (layerDialogActionRef.current || layerDialogRef.current)?.focus();
    }
  };
  const handlePolygonKeyDown = useCallback((event: KeyboardEvent<SVGPolygonElement>, index: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      focusMapLot(renderableLots[index].lot.id);
      return;
    }
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
    if (!direction || !renderableLots.length) return;
    event.preventDefault();
    const nextIndex = (index + direction + renderableLots.length) % renderableLots.length;
    const nextLotId = renderableLots[nextIndex].lot.id;
    focusMapLot(nextLotId);
    polygonRefs.current.get(nextLotId)?.focus();
  }, [focusMapLot, renderableLots]);

  const visibleLayerCount = layers.filter((layer) => layer.visible).length;
  const layerAvailabilityMessage = dxfEntityState.status === "loading" || dxfEntityState.status === "idle"
    ? "Carregando camadas da versão publicada…"
    : dxfEntityState.status === "error"
      ? "Não foi possível ler completamente as camadas extras da versão publicada nesta sessão. Nenhum rascunho será usado como alternativa."
      : !publishedMap
        ? "Camadas extras indisponíveis: não há uma versão publicada acessível nesta sessão."
        : dxfEntities.length === 0 || layerCatalog.length === 0
          ? "Nenhuma entidade de camada extra foi retornada para esta versão publicada nesta sessão. Nenhum rascunho será usado como alternativa."
          : !hasGeometricLayerEntities
            ? "As entidades retornadas para as camadas extras não têm geometria ou ponto de inserção para desenhar."
            : null;

  return (
    <div className={`integrated-lots-workspace${isVisible ? "" : " is-hidden"}`} aria-busy={layerDialogMode === "loading"}>
      <div className={`integrated-lots-workspace-content${isVisible ? "" : " is-hidden"}`} inert={layerDialogMode ? true : undefined}>
      <div className="integrated-lots-compact-switch" role="group" aria-label="Alternar visualização de lotes">
        <button type="button" aria-controls="integrated-lots-list-panel" aria-pressed={compactView === "list"} onClick={() => setCompactView("list")}>
          <List size={16} aria-hidden="true" /> Lista
        </button>
        <button type="button" aria-controls="integrated-lots-map-panel" aria-pressed={compactView === "map"} onClick={() => setCompactView("map")}>
          <MapIcon size={16} aria-hidden="true" /> Mapa
        </button>
      </div>
      <section id="integrated-lots-list-panel" className={`integrated-lots-list-panel${compactView === "list" ? " is-compact-active" : " is-compact-hidden"}`} aria-label="Lista de lotes" aria-busy={isLoading}>
        <header className="integrated-lots-panel-heading">
          <div>
          <span className="integrated-lots-eyebrow">Base cartográfica</span>
            <h2>Lotes</h2>
          </div>
          <div className="integrated-lots-heading-actions">
            <span className="integrated-lots-result-count" aria-live="polite">
              {isLoading
                ? (lots.length ? "Atualizando…" : "Carregando…")
                : loadError && !lots.length
                  ? "Indisponível"
                  : `${formatCount(filteredLots.length)} de ${formatCount(lots.length)}`}
            </span>
          </div>
        </header>

        <div className="integrated-lots-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar lotes"
            placeholder="Lote, rua, rótulo ou identificador DXF"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {search && (
            <button type="button" aria-label="Limpar busca de lotes" onClick={() => onSearchChange("")}>
              ×
            </button>
          )}
        </div>

        <div className="integrated-lots-list-scroll" ref={listViewportRef} role="region" aria-label="Resultados de lotes" aria-busy={isLoading}>
          {isLoading && !lots.length && (
            <div className="integrated-lots-loading" role="status">
              <strong>Carregando lotes…</strong>
              <span>Os registros serão exibidos quando a consulta terminar.</span>
              <div className="integrated-lots-loading-bars" aria-hidden="true"><i /><i /><i /></div>
            </div>
          )}
          {isLoading && lots.length > 0 && (
            <div className="integrated-lots-refresh-status" role="status">
              Atualizando a lista cartográfica. As feições atuais permanecem visíveis.
            </div>
          )}
          {!isLoading && loadError && (
            <div className="integrated-lots-load-error" role="alert">
              <strong>{lots.length ? "Não foi possível atualizar os lotes." : "Não foi possível carregar os lotes."}</strong>
              <span>{loadError}</span>
              <button type="button" disabled={isLoading} onClick={onReload}>Recarregar dados</button>
            </div>
          )}
          {filteredLots.map((lot) => <LotListRow key={lot.id} lot={lot} isFocused={lot.id === focusedLotId} rowRef={getLotRowRef(lot.id)} onSelect={selectListLot} />)}
          {!isLoading && !filteredLots.length && (!loadError || lots.length > 0) && (
            <div className="integrated-lots-empty-list" role="status">
              <strong>{lots.length ? "Nenhum lote corresponde à busca." : "Nenhum lote disponível."}</strong>
              <span>{lots.length ? "Ajuste ou limpe o termo para ver outros lotes." : "A lista continuará disponível quando houver lotes na versão carregada."}</span>
            </div>
          )}
        </div>

        {focusedLot && !focusedLotIsFiltered && (
          <div className="integrated-lots-filter-note" role="status">
            <span>O lote em foco está fora dos resultados filtrados.</span>
            <button type="button" onClick={() => onSearchChange("")}>Limpar busca</button>
          </div>
        )}
      </section>

      <section ref={mapPanelRef} id="integrated-lots-map-panel" className={`integrated-lots-map-panel${compactView === "map" ? " is-compact-active" : " is-compact-hidden"}`} aria-label="Mapa e inspetor cartográfico" tabIndex={-1}>
        <header className="integrated-lots-map-heading">
          <div>
            <span className="integrated-lots-eyebrow">Território</span>
            <h2>Mapa cartográfico</h2>
            <small>{formatCount(renderableLots.length)} geometrias · {publishedMap ? publishedMap.fileName || "Versão publicada atual" : "Versão publicada indisponível"}</small>
          </div>
          <div className="integrated-lots-map-controls" role="group" aria-label="Controles do mapa">
            <details className="integrated-lots-layer-control">
              <summary aria-label={`Camadas cartográficas: ${visibleLayerCount} visíveis de ${layers.length}`}>
                <Layers3 size={15} aria-hidden="true" />
                <span>Camadas</span>
                <b>{visibleLayerCount}</b>
              </summary>
              <div className="integrated-lots-layer-menu">
                {layerAvailabilityMessage && <p className="integrated-lots-layer-menu-status" role="status">{layerAvailabilityMessage}</p>}
                {layers.map((layer) => (
                  <label key={layer.id} className="integrated-lots-layer-option">
                    <input
                      type="checkbox"
                      aria-label={`Exibir camada ${layer.label}, ${formatDxfElementCount(layer.entityCount)}${layer.availability === "ready" ? `, ${formatCount(layer.renderableFeatureCount)} feições representáveis` : ", sem geometria representável"}`}
                      checked={layer.visible}
                      onChange={(event) => setVisibleLayerKeys((current) => {
                        const next = new Set(current);
                        if (event.target.checked) next.add(layer.id);
                        else next.delete(layer.id);
                        return next;
                      })}
                    />
                    <i style={{ backgroundColor: layer.color }} aria-hidden="true" />
                    <span>{layer.label}</span>
                    <small title={layer.availability === "ready" ? `${formatCount(layer.renderableFeatureCount)} feições desenháveis` : "As entidades podem ser inspecionadas, mas não há geometria suportada para desenhar."}>{formatCount(layer.entityCount)} · {layer.availability === "ready" ? `${formatCount(layer.renderableFeatureCount)} no mapa` : "sem desenho"}</small>
                  </label>
                ))}
              </div>
            </details>
            <button
              type="button"
              aria-label={showFullExtent ? "Enquadrar todos os lotes" : "Mostrar extensão completa do DXF"}
              title={showFullExtent ? "Enquadrar todos os lotes" : "Mostrar extensão completa do DXF"}
              aria-pressed={showFullExtent}
              onClick={() => {
                setShowFullExtent((current) => !current);
                setMapView(INITIAL_VIEW);
              }}
            >
              <Maximize2 size={15} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Aumentar zoom" title="Aumentar zoom" onClick={() => setMapView((current) => zoomMapViewAtOffset(current, 1.25, { x: 0, y: 0 }))}>
              <Plus size={16} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Reduzir zoom" title="Reduzir zoom" onClick={() => setMapView((current) => zoomMapViewAtOffset(current, 0.8, { x: 0, y: 0 }))}>
              <Minus size={16} aria-hidden="true" />
            </button>
            <strong aria-label={`Zoom ${Math.round(mapView.zoom * 100)} por cento`}>{Math.round(mapView.zoom * 100)}%</strong>
            <button type="button" aria-label="Restaurar enquadramento" title="Restaurar enquadramento" onClick={() => setMapView(INITIAL_VIEW)}>
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="integrated-lots-map-viewport" ref={mapViewportRef} tabIndex={0} aria-label="Mapa; use a roda do mouse para ampliar ou reduzir no ponto do cursor">
          {hasMapContent ? (
            <svg
              className="integrated-lots-map-svg"
              viewBox={mapViewBox}
              preserveAspectRatio="xMidYMid meet"
              style={{ transform: `translate(${mapView.pan.x}px, ${mapView.pan.y}px) scale(${mapView.zoom})` }}
              role="group"
              aria-label="Mapa cartográfico com camadas de referência e polígonos dos lotes; use as setas para navegar e Enter ou espaço para focar"
            >
              <TerritoryMapRenderer
                versionId={publishedMap?.id || null}
                features={mapFeatures}
                layers={layers}
                selection={selection}
                zoom={mapView.zoom}
                isFocusContext={hasFocusedGeometry}
                onSelectFeature={(feature) => locateDxfFeature({
                  versionId: feature.versionId,
                  featureId: feature.id,
                  layerId: feature.layerId,
                  location: feature.location,
                })}
              />
              <LotMapLayer
                renderableLots={renderableLots}
                focusedLotId={focusedLotId}
                filteredLotIds={filteredLotIds}
                hasActiveSearch={Boolean(search.trim())}
                hasFocusedGeometry={hasFocusedGeometry}
                mapTabStopId={mapTabStopId}
                getPolygonRef={getPolygonRef}
                onFocusLot={focusMapLot}
                onKeyDown={handlePolygonKeyDown}
              />
            </svg>
          ) : (
            <div className="integrated-lots-map-empty" role="status">
              <strong>{layerCatalog.length && hasGeometricLayerEntities ? "Nenhuma camada está visível" : "Geometrias indisponíveis"}</strong>
              <span>{layerCatalog.length && hasGeometricLayerEntities ? "Ative uma camada no controle Camadas para exibir as referências cartográficas." : "A lista de lotes permanece acessível mesmo quando um polígono não pode ser exibido."}</span>
            </div>
          )}
          {layerAvailabilityMessage && <div className="integrated-lots-layer-notice" role="status">{layerAvailabilityMessage}</div>}
          <div className="integrated-lots-map-legend" role="region" tabIndex={0} aria-label="Legenda do mapa. Use a rolagem para ver todas as camadas; altere a visibilidade no controle Camadas acima.">
            <span><i className="is-lot" /> Lote (DXF)</span>
            <span><i className="is-focused" /> Lote em foco</span>
            <span className="integrated-lots-map-legend-hint">Visibilidade das camadas no controle Camadas acima.</span>
            {layers.filter((layer) => layer.visible).map((layer) => (
              <span key={layer.id}>
                <i className="integrated-lots-map-legend-layer" style={{ backgroundColor: layer.color, borderColor: layer.color }} />
                {getDxfLayerPresentationLabel(layer.label)} · {formatDxfElementCount(layer.entityCount)}
              </span>
            ))}
          </div>
        </div>

        <TerritoryFeatureInspector
          version={publishedMap}
          layers={layers}
          features={mapFeatures}
          featureLoad={featureLoad}
          selection={selection}
          selectedLayerId={selectedLayerId}
          selectedFeatureId={selectedDxfFeatureId}
          lot={focusedLot ? {
            id: focusedLot.id,
            mapLotId: focusedLot.mapLotId,
            label: focusedLot.label,
            block: focusedLot.block,
            street: focusedLot.street,
            neighborhood: focusedLot.neighborhood,
            status: focusedLot.status,
            sourceHandle: focusedLot.sourceHandle,
            layerName: focusedLot.layerName,
            hasGeometry: hasFocusedGeometry,
          } : null}
          onSelectLayer={selectLayer}
          onSelectFeature={selectDxfFeature}
          onLocateFeature={locateDxfFeature}
        />
      </section>
      </div>
      {layerDialogMode && isVisible && <div className="integrated-lots-load-backdrop">
        <div
          ref={layerDialogRef}
          className={`integrated-lots-load-dialog is-${layerDialogMode}`}
          role="dialog"
          aria-modal="true"
          aria-busy={layerDialogMode === "loading"}
          aria-labelledby="integrated-lots-load-title"
          aria-describedby="integrated-lots-load-description"
          tabIndex={-1}
          onKeyDown={handleLayerDialogKeyDown}
        >
          <span className="integrated-lots-load-icon" aria-hidden="true">
            {layerDialogMode === "loading" ? <LoaderCircle size={25} className="is-spinning" /> : layerDialogMode === "loaded" ? <CheckCircle2 size={25} /> : <CircleAlert size={25} />}
          </span>
          <span className="integrated-lots-eyebrow">Versão publicada</span>
          <h2 id="integrated-lots-load-title">{layerDialogMode === "loading" ? "Carregando Camadas da Versão Publicada" : layerDialogMode === "loaded" ? "Camadas da versão publicada carregadas" : layerDialogMode === "error" ? "Não foi possível carregar todas as camadas" : "Consulta das camadas concluída"}</h2>
          <p id="integrated-lots-load-description">{layerDialogMode === "loading"
            ? `Aguarde enquanto as geometrias de referência são preparadas${publishedMap?.fileName ? ` para ${publishedMap.fileName}` : ""}. A lista e o mapa estarão disponíveis em seguida.`
            : layerDialogMode === "loaded"
              ? "As camadas publicadas foram carregadas. A lista e o mapa estão prontos para consulta cartográfica."
              : layerDialogMode === "error"
                ? `A lista e as geometrias disponíveis permanecem acessíveis, mas as camadas extras não foram liberadas. ${dxfEntityState.status === "error" ? dxfEntityState.error : "Nenhum rascunho será usado como alternativa."}`
                : "Nenhuma camada adicional com representação cartográfica foi retornada. A lista e os polígonos publicados estão liberados; camadas de referência extras não foram habilitadas."}</p>
          {layerDialogMode === "loading" ? <div className="integrated-lots-load-progress" role="status"><i /><span>{dxfEntityState.status === "loading" && dxfEntityState.progress
            ? `Consultando a página ${formatCount(dxfEntityState.progress.pagesLoaded)} da publicação atual · ${formatCount(dxfEntityState.progress.entitiesLoaded)} entidades recebidas…`
            : "Consultando as camadas da publicação atual…"}</span></div> : <button ref={layerDialogActionRef} className="integrated-lots-new-button" type="button" onClick={() => setLayerDialogMode(null)}>{layerDialogMode === "loaded" ? "Acessar mapa e lista" : "Continuar para o mapa"}</button>}
        </div>
      </div>}
    </div>
  );
}
