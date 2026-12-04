import type { KeyboardEvent } from "react";
import type { TerritoryDxfMapFeature, TerritoryMapFeatureSelection, TerritoryMapLayer } from "./territoryMapFeatures";
import type { MapLotPoint } from "./mapLogic";

export type TerritoryMapRendererProps = Readonly<{
  versionId: string | null;
  features: readonly TerritoryDxfMapFeature[];
  layers: readonly TerritoryMapLayer[];
  selection: TerritoryMapFeatureSelection;
  zoom: number;
  isFocusContext: boolean;
  onSelectFeature: (feature: TerritoryDxfMapFeature) => void;
}>;

function pointsAttribute(points: readonly MapLotPoint[]) {
  return points.map(([x, y]) => `${x},${y}`).join(" ");
}

function accessibleFeatureLabel(feature: TerritoryDxfMapFeature) {
  const location = feature.layerName || "Camada sem nome";
  const handle = feature.handle ? ` · handle ${feature.handle}` : "";
  return `Selecionar entidade DXF ${feature.entityType} ${feature.entityIndex} · ${location}${handle}`;
}

function pointMarkerPath([x, y]: MapLotPoint, zoom: number) {
  const halfSize = 0.45 / Math.max(zoom, 0.01);
  return `M${x - halfSize},${y}L${x + halfSize},${y}M${x},${y - halfSize}L${x},${y + halfSize}`;
}

export function TerritoryMapRenderer({
  versionId,
  features,
  layers,
  selection,
  zoom,
  isFocusContext,
  onSelectFeature,
}: TerritoryMapRendererProps) {
  const visibleLayerIds = new Set(layers.filter((layer) => layer.visible).map((layer) => layer.id));
  const colorByLayer = new Map(layers.map((layer) => [layer.id, layer.color] as const));
  const renderedFeatures = features.filter((feature) =>
    feature.versionId === versionId && visibleLayerIds.has(feature.layerId) && feature.geometry !== null,
  );
  const selectedFeatureId = selection?.kind === "dxf" ? selection.featureId : null;
  const handleFeatureKeyDown = (event: KeyboardEvent<SVGElement>, feature: TerritoryDxfMapFeature, index: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectFeature(feature);
      return;
    }
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
    if (!direction || !renderedFeatures.length) return;
    event.preventDefault();
    const next = renderedFeatures[(index + direction + renderedFeatures.length) % renderedFeatures.length];
    onSelectFeature(next);
    const focusNext = () => document.getElementById(`territory-map-feature-${encodeURIComponent(next.id)}`)?.focus();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(focusNext);
    else queueMicrotask(focusNext);
  };

  return (
    <g
      className={`integrated-lots-dxf-overlays${isFocusContext ? " is-focus-context" : ""}`}
      aria-label="Feições das camadas DXF visíveis"
      role="group"
    >
      {renderedFeatures.map((feature, index) => {
        const geometry = feature.geometry;
        if (!geometry) return null;
        const color = colorByLayer.get(feature.layerId) || "#475569";
        const selected = feature.id === selectedFeatureId;
        const common = {
          id: `territory-map-feature-${encodeURIComponent(feature.id)}`,
          className: `territory-map-feature territory-map-feature--${geometry.kind}${selected ? " is-selected" : ""}`,
          tabIndex: selected || (!selectedFeatureId && index === 0) ? 0 : -1,
          role: "button" as const,
          "aria-label": accessibleFeatureLabel(feature),
          "aria-pressed": selected,
          onFocus: () => onSelectFeature(feature),
          onClick: () => onSelectFeature(feature),
          onKeyDown: (event: KeyboardEvent<SVGElement>) => handleFeatureKeyDown(event, feature, index),
          vectorEffect: "non-scaling-stroke" as const,
          stroke: color,
          fill: "none",
        };
        if (geometry.kind === "area") {
          return (
            <polygon
              key={feature.id}
              {...common}
              points={pointsAttribute(geometry.coordinates)}
              fill={color}
              fillOpacity={selected ? 0.34 : 0.16}
              strokeWidth={selected ? 1.6 : 0.8}
            >
              <title>{accessibleFeatureLabel(feature)}</title>
            </polygon>
          );
        }
        if (geometry.kind === "line") {
          return (
            <polyline key={feature.id} {...common} points={pointsAttribute(geometry.coordinates)} strokeWidth={selected ? 2 : 1.2}>
              <title>{accessibleFeatureLabel(feature)}</title>
            </polyline>
          );
        }
        const coordinate = geometry.kind === "text" ? geometry.anchor : geometry.coordinate;
        const description = geometry.kind === "text" ? ` · texto: ${geometry.text}` : "";
        return (
          <path
            key={feature.id}
            {...common}
            d={pointMarkerPath(coordinate, zoom)}
            strokeWidth={selected ? 2 : 1.35}
            aria-label={`${accessibleFeatureLabel(feature)}${description}`}
          >
            <title>{`${accessibleFeatureLabel(feature)}${description}`}</title>
          </path>
        );
      })}
    </g>
  );
}
