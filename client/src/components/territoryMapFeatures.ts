import {
  getDxfLayerKey,
  getLotGeometryBounds,
  normalizeDxfLayerName,
  type DxfMapEntity,
  type MapLoadState,
  type MapLotPoint,
  type PublishedMapVersion,
} from "./mapLogic";
import type { VersionedDxfEntityReference } from "./territorySpatialContract";

export type TerritoryMapVersion = Readonly<PublishedMapVersion>;

export type TerritoryDxfGeometry =
  | Readonly<{ kind: "area"; coordinates: readonly MapLotPoint[] }>
  | Readonly<{ kind: "line"; coordinates: readonly MapLotPoint[] }>
  | Readonly<{ kind: "point" | "insertion"; coordinate: MapLotPoint }>
  | Readonly<{ kind: "text"; anchor: MapLotPoint; text: string }>;

export type TerritoryDxfMapFeature = Readonly<{
  id: string;
  versionId: string;
  layerId: string;
  layerName: string | null;
  entityIndex: number;
  entityType: string;
  handle: string | null;
  textContent: string | null;
  source: VersionedDxfEntityReference;
  geometry: TerritoryDxfGeometry | null;
  /** Posição recebida ou derivada de uma geometria realmente persistida; nunca inferida de vizinhança. */
  location: MapLotPoint | null;
}>;

export type TerritoryMapLayer = Readonly<{
  id: string;
  sourceName: string | null;
  label: string;
  color: string;
  entityCount: number;
  renderableFeatureCount: number;
  visible: boolean;
  availability: "ready" | "no-renderable-features";
}>;

export type TerritoryMapFeatureSelection =
  | Readonly<{ kind: "lot"; featureId: string; versionId: string; lotId: string }>
  | Readonly<{ kind: "dxf"; featureId: string; versionId: string; entityIndex: number; layerId: string }>
  | null;

export type TerritoryMapFeatureLoadState = Readonly<{
  versionId: string | null;
  state: MapLoadState<readonly TerritoryDxfMapFeature[]>;
  loadedPages: number;
  loadedEntities: number;
}>;

export type TerritoryMapFocusRequest = Readonly<{
  versionId: string;
  featureId: string;
  layerId: string;
  location: MapLotPoint | null;
}>;

export function createTerritoryMapFeatureLoadState(
  versionId: string | null,
  entityState: MapLoadState<DxfMapEntity[]>,
  features: readonly TerritoryDxfMapFeature[],
): TerritoryMapFeatureLoadState {
  const progress = "progress" in entityState ? entityState.progress : undefined;
  if (entityState.status === "ready") {
    return {
      versionId,
      state: { status: "ready", data: features, error: null, ...(progress ? { progress } : {}) },
      loadedPages: progress?.pagesLoaded || 0,
      loadedEntities: progress?.entitiesLoaded ?? entityState.data.length,
    };
  }
  if (entityState.status === "error") {
    return {
      versionId,
      state: { status: "error", data: null, error: entityState.error, ...(progress ? { progress } : {}) },
      loadedPages: progress?.pagesLoaded || 0,
      loadedEntities: progress?.entitiesLoaded || 0,
    };
  }
  if (entityState.status === "idle") {
    return { versionId, state: { status: "idle", data: null, error: null }, loadedPages: 0, loadedEntities: 0 };
  }
  return {
    versionId,
    state: { status: "loading", data: null, error: null, ...(progress ? { progress } : {}) },
    loadedPages: progress?.pagesLoaded || 0,
    loadedEntities: progress?.entitiesLoaded || 0,
  };
}

export type TerritoryMapLot = Readonly<{
  id: string;
  featureId: string;
  versionId: string;
  label: string;
  block: string;
  street: string;
  neighborhood: string;
  status: "Conferido" | "Pendente";
  sourceHandle: string | null;
  layerName: string | null;
  coordinates: readonly MapLotPoint[];
}>;

const LINE_ENTITY_TYPES = new Set(["LINE", "LWPOLYLINE", "POLYLINE", "ARC", "SPLINE"]);
const POLYLINE_ENTITY_TYPES = new Set(["LWPOLYLINE", "POLYLINE"]);
const POINT_ENTITY_TYPES = new Set(["POINT"]);
const TEXT_ENTITY_TYPES = new Set(["TEXT", "MTEXT", "ATTRIB", "ATTDEF"]);
const LOCATABLE_INSERTION_TYPES = new Set(["LINE", "POINT", "INSERT", "TEXT", "MTEXT", "ATTRIB", "ATTDEF"]);

