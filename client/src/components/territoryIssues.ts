import { normalizeDxfLayerName, type DxfMapEntity } from "./mapLogic";

type PendingLotInput = Readonly<{
  id: string;
  mapLotId: string;
  sourceHandle: string;
  layerName: string | null;
  label: string;
  status: "Conferido" | "Pendente";
}>;

export type TerritoryIssue = Readonly<{
  id: string;
  ruleId: "LOT_GEOMETRY_UNAVAILABLE" | "DXF_DUPLICATE_HANDLE" | "DXF_TEXT_REPLACEMENT_CHARACTER";
  title: string;
  message: string;
  severity: "error" | "warning";
  status: "Aberta";
  source: Readonly<{
    kind: "lot" | "dxf-entity";
    lotId: string | null;
    entityIndex: number | null;
    handle: string | null;
    layerName: string | null;
    entityType: string | null;
  }>;
  technicalDetails: readonly string[];
  proposedAction: string;
}>;

export type QuadraPointAnnotationSummary = Readonly<{
  annotationCount: number;
  distinctValueCount: number;
}>;

const TEXT_ENTITY_TYPES = new Set(["TEXT", "MTEXT", "ATTRIB", "ATTDEF"]);
const SEVERITY_ORDER: Record<TerritoryIssue["severity"], number> = { error: 0, warning: 1 };

function entitySource(entity: DxfMapEntity, lotId: string | null = null): TerritoryIssue["source"] {
  return {
    kind: "dxf-entity",
    lotId,
    entityIndex: entity.entity_index,
    handle: entity.handle?.trim() || null,
    layerName: entity.layer_name?.trim() || null,
    entityType: entity.entity_type.toUpperCase(),
  };
}

/**
 * Regras locais, determinísticas e conservadoras: nenhuma feição ausente é
 * reconstruída por inferência, e a lista recebida é tratada como somente leitura.
 */
export function validateTerritoryIssues(
  importId: string,
  lots: readonly PendingLotInput[],
  entities: readonly DxfMapEntity[],
): TerritoryIssue[] {
  if (!importId.trim()) return [];
  const issues: TerritoryIssue[] = [];
  const entitiesByHandle = new Map<string, DxfMapEntity[]>();
  for (const entity of entities) {
    const handle = entity.handle?.trim().toUpperCase();
    if (!handle) continue;
    const matches = entitiesByHandle.get(handle) || [];
    matches.push(entity);
    entitiesByHandle.set(handle, matches);
  }
  const lotsByHandle = new Map<string, PendingLotInput>();
  for (const lot of lots) {
    const handle = lot.sourceHandle.trim().toUpperCase();
    if (handle && !lotsByHandle.has(handle)) lotsByHandle.set(handle, lot);
  }

  for (const lot of lots) {
    if (lot.status !== "Pendente") continue;
    const sourceEntity = entitiesByHandle.get(lot.sourceHandle.trim().toUpperCase())?.[0];
    issues.push({
      id: `${importId}:lot:${lot.mapLotId}:geometry-unavailable`,
      ruleId: "LOT_GEOMETRY_UNAVAILABLE",
      title: `Geometria de lote não validada: ${lot.label || lot.mapLotId}`,
      message: "Geometria indisponível ou não validada positivamente na versão publicada; a falha pertence à feição cartográfica, não a dados pessoais ou setoriais.",
      severity: "error",
      status: "Aberta",
      source: sourceEntity ? entitySource(sourceEntity, lot.id) : {
        kind: "lot", lotId: lot.id, entityIndex: null,
        handle: lot.sourceHandle || null, layerName: lot.layerName, entityType: null,
      },
      technicalDetails: [
        `Importação publicada: ${importId}`,
        `Identidade da feição: ${lot.mapLotId}`,
        `Handle DXF: ${lot.sourceHandle || "não informado"}`,
        `Camada: ${lot.layerName || "não informada"}`,
        "A geometria publicada não será corrigida nem inferida automaticamente.",
      ],
      proposedAction: "Conferir o contorno no DXF original e importar a correção como novo rascunho para revisão.",
    });
  }

  for (const [handle, matches] of entitiesByHandle) {
    if (matches.length < 2) continue;
    const ordered = [...matches].sort((left, right) => left.entity_index - right.entity_index);
    const firstIndex = ordered[0].entity_index;
    for (const duplicate of ordered.slice(1)) {
      const linkedLot = lotsByHandle.get(handle);
      issues.push({
        id: `${importId}:dxf:${duplicate.entity_index}:duplicate-handle:${handle}`,
        ruleId: "DXF_DUPLICATE_HANDLE",
        title: `Handle DXF duplicado: ${duplicate.handle?.trim() || handle}`,
        message: `O handle aparece ${matches.length} vezes nesta importação; as entidades não podem ser associadas com segurança apenas por esse identificador.`,
        severity: "warning",
        status: "Aberta",
        source: entitySource(duplicate, linkedLot?.id || null),
        technicalDetails: [
          `Importação: ${importId}`,
          `Entidade desta ocorrência: índice ${duplicate.entity_index}`,
          `Outra ocorrência de referência: índice ${firstIndex}`,
          `Tipo/camada: ${duplicate.entity_type.toUpperCase()} · ${duplicate.layer_name || "camada sem nome"}`,
        ],
        proposedAction: "Comparar as ocorrências no DXF original; corrija a origem e reimporte em rascunho se a duplicidade for indevida.",
      });
    }
  }

  for (const entity of entities) {
    if (!TEXT_ENTITY_TYPES.has(entity.entity_type.toUpperCase()) || !entity.text_content?.includes("\uFFFD")) continue;
    issues.push({
      id: `${importId}:dxf:${entity.entity_index}:text-replacement-character`,
      ruleId: "DXF_TEXT_REPLACEMENT_CHARACTER",
      title: `Texto com caractere de substituição · entidade ${entity.entity_index}`,
      message: "O texto contém U+FFFD, indicando que algum caractere pode ter sido substituído durante a interpretação do DXF.",
      severity: "warning",
      status: "Aberta",
      source: entitySource(entity),
      technicalDetails: [
        `Importação: ${importId}`,
        `Entidade: ${entity.entity_type.toUpperCase()} · índice ${entity.entity_index}`,
        `Handle: ${entity.handle?.trim() || "não informado"}`,
        `Camada: ${entity.layer_name?.trim() || "não informada"}`,
        `Texto recebido: ${entity.text_content}`,
      ],
      proposedAction: "Conferir o texto e o codepage no arquivo original; se necessário, corrigir o DXF e reimportar em rascunho.",
    });
  }

  return issues.sort((left, right) =>
    SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity]
      || (left.source.entityIndex ?? Number.MAX_SAFE_INTEGER) - (right.source.entityIndex ?? Number.MAX_SAFE_INTEGER)
      || left.id.localeCompare(right.id),
  );
}

/** A camada é informativa: seus textos não são interpretados como polígonos. */
export function summarizeQuadraPointAnnotations(entities: readonly DxfMapEntity[]): QuadraPointAnnotationSummary {
  const annotations = entities.filter((entity) =>
    normalizeDxfLayerName(entity.layer_name) === "quadras point"
      && TEXT_ENTITY_TYPES.has(entity.entity_type.toUpperCase()),
  );
  const distinctValues = new Set(
    annotations
      .map((entity) => entity.text_content?.replace(/\s+/g, " ").trim() || "")
      .filter(Boolean),
  );
  return { annotationCount: annotations.length, distinctValueCount: distinctValues.size };
}
