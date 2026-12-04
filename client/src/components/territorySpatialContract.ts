/** Identificador estável do cadastro municipal de lote (municipal_lots.id). */
export type StableMunicipalLotReference = Readonly<{
  kind: "stable-municipal-lot";
  id: string;
}>;

/**
 * Referência de geometria válida somente dentro da importação indicada.
 * Não usar geometryId como FK permanente entre módulos.
 */
export type VersionedLotGeometryReference = Readonly<{
  kind: "versioned-lot-geometry";
  importId: string;
  geometryId: string;
  sourceHandle: string | null;
  layerName: string | null;
}>;

/** Referência de entidade DXF igualmente limitada à importação de origem. */
export type VersionedDxfEntityReference = Readonly<{
  kind: "versioned-dxf-entity";
  importId: string;
  entityIndex: number;
  handle: string | null;
  layerName: string | null;
  entityType: string;
}>;

export type VersionedMapFeatureReference =
  | VersionedLotGeometryReference
  | VersionedDxfEntityReference;

/**
 * Contrato espacial do lote: a identidade cadastral pode sobreviver a versões;
 * a geometria sempre pertence a uma importação específica.
 */
export type LotSpatialReference = Readonly<{
  stable: StableMunicipalLotReference | null;
  geometry: VersionedLotGeometryReference | null;
}>;

export type CreateLotSpatialReferenceInput = Readonly<{
  stableMunicipalLotId?: string | null;
  importId?: string | null;
  geometryId?: string | null;
  sourceHandle?: string | null;
  layerName?: string | null;
}>;

function cleanIdentifier(value: string | null | undefined) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Cria o vínculo tipado sem colapsar IDs de namespaces diferentes.
 * Uma geometria só pode ser representada com importId e geometryId juntos.
 */
export function createLotSpatialReference(
  input: CreateLotSpatialReferenceInput,
): LotSpatialReference {
  const stableId = cleanIdentifier(input.stableMunicipalLotId);
  const importId = cleanIdentifier(input.importId);
  const geometryId = cleanIdentifier(input.geometryId);

  if (Boolean(importId) !== Boolean(geometryId)) {
    throw new Error(
      "Uma geometria versionada exige o identificador da importação e o identificador da geometria.",
    );
  }

  return {
    stable: stableId ? { kind: "stable-municipal-lot", id: stableId } : null,
    geometry:
      importId && geometryId
        ? {
            kind: "versioned-lot-geometry",
            importId,
            geometryId,
            sourceHandle: cleanIdentifier(input.sourceHandle),
            layerName: cleanIdentifier(input.layerName),
          }
        : null,
  };
}