function finitePoint(value: unknown): MapLotPoint | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const x = Number(value[0]);
  const y = Number(value[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

function finiteGeometry(value: DxfMapEntity["geometry"]): MapLotPoint[] {
  if (!Array.isArray(value) || !value.length) return [];
  const points = value.map(finitePoint);
  // Não remova vértices inválidos: isso poderia fabricar um segmento entre pontos não adjacentes.
  return points.every((point): point is MapLotPoint => point !== null) ? points : [];
}

function hasDistinctExtent(points: readonly MapLotPoint[]) {
  if (points.length < 2) return false;
  const [firstX, firstY] = points[0];
  return points.some(([x, y]) => x !== firstX || y !== firstY);
}

function normalizedText(value: string | null | undefined) {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return text || null;
}

function classifyGeometry(entity: DxfMapEntity, points: readonly MapLotPoint[], insertion: MapLotPoint | null): TerritoryDxfGeometry | null {
  const type = entity.entity_type.toUpperCase();
  const text = normalizedText(entity.text_content);

  if (TEXT_ENTITY_TYPES.has(type) && text && insertion) return { kind: "text", anchor: insertion, text };

  if (POLYLINE_ENTITY_TYPES.has(type) && entity.metadata?.closed === true && getLotGeometryBounds(points)) {
    return { kind: "area", coordinates: points };
  }

  if (LINE_ENTITY_TYPES.has(type) && hasDistinctExtent(points)) {
    return { kind: "line", coordinates: points };
  }

  if (POINT_ENTITY_TYPES.has(type)) {
    const point = insertion || (points.length === 1 ? points[0] : null);
    if (point) return { kind: "point", coordinate: point };
  }

  // INSERT conserva somente o ponto de inserção conhecido; qualquer geometria
  // auxiliar recebida não é expandida nem interpretada como contorno do bloco.
  if (type === "INSERT" && insertion) return { kind: "insertion", coordinate: insertion };

  // Texto sem conteúdo segue localizável pelo ponto recebido, sem criar rótulo.
  if (TEXT_ENTITY_TYPES.has(type) && insertion) return { kind: "insertion", coordinate: insertion };

  return null;
}

/**
 * Normaliza somente campos persistidos da entidade publicada. Identidade inclui
 * a importação, pois entity_index e handle não são referências globais.
 */
export function createTerritoryDxfMapFeatures(versionId: string, entities: readonly DxfMapEntity[]): TerritoryDxfMapFeature[] {
  if (!versionId.trim()) return [];

  return [...entities]
    .filter((entity) => Number.isSafeInteger(entity.entity_index) && entity.entity_index >= 0)
    .filter((entity) => normalizeDxfLayerName(entity.layer_name) !== "lotes urbanos")
    .sort((left, right) => left.entity_index - right.entity_index)
    .map((entity) => {
      const layerId = getDxfLayerKey(entity.layer_name);
      const points = finiteGeometry(entity.geometry);
      const insertion = finitePoint(entity.insertion_point);
      const geometry = classifyGeometry(entity, points, insertion);
      const type = entity.entity_type.toUpperCase();
      const location = geometry
        ? geometry.kind === "area" || geometry.kind === "line"
          ? geometry.coordinates[0] || null
          : geometry.kind === "text"
            ? geometry.anchor
            : geometry.coordinate
        : LOCATABLE_INSERTION_TYPES.has(type)
          ? insertion
          : null;
      const handle = typeof entity.handle === "string" && entity.handle.trim() ? entity.handle.trim() : null;
      const layerName = typeof entity.layer_name === "string" && entity.layer_name.trim() ? entity.layer_name.trim() : null;
      const textContent = normalizedText(entity.text_content);
      return {
        id: `${versionId}:dxf:${entity.entity_index}`,
        versionId,
        layerId,
        layerName,
        entityIndex: entity.entity_index,
        entityType: type,
        handle,
        textContent,
        source: {
          kind: "versioned-dxf-entity",
          importId: versionId,
          entityIndex: entity.entity_index,
          handle,
          layerName,
          entityType: type,
        },
        geometry,
        location,
      };
    });
}

export function createTerritoryMapLayers(
  entities: readonly DxfMapEntity[],
  features: readonly TerritoryDxfMapFeature[],
  visibleLayerIds: ReadonlySet<string>,
  getColor: (sourceName: string) => string,
): TerritoryMapLayer[] {
  const counts = new Map<string, { sourceName: string | null; entityCount: number }>();
  for (const entity of entities) {
    if (normalizeDxfLayerName(entity.layer_name) === "lotes urbanos") continue;
    const id = getDxfLayerKey(entity.layer_name);
    const current = counts.get(id);
    if (current) current.entityCount += 1;
    else counts.set(id, { sourceName: entity.layer_name?.trim() || null, entityCount: 1 });
  }
  const renderableCounts = new Map<string, number>();
  for (const feature of features) {
    if (feature.geometry) renderableCounts.set(feature.layerId, (renderableCounts.get(feature.layerId) || 0) + 1);
  }
  return [...counts.entries()]
    .sort(([, left], [, right]) => (left.sourceName || "Camada sem nome").localeCompare(right.sourceName || "Camada sem nome", "pt-BR", { sensitivity: "base" }))
    .map(([id, { sourceName, entityCount }]) => {
      const renderableFeatureCount = renderableCounts.get(id) || 0;
      const label = sourceName || "Camada sem nome";
      return {
        id,
        sourceName,
        label,
        color: getColor(label),
        entityCount,
        renderableFeatureCount,
        visible: visibleLayerIds.has(id),
        availability: renderableFeatureCount ? "ready" : "no-renderable-features",
      };
    });
}

export function getTerritoryFeatureCoordinates(feature: TerritoryDxfMapFeature): readonly MapLotPoint[] | null {
  if (feature.geometry?.kind === "area" || feature.geometry?.kind === "line") return feature.geometry.coordinates;
  const point = feature.geometry?.kind === "text"
    ? feature.geometry.anchor
    : feature.geometry?.kind === "point" || feature.geometry?.kind === "insertion"
      ? feature.geometry.coordinate
      : feature.location;
  return point ? [point] : null;
}

export function describeTerritoryFeatureGeometry(feature: TerritoryDxfMapFeature) {
  switch (feature.geometry?.kind) {
    case "area": return `Área fechada · ${feature.geometry.coordinates.length.toLocaleString("pt-BR")} vértices`;
    case "line": return `Linha · ${feature.geometry.coordinates.length.toLocaleString("pt-BR")} pontos`;
    case "point": return "Ponto DXF";
    case "insertion": return "Ponto de inserção DXF";
    case "text": return "Texto DXF com ponto de inserção";
    default: return feature.location ? "Geometria indisponível · ponto de origem disponível" : "Geometria/localização indisponível";
  }
}
