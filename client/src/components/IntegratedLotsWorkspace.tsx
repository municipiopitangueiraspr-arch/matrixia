import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type RefCallback } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, CircleAlert, Layers3, List, LoaderCircle, Map as MapIcon, Maximize2, Minus, Plus, RotateCcw, Save, Search, X } from "lucide-react";
import {
  fitGeometryToViewport,
  getDxfLayerKey,
  getDxfLayerPresentationLabel,
  getGeometryBounds,
  getLotGeometryBounds,
  getMapWheelZoomFactor,
  normalizeDxfLayerName,
  zoomMapViewAtOffset,
  type DxfLayerState,
  type DxfMapEntity,
  type FocusedLotId,
  type MapLoadState,
  type MapLotPoint,
  type MapViewState,
  type PublishedMapVersion,
} from "./mapLogic";

type LotRegistryStatus = "PENDENTE" | "CONFIRMADO" | "INATIVO";
type LotStatus = "Conferido" | "Pendente" | "Inativo";
type LotTypeOption = { code: string; label: string };
type LotRegistry = {
  id: string;
  mapLotId: string | null;
  registryCode: string;
  cadastralLabel: string;
  blockReference: string;
  streetName: string;
  addressNumber: string;
  neighborhoodName: string;
  propertyTypeCode: string | null;
  registrationStatus: LotRegistryStatus;
  version: number;
};
type Point = { x: number; y: number };
type IntegratedLot = {
  id: string;
  mapLotId: string | null;
  registry: LotRegistry | null;
  propertyTypeLabel: string;
  sourceCadastralLabel?: string;
  sourceBlockReference?: string;
  sourceStreetName?: string;
  sourceNeighborhoodName?: string;
  label: string;
  block: string;
  number: string;
  street: string;
  neighborhood: string;
  status: LotStatus;
  displayGeometry: Point[];
};
type ProjectedLot = { lot: IntegratedLot; geometry: readonly MapLotPoint[]; points: string };
type IntegratedLotsWorkspaceProps = {
  lots: IntegratedLot[];
  filteredLots: IntegratedLot[];
  publishedMap: PublishedMapVersion | null;
  dxfEntityState: MapLoadState<DxfMapEntity[]>;
  isLoading: boolean;
  loadError: string | null;
  registryError: string | null;
  onReload: () => void;
  isVisible: boolean;
  focusedLotId: FocusedLotId;
  onFocusLot: (lotId: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  lotTypes: LotTypeOption[];
  canManageLots: boolean;
  onSaveLot: (input: {
    lotId: string | null;
    mapLotId: string | null;
    registryCode: string;
    cadastralLabel: string;
    blockReference: string;
    streetName: string;
    addressNumber: string;
    neighborhoodName: string;
    propertyTypeCode: string | null;
    registrationStatus: LotRegistryStatus;
    expectedVersion: number | null;
  }) => Promise<void>;
};
type IntegratedDxfLayer = DxfLayerState & { normalizedName: string; color: string };
type DxfOverlayPath = { key: string; color: string; linePath: string; pointPath: string };
type LotListRowProps = { lot: IntegratedLot; isFocused: boolean; rowRef: RefCallback<HTMLButtonElement>; onSelect: (lotId: string) => void };
type LotMapPolygonProps = { lot: IntegratedLot; points: string; isFocused: boolean; isDimmed: boolean; tabIndex: number; polygonRef: RefCallback<SVGPolygonElement>; onFocusLot: (lotId: string) => void; onKeyDown: (event: KeyboardEvent<SVGPolygonElement>, index: number) => void; index: number };
type LotMapLayerProps = { renderableLots: ProjectedLot[]; focusedLotId: FocusedLotId; filteredLotIds: ReadonlySet<string>; hasActiveSearch: boolean; hasFocusedGeometry: boolean; mapTabStopId: string | null; getPolygonRef: (lotId: string) => RefCallback<SVGPolygonElement>; onFocusLot: (lotId: string) => void; onKeyDown: (event: KeyboardEvent<SVGPolygonElement>, index: number) => void };

const INITIAL_VIEW: MapViewState = { zoom: 1, pan: { x: 0, y: 0 } };
const FOCUSED_LOT_TARGET_OCCUPANCY = 0.45;
const EMPTY_DXF_ENTITIES: DxfMapEntity[] = [];
const DEFAULT_VISIBLE_LAYER_NAMES = new Set(["quadras point", "quadras", "bairros", "bairros point", "sistema viario", "sistema viário"]);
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
const NON_VISUAL_ENTITY_TYPES = new Set(["HATCH", "MTEXT", "TEXT", "ATTRIB", "ATTDEF", "DIMENSION"]);
const LINE_ENTITY_TYPES = new Set(["LINE", "LWPOLYLINE", "POLYLINE", "ARC", "SPLINE"]);
const POINT_ENTITY_TYPES = new Set(["POINT"]);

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

function buildDxfOverlayPaths(entities: DxfMapEntity[], layerByKey: ReadonlyMap<string, IntegratedDxfLayer>, zoom: number): DxfOverlayPath[] {
  const groups = new Map<string, { key: string; color: string; linePaths: string[]; pointPaths: string[] }>();
  for (const entity of entities) {
    const entityType = entity.entity_type.toUpperCase();
    if (NON_VISUAL_ENTITY_TYPES.has(entityType)) continue;
    const key = getDxfLayerKey(entity.layer_name);
    let group = groups.get(key);
    if (!group) {
      group = { key, color: layerByKey.get(key)?.color || getLayerColor(entity.layer_name || "Camada sem nome"), linePaths: [], pointPaths: [] };
      groups.set(key, group);
    }
    const geometry = entity.geometry || [];
    const firstPoint = geometry[0];
    const hasLineExtent = LINE_ENTITY_TYPES.has(entityType) && geometry.length >= 2 && geometry.some(([x, y]) => x !== firstPoint[0] || y !== firstPoint[1]);
    if (hasLineExtent) {
      group.linePaths.push(`M${geometry.map(([x, y]) => `${x},${y}`).join("L")}`);
      continue;
    }
    const point = entity.insertion_point || (geometry.length === 1 ? firstPoint : null);
    if (point && POINT_ENTITY_TYPES.has(entityType)) {
      const [x, y] = point;
      const radius = 0.35 / Math.max(zoom, 0.01);
      group.pointPaths.push(`M${x + radius},${y}a${radius},${radius} 0 1 0 ${-2 * radius},0a${radius},${radius} 0 1 0 ${2 * radius},0`);
    }
  }
  return [...groups.values()].map(({ key, color, linePaths, pointPaths }) => ({ key, color, linePath: linePaths.join(" "), pointPath: pointPaths.join(" ") }));
}

const DxfOverlayGroup = memo(function DxfOverlayGroup({ paths, isFocusContext }: { paths: DxfOverlayPath[]; isFocusContext: boolean }) {
  return (
    <g className={`integrated-lots-dxf-overlays${isFocusContext ? " is-focus-context" : ""}`} pointerEvents="none" aria-hidden="true">
      {paths.map(({ key, color, linePath, pointPath }) => (
        <g key={key}>
          {linePath && <path d={linePath} fill="none" stroke={color} strokeWidth="0.65" strokeLinecap="round" strokeLinejoin="round" opacity="0.82" vectorEffect="non-scaling-stroke" />}
          {pointPath && <path d={pointPath} fill={color} opacity="0.85" />}
        </g>
      ))}
    </g>
  );
});

const LotListRow = memo(function LotListRow({ lot, isFocused, rowRef, onSelect }: LotListRowProps) {
  return (
    <button
      ref={rowRef}
      type="button"
      className={`integrated-lot-row${isFocused ? " is-focused" : ""}${lot.status === "Inativo" ? " is-inactive" : ""}`}
      aria-label={`Lote ${lot.id} · ${lot.label || "sem identificação"} · ${lot.street || "logradouro não identificado"} · quadra ${lot.block || "não identificada"} · número ${lot.number || "não identificado"}`}
      aria-pressed={isFocused}
      onClick={() => onSelect(lot.id)}
    >
      <span className="integrated-lot-row-main">
        <strong>{lot.label || "Lote sem identificação"}</strong>
        <small>{lot.street || "Logradouro não identificado"} · {lot.neighborhood || "Bairro não identificado"}</small>
        <small>Quadra {lot.block || "não identificada"} · Nº {lot.number || "—"}</small>
        <small>{lot.propertyTypeLabel || "Tipo de uso pendente"} · {lot.registry?.registryCode || lot.id}</small>
      </span>
      <span className={`integrated-lot-status${lot.status === "Pendente" ? " is-pending" : lot.status === "Inativo" ? " is-inactive" : ""}`}>
        {lot.status}
      </span>
    </button>
  );
});

const LotMapPolygon = memo(function LotMapPolygon({ lot, points, isFocused, isDimmed, tabIndex, polygonRef, onFocusLot, onKeyDown, index }: LotMapPolygonProps) {
  return (
    <polygon
      ref={polygonRef}
      className={`integrated-lot-map-shape${isFocused ? " is-focused" : ""}${isDimmed ? " is-muted" : ""}`}
      points={points}
      tabIndex={tabIndex}
      role="button"
      aria-label={`Focar lote ${lot.id} · ${lot.label || "sem identificação"} · ${lot.street || "logradouro não identificado"} · quadra ${lot.block || "não identificada"} · número ${lot.number || "não identificado"}`}
      aria-pressed={isFocused}
      onFocus={() => onFocusLot(lot.id)}
      onClick={() => onFocusLot(lot.id)}
      onKeyDown={(event) => onKeyDown(event, index)}
    >
      <title>{`${lot.id} · ${lot.label || "Lote sem identificação"} · ${lot.street || "Logradouro não identificado"} · Quadra ${lot.block || "não identificada"}`}</title>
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
  registryError,
  onReload,
  isVisible,
  focusedLotId,
  onFocusLot,
  search,
  onSearchChange,
  lotTypes,
  canManageLots,
  onSaveLot,
}: IntegratedLotsWorkspaceProps) {
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const mapViewportRef = useRef<HTMLDivElement | null>(null);
  const mapPanelRef = useRef<HTMLElement | null>(null);
  const listViewportRef = useRef<HTMLDivElement | null>(null);
  const lotRowRefs = useRef(new Map<string, HTMLButtonElement>());
  const lotRowRefCallbacks = useRef(new Map<string, RefCallback<HTMLButtonElement>>());
  const polygonRefs = useRef(new Map<string, SVGPolygonElement>());
  const polygonRefCallbacks = useRef(new Map<string, RefCallback<SVGPolygonElement>>());
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [mapView, setMapView] = useState<MapViewState>(INITIAL_VIEW);
  const [visibleLayerKeys, setVisibleLayerKeys] = useState<Set<string>>(() => dxfEntityState.status === "ready"
    ? new Set(dxfEntityState.data.filter((entity) => DEFAULT_VISIBLE_LAYER_NAMES.has(normalizeDxfLayerName(entity.layer_name))).map((entity) => getDxfLayerKey(entity.layer_name)))
    : new Set());
  const [compactView, setCompactView] = useState<"list" | "map">("list");
  const [showFullExtent, setShowFullExtent] = useState(false);
  const [layerDialogMode, setLayerDialogMode] = useState<"loading" | "loaded" | "empty" | "error" | null>(() => dxfEntityState.status === "loading" ? "loading" : null);
  const [registryDialogLotId, setRegistryDialogLotId] = useState<string | null | undefined>(undefined);
  const [registryForm, setRegistryForm] = useState({
    mapLotId: "",
    registryCode: "",
    cadastralLabel: "",
    blockReference: "",
    streetName: "",
    addressNumber: "",
    neighborhoodName: "",
    propertyTypeCode: "",
    registrationStatus: "PENDENTE" as LotRegistryStatus,
  });
  const [registrySaveError, setRegistrySaveError] = useState<string | null>(null);
  const [savingRegistry, setSavingRegistry] = useState(false);
  const [registryLinkTargetMapLotId, setRegistryLinkTargetMapLotId] = useState<string | null>(null);
  const [registryLinkChoice, setRegistryLinkChoice] = useState("");
  const layerDialogWasOpenRef = useRef(false);
  const layerDialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const layerDialogRef = useRef<HTMLDivElement | null>(null);
  const layerDialogActionRef = useRef<HTMLButtonElement | null>(null);
  const registryDialogRef = useRef<HTMLDivElement | null>(null);
  const registryDialogReturnFocusRef = useRef<HTMLElement | null>(null);
  const registryDialogWasOpenRef = useRef(false);
  const registryDialogOpen = registryDialogLotId !== undefined && isVisible;
  const editingSource = registryDialogLotId === null ? null : lots.find((lot) => lot.id === registryDialogLotId) || null;
  const editingRegistry = editingSource?.registry || null;
  const editingRegistryId = editingRegistry?.id || null;
  const historicalMapLotId = editingRegistry?.mapLotId && !lots.some((lot) => lot.mapLotId === editingRegistry.mapLotId)
    ? editingRegistry.mapLotId
    : null;
  const registryMapLotChoices = useMemo(() => lots.filter((lot) => lot.mapLotId && (!lot.registry || lot.registry.id === editingRegistryId)), [lots, editingRegistryId]);
  const unlinkedRegistryLots = useMemo(() => lots.filter((lot) => lot.registry && !lot.mapLotId), [lots]);

  const dxfEntities = dxfEntityState.status === "ready" ? dxfEntityState.data : EMPTY_DXF_ENTITIES;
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
  const layerCatalog = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; normalizedName: string; entityCount: number; hasDrawableEntities: boolean }>();
    for (const entity of dxfEntities) {
      const normalizedName = normalizeDxfLayerName(entity.layer_name);
      if (normalizedName === "lotes urbanos") continue;
      const key = getDxfLayerKey(entity.layer_name);
        const entityType = entity.entity_type.toUpperCase();
        const hasLineExtent = LINE_ENTITY_TYPES.has(entityType) && Boolean(entity.geometry && entity.geometry.length >= 2 && entity.geometry.some(([x, y]) => x !== entity.geometry![0][0] || y !== entity.geometry![0][1]));
        const hasDrawableEntity = !NON_VISUAL_ENTITY_TYPES.has(entityType) && (hasLineExtent || (POINT_ENTITY_TYPES.has(entityType) && (Boolean(entity.insertion_point) || entity.geometry?.length === 1)));
      const current = groups.get(key);
      if (current) {
        current.entityCount += 1;
        current.hasDrawableEntities ||= hasDrawableEntity;
      } else groups.set(key, { key, label: entity.layer_name?.trim() || "Camada sem nome", normalizedName, entityCount: 1, hasDrawableEntities: hasDrawableEntity });
    }
    return [...groups.values()]
      .sort((left, right) => left.label.localeCompare(right.label, "pt-BR", { sensitivity: "base" }))
      .map((layer) => ({ ...layer, visible: false, color: getLayerColor(layer.label) }));
  }, [dxfEntities]);
  const layers = useMemo(
    () => layerCatalog.map((layer) => ({ ...layer, visible: visibleLayerKeys.has(layer.key) })),
    [layerCatalog, visibleLayerKeys],
  );
  const layerByKey = useMemo(() => new Map(layerCatalog.map((layer) => [layer.key, layer])), [layerCatalog]);
  const overlayPathCatalog = useMemo(() => buildDxfOverlayPaths(dxfEntities, layerByKey, mapView.zoom), [dxfEntities, layerByKey, mapView.zoom]);
  const overlayPaths = useMemo(() => overlayPathCatalog.filter(({ key }) => visibleLayerKeys.has(key)), [overlayPathCatalog, visibleLayerKeys]);
  const dxfCoordinates = useMemo(() => {
    const coordinates: MapLotPoint[] = [];
    for (const entity of dxfEntities) {
      if (normalizeDxfLayerName(entity.layer_name) === "lotes urbanos") continue;
      const entityType = entity.entity_type.toUpperCase();
      const geometry = entity.geometry || [];
      const firstPoint = geometry[0];
      if (
        LINE_ENTITY_TYPES.has(entityType) &&
        geometry.length >= 2 &&
        geometry.some(([x, y]) => x !== firstPoint[0] || y !== firstPoint[1])
      ) {
        coordinates.push(...geometry);
      } else if (POINT_ENTITY_TYPES.has(entityType)) {
        const point = entity.insertion_point || (geometry.length === 1 ? firstPoint : null);
        if (point) coordinates.push(point);
      }
    }
    return coordinates;
  }, [dxfEntities]);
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
  const hasGeometricLayerEntities = useMemo(() => layerCatalog.some((layer) => layer.hasDrawableEntities), [layerCatalog]);
  const hasDrawableOverlay = useMemo(() => layerCatalog.some((layer) => layer.hasDrawableEntities && visibleLayerKeys.has(layer.key)), [layerCatalog, visibleLayerKeys]);
  const hasMapContent = Boolean(mapBounds) && (renderableLots.length > 0 || hasDrawableOverlay);
  const filteredLotIds = useMemo(() => new Set(filteredLots.map((lot) => lot.id)), [filteredLots]);
  const focusedLot = focusedLotId ? lotById.get(focusedLotId) || null : null;
  const focusedGeometry = focusedLotId ? projectedLotById.get(focusedLotId)?.geometry : undefined;
  const hasFocusedGeometry = Boolean(getLotGeometryBounds(focusedGeometry));
  const focusedLotIsFiltered = !focusedLotId || filteredLotIds.has(focusedLotId);
  const mapTabStopId = focusedLotId && hasFocusedGeometry ? focusedLotId : renderableLots[0]?.lot.id || null;
  const mapViewBox = mapBounds
    ? `${mapBounds.minX} ${mapBounds.minY} ${Math.max(1, mapBounds.maxX - mapBounds.minX)} ${Math.max(1, mapBounds.maxY - mapBounds.minY)}`
    : "0 0 100 100";

  useEffect(() => {
    setVisibleLayerKeys(new Set(layerCatalog
      .filter((layer) => DEFAULT_VISIBLE_LAYER_NAMES.has(layer.normalizedName))
      .map((layer) => layer.key)));
  }, [layerCatalog]);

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
    if (registryDialogLotId === undefined || !isVisible) return;
    const source = registryDialogLotId === null ? null : lots.find((lot) => lot.id === registryDialogLotId) || null;
    const registry = source?.registry || null;
    setRegistryForm({
      mapLotId: registryLinkTargetMapLotId || registry?.mapLotId || source?.mapLotId || "",
      registryCode: registry?.registryCode || "",
      cadastralLabel: registry?.cadastralLabel || source?.sourceCadastralLabel || "",
      blockReference: registry?.blockReference || source?.sourceBlockReference || "",
      streetName: registry?.streetName || source?.sourceStreetName || "",
      addressNumber: registry?.addressNumber || "",
      neighborhoodName: registry?.neighborhoodName || source?.sourceNeighborhoodName || "",
      propertyTypeCode: registry?.propertyTypeCode || "",
      registrationStatus: registry?.registrationStatus || "PENDENTE",
    });
    setRegistrySaveError(null);
    const firstField = registryDialogRef.current?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled])');
    (firstField || registryDialogRef.current)?.focus();
  }, [isVisible, registryDialogLotId, lots, registryLinkTargetMapLotId]);

  useEffect(() => {
    if (!registryDialogOpen || typeof document === "undefined") return;
    let inertTarget: HTMLElement | null = workspaceRootRef.current;
    while (inertTarget?.parentElement && inertTarget.parentElement !== document.body) {
      inertTarget = inertTarget.parentElement;
    }
    if (!inertTarget) return;
    const wasInert = inertTarget.hasAttribute("inert");
    inertTarget.setAttribute("inert", "");
    return () => {
      if (!wasInert) inertTarget?.removeAttribute("inert");
    };
  }, [registryDialogOpen]);

  useEffect(() => {
    if (!isVisible) {
      if (registryDialogLotId !== undefined) {
        setRegistryDialogLotId(undefined);
        setRegistryLinkTargetMapLotId(null);
      }
      registryDialogWasOpenRef.current = false;
      registryDialogReturnFocusRef.current = null;
      return;
    }
    if (registryDialogOpen) {
      registryDialogWasOpenRef.current = true;
      return;
    }
    if (!registryDialogWasOpenRef.current) return;
    registryDialogWasOpenRef.current = false;
    const returnFocus = registryDialogReturnFocusRef.current;
    const fallback = focusedLotId ? lotRowRefs.current.get(focusedLotId) : null;
    (returnFocus?.isConnected ? returnFocus : fallback)?.focus();
    registryDialogReturnFocusRef.current = null;
  }, [focusedLotId, isVisible, registryDialogLotId, registryDialogOpen]);

  useEffect(() => {
    if (!registryDialogOpen) return;
    const keepFocusInsideDialog = (event: FocusEvent) => {
      if (registryDialogRef.current?.contains(event.target as Node)) return;
      const firstField = registryDialogRef.current?.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled])');
      (firstField || registryDialogRef.current)?.focus();
    };
    document.addEventListener("focusin", keepFocusInsideDialog);
    return () => document.removeEventListener("focusin", keepFocusInsideDialog);
  }, [registryDialogOpen]);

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
    if (!focusedLotId || viewport.width <= 0 || viewport.height <= 0 || !mapBounds) return;
    const fittedView = focusedGeometry
      ? fitGeometryToViewport(focusedGeometry, mapBounds, viewport, { targetOccupancy: FOCUSED_LOT_TARGET_OCCUPANCY })
      : null;
    setMapView(fittedView || INITIAL_VIEW);
  }, [focusedGeometry, focusedLotId, mapBounds, showFullExtent, viewport]);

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
    setShowFullExtent(false);
    onFocusLot(lotId);
  }, [onFocusLot]);
  const selectListLot = useCallback((lotId: string) => {
    setShowFullExtent(false);
    onFocusLot(lotId);
    setCompactView("map");
  }, [onFocusLot]);
  const openRegistryForm = (lotId: string | null, targetMapLotId: string | null = null) => {
    const activeElement = document.activeElement;
    registryDialogReturnFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;
    setRegistryLinkTargetMapLotId(targetMapLotId);
    setRegistryLinkChoice("");
    setRegistryDialogLotId(lotId);
  };
  const closeRegistryForm = () => {
    setRegistryDialogLotId(undefined);
    setRegistryLinkTargetMapLotId(null);
  };
  const handleRegistrySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRegistry) return;
    const source = registryDialogLotId === null ? null : lots.find((lot) => lot.id === registryDialogLotId) || null;
    const registry = source?.registry || null;
    if (registryForm.registrationStatus === "CONFIRMADO" && !registryForm.propertyTypeCode) {
      setRegistrySaveError("Selecione um tipo de uso antes de confirmar o cadastro.");
      return;
    }
    setSavingRegistry(true);
    setRegistrySaveError(null);
    try {
      await onSaveLot({
        lotId: registry?.id || null,
        mapLotId: registryForm.mapLotId || null,
        registryCode: registryForm.registryCode.trim(),
        cadastralLabel: registryForm.cadastralLabel.trim(),
        blockReference: registryForm.blockReference.trim(),
        streetName: registryForm.streetName.trim(),
        addressNumber: registryForm.addressNumber.trim(),
        neighborhoodName: registryForm.neighborhoodName.trim(),
        propertyTypeCode: registryForm.propertyTypeCode || null,
        registrationStatus: registryForm.registrationStatus,
        expectedVersion: registry?.version ?? null,
      });
      closeRegistryForm();
    } catch (error) {
      setRegistrySaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingRegistry(false);
    }
  };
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
  const handleRegistryDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!savingRegistry) closeRegistryForm();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [...(registryDialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])') || [])];
    if (!focusable.length) {
      event.preventDefault();
      registryDialogRef.current?.focus();
      return;
    }
    const activeElement = document.activeElement;
    const focusIsOutsideDialog = !registryDialogRef.current?.contains(activeElement);
    if (event.shiftKey && (activeElement === focusable[0] || focusIsOutsideDialog)) {
      event.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!event.shiftKey && (activeElement === focusable[focusable.length - 1] || focusIsOutsideDialog)) {
      event.preventDefault();
      focusable[0].focus();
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
    <div ref={workspaceRootRef} className={`integrated-lots-workspace${isVisible ? "" : " is-hidden"}`} aria-busy={layerDialogMode === "loading"}>
      <div className={`integrated-lots-workspace-content${isVisible ? "" : " is-hidden"}`} inert={layerDialogMode || registryDialogOpen ? true : undefined}>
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
          <span className="integrated-lots-eyebrow">Base cadastral</span>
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
            {canManageLots && <button className="integrated-lots-new-button" type="button" onClick={() => openRegistryForm(null)}><Plus size={14} aria-hidden="true" /> Novo lote</button>}
          </div>
        </header>
        {registryError && (
          <div className="integrated-lots-registry-alert" role="alert">
            <strong>Gestão compartilhada temporariamente indisponível</strong>
            <span>{registryError}</span>
            <small>Os lotes continuam visíveis; nenhuma associação será presumida.</small>
            <button type="button" disabled={isLoading} onClick={onReload}>Recarregar cadastro</button>
          </div>
        )}

        <div className="integrated-lots-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar lotes"
            placeholder="Rua, nº, CPF, CNS, RG ou lote"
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
              Atualizando os lotes. Os registros atuais permanecem visíveis.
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

      <section ref={mapPanelRef} id="integrated-lots-map-panel" className={`integrated-lots-map-panel${compactView === "map" ? " is-compact-active" : " is-compact-hidden"}`} aria-label="Mapa e detalhe do lote" tabIndex={-1}>
        <header className="integrated-lots-map-heading">
          <div>
            <span className="integrated-lots-eyebrow">Território integrado</span>
            <h2>Mapa de lotes</h2>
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
                  <label key={layer.key} className="integrated-lots-layer-option">
                    <input
                      type="checkbox"
                      aria-label={`Exibir camada ${layer.label}, ${formatDxfElementCount(layer.entityCount)}`}
                      checked={layer.visible}
                      onChange={(event) => setVisibleLayerKeys((current) => {
                        const next = new Set(current);
                        if (event.target.checked) next.add(layer.key);
                        else next.delete(layer.key);
                        return next;
                      })}
                    />
                    <i style={{ backgroundColor: layer.color }} aria-hidden="true" />
                    <span>{layer.label}</span>
                    <small>{formatCount(layer.entityCount)}</small>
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
              aria-label="Mapa territorial com camadas de referência e polígonos dos lotes; use as setas para navegar e Enter ou espaço para focar"
            >
              <DxfOverlayGroup paths={overlayPaths} isFocusContext={hasFocusedGeometry} />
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
            <span><i className="is-lot" /> Lote cadastral</span>
            <span><i className="is-focused" /> Lote em foco</span>
            <span className="integrated-lots-map-legend-hint">Visibilidade das camadas no controle Camadas acima.</span>
            {layers.filter((layer) => layer.visible).map((layer) => (
              <span key={layer.key}>
                <i className="integrated-lots-map-legend-layer" style={{ backgroundColor: layer.color, borderColor: layer.color }} />
                {getDxfLayerPresentationLabel(layer.label)} · {formatDxfElementCount(layer.entityCount)}
              </span>
            ))}
          </div>
        </div>

        <aside className="integrated-lots-dossier" aria-live="polite" aria-label="Detalhes do lote em foco">
          {focusedLot ? (
            <>
              <div className="integrated-lots-dossier-heading">
                <div>
                  <span className="integrated-lots-eyebrow">Dossiê do lote</span>
                  <h3>{focusedLot.label || "Lote sem identificação"}</h3>
                </div>
                <span className={`integrated-lot-status${focusedLot.status === "Pendente" ? " is-pending" : focusedLot.status === "Inativo" ? " is-inactive" : ""}`}>
                  {focusedLot.status}
                </span>
              </div>
              <dl className="integrated-lots-dossier-grid">
                <div><dt>Quadra</dt><dd>{focusedLot.block || "Não identificada"}</dd></div>
                <div><dt>Logradouro</dt><dd>{focusedLot.street || "Não identificado"}</dd></div>
                <div><dt>Número</dt><dd>{focusedLot.number || "Não identificado"}</dd></div>
                <div><dt>Bairro</dt><dd>{focusedLot.neighborhood || "Não identificado"}</dd></div>
                <div><dt>Tipo de uso</dt><dd>{focusedLot.propertyTypeLabel || "Não classificado"}</dd></div>
                <div><dt>Cadastro municipal</dt><dd>{focusedLot.registry?.registryCode || "Ainda não cadastrado"}</dd></div>
                <div><dt>Identificador</dt><dd>{focusedLot.registry?.id || focusedLot.mapLotId || focusedLot.id}</dd></div>
              </dl>
              {focusedLot.registry?.mapLotId && !focusedLot.mapLotId && (
                <p className="integrated-lots-geometry-note" role="status">
                  O cadastro mantém um vínculo com uma geometria fora da versão publicada atual. Confirme o mapa antes de criar um novo vínculo.
                </p>
              )}
              {canManageLots && <div className="integrated-lots-registry-actions">
                <button className="integrated-lots-new-button" type="button" onClick={() => openRegistryForm(focusedLot.id, focusedLot.mapLotId)}>
                  <Layers3 size={14} aria-hidden="true" /> {focusedLot.registry ? "Gerir cadastro" : "Cadastrar e vincular"}
                </button>
                {focusedLot.mapLotId && unlinkedRegistryLots.length > 0 && <div className="integrated-lots-link-existing">
                  <label><span>Vincular cadastro existente</span><select aria-label="Cadastro sem geometria para vincular" value={registryLinkChoice} onChange={(event) => setRegistryLinkChoice(event.target.value)}>
                    <option value="">Selecione um cadastro</option>
                    {unlinkedRegistryLots.map((lot) => <option key={lot.registry!.id} value={lot.registry!.id}>{lot.registry!.registryCode || lot.registry!.cadastralLabel || lot.registry!.id}</option>)}
                  </select></label>
                  <button type="button" disabled={!registryLinkChoice} onClick={() => {
                    const target = unlinkedRegistryLots.find((lot) => lot.registry?.id === registryLinkChoice);
                    if (!target) return;
                    openRegistryForm(target.id, focusedLot.mapLotId);
                  }}>Vincular à geometria focada</button>
                </div>}
              </div>}
              {!canManageLots && !registryError && <p className="integrated-lots-permission-note">Seu perfil tem acesso de consulta. A gestão do cadastro exige permissão municipal autorizada.</p>}
              {!hasFocusedGeometry && (
                <p className="integrated-lots-geometry-note" role="status">Geometria indisponível para este lote.</p>
              )}
            </>
          ) : (
            <div className="integrated-lots-dossier-empty">
              <strong>Selecione um lote</strong>
              <span>Escolha uma linha ou um polígono para abrir os detalhes e enquadrar o lote no mapa.</span>
            </div>
          )}
        </aside>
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
            ? `Aguarde enquanto as geometrias de referência são preparadas${publishedMap?.fileName ? ` para ${publishedMap.fileName}` : ""}. As ações da tela estão temporariamente bloqueadas.`
            : layerDialogMode === "loaded"
              ? "As camadas publicadas foram carregadas. A lista, o mapa, as ferramentas de gestão e os vínculos cadastrais estão liberados."
              : layerDialogMode === "error"
                ? `A lista e as geometrias disponíveis permanecem acessíveis, mas as camadas extras não foram liberadas. ${dxfEntityState.status === "error" ? dxfEntityState.error : "Nenhum rascunho será usado como alternativa."}`
                : "Nenhuma camada adicional com representação cartográfica foi retornada. A lista e os polígonos publicados estão liberados; camadas de referência extras não foram habilitadas."}</p>
          {layerDialogMode === "loading" ? <div className="integrated-lots-load-progress" role="status"><i /><span>Consultando a publicação atual no Supabase…</span></div> : <button ref={layerDialogActionRef} className="integrated-lots-new-button" type="button" onClick={() => setLayerDialogMode(null)}>{layerDialogMode === "loaded" ? "Acessar funcionalidades" : "Continuar para os lotes"}</button>}
        </div>
      </div>}
      {registryDialogOpen && typeof document !== "undefined" && createPortal(<div className="integrated-lot-registry-backdrop">
        <div ref={registryDialogRef} className="integrated-lot-registry-dialog" role="dialog" aria-modal="true" aria-labelledby="integrated-lot-registry-title" onKeyDown={handleRegistryDialogKeyDown} tabIndex={-1}>
          <header className="integrated-lot-registry-heading">
            <div><span className="integrated-lots-eyebrow">Cadastro compartilhado</span><h2 id="integrated-lot-registry-title">{editingRegistryId ? "Gerir cadastro do lote" : "Cadastrar novo lote"}</h2></div>
            <button type="button" className="integrated-lot-registry-close" aria-label="Fechar cadastro de lote" disabled={savingRegistry} onClick={closeRegistryForm}><X size={18} /></button>
          </header>
          <p className="integrated-lot-registry-description">O cadastro municipal é compartilhado entre módulos. A geometria DXF versionada permanece intacta; endereços e classificações são dados cadastrais revisáveis.</p>
          <form className="integrated-lot-registry-form" onSubmit={(event) => void handleRegistrySubmit(event)}>
            <label><span>Código cadastral municipal (opcional)</span><input value={registryForm.registryCode} onChange={(event) => setRegistryForm((current) => ({ ...current, registryCode: event.target.value }))} maxLength={120} autoComplete="off" /></label>
            <label><span>Identificação do lote</span><input value={registryForm.cadastralLabel} onChange={(event) => setRegistryForm((current) => ({ ...current, cadastralLabel: event.target.value }))} maxLength={240} /></label>
            <div className="integrated-lot-registry-form-grid">
              <label><span>Quadra / referência</span><input value={registryForm.blockReference} onChange={(event) => setRegistryForm((current) => ({ ...current, blockReference: event.target.value }))} maxLength={160} /></label>
              <label><span>Número</span><input value={registryForm.addressNumber} onChange={(event) => setRegistryForm((current) => ({ ...current, addressNumber: event.target.value }))} maxLength={80} /></label>
            </div>
            <label><span>Logradouro</span><input value={registryForm.streetName} onChange={(event) => setRegistryForm((current) => ({ ...current, streetName: event.target.value }))} maxLength={240} /></label>
            <label><span>Bairro</span><input value={registryForm.neighborhoodName} onChange={(event) => setRegistryForm((current) => ({ ...current, neighborhoodName: event.target.value }))} maxLength={160} /></label>
            <label><span>Tipo de uso {registryForm.registrationStatus === "CONFIRMADO" ? "(obrigatório para confirmar)" : "(opcional enquanto pendente)"}</span><select value={registryForm.propertyTypeCode} required={registryForm.registrationStatus === "CONFIRMADO"} onChange={(event) => setRegistryForm((current) => ({ ...current, propertyTypeCode: event.target.value }))}>
              <option value="">Selecione um tipo</option>
              {lotTypes.map((type) => <option key={type.code} value={type.code}>{type.label}</option>)}
            </select></label>
            <label><span>Situação cadastral</span><select value={registryForm.registrationStatus} onChange={(event) => setRegistryForm((current) => ({ ...current, registrationStatus: event.target.value as LotRegistryStatus }))}>
              <option value="PENDENTE">Pendente de conferência</option>
              <option value="CONFIRMADO">Confirmado</option>
              <option value="INATIVO">Inativo</option>
            </select></label>
            <label><span>Geometria da versão publicada atual (opcional)</span><select value={registryForm.mapLotId} onChange={(event) => setRegistryForm((current) => ({ ...current, mapLotId: event.target.value }))}>
              <option value="">Sem geometria vinculada</option>
              {historicalMapLotId && <option value={historicalMapLotId}>Vínculo histórico existente · preservar sem alterar</option>}
              {registryMapLotChoices.map((lot) => <option key={lot.mapLotId} value={lot.mapLotId!}>{lot.label || "Lote sem identificação"} · {lot.mapLotId}</option>)}
            </select></label>
            <p className="integrated-lot-registry-note">O catálogo de tipos é operacional e interno, alinhado ao documento municipal de apoio. Não define códigos de exportação oficial.</p>
            {registrySaveError && <p className="integrated-lot-registry-error" role="alert">{registrySaveError}</p>}
            <div className="integrated-lot-registry-actions">
              <button type="button" className="integrated-lot-registry-cancel" disabled={savingRegistry} onClick={closeRegistryForm}>Cancelar</button>
              <button type="submit" className="integrated-lots-new-button" disabled={savingRegistry}>{savingRegistry ? <LoaderCircle size={15} className="is-spinning" /> : <Save size={15} />} {savingRegistry ? "Salvando…" : "Salvar cadastro"}</button>
            </div>
          </form>
        </div>
      </div>, document.body)}
    </div>
  );
}
