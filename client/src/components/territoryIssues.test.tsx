import { describe, expect, it } from "vitest";
import { summarizeQuadraPointAnnotations, validateTerritoryIssues } from "./territoryIssues";
import type { DxfMapEntity } from "./mapLogic";

const entity = (overrides: Partial<DxfMapEntity>): DxfMapEntity => ({
  entity_index: 1,
  entity_type: "POINT",
  layer_name: "Camada sintética",
  handle: "A1",
  text_content: null,
  metadata: null,
  geometry: null,
  insertion_point: [1, 2],
  ...overrides,
});

const pendingLot = {
  id: "lot-id-1",
  mapLotId: "lot-id-1",
  sourceHandle: "F1",
  layerName: "Lotes_Urbanos",
  label: "Lote sem geometria",
  status: "Pendente" as const,
};

describe("validadores determinísticos de pendências territoriais", () => {
  it("identifica geometria de lote não validada com regra, origem e ação que não edita a publicação", () => {
    const issues = validateTerritoryIssues("published-version", [pendingLot], []);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      id: "published-version:lot:lot-id-1:geometry-unavailable",
      ruleId: "LOT_GEOMETRY_UNAVAILABLE",
      severity: "error",
      status: "Aberta",
      source: { kind: "lot", lotId: "lot-id-1", entityIndex: null, handle: "F1" },
    });
    expect(issues[0].proposedAction).toContain("DXF original");
    expect(issues[0].proposedAction).toContain("rascunho");
    expect(issues[0].technicalDetails).toContain("A geometria publicada não será corrigida nem inferida automaticamente.");
  });

  it("sinaliza handles duplicados e texto substituído por regras separadas, ordenadas e reproduzíveis", () => {
    const entities = [
      entity({ entity_index: 2, handle: "AB", entity_type: "LINE" }),
      entity({ entity_index: 4, handle: "ab", entity_type: "MTEXT", layer_name: "Rótulos", text_content: "Praça \uFFFD" }),
    ];
    const first = validateTerritoryIssues("version-1", [], entities);
    const second = validateTerritoryIssues("version-1", [], [...entities].reverse());
    expect(first).toEqual(second);
    expect(first.map((issue) => issue.ruleId)).toEqual(["DXF_DUPLICATE_HANDLE", "DXF_TEXT_REPLACEMENT_CHARACTER"]);
    expect(first[0].source).toMatchObject({ entityIndex: 4, handle: "ab", layerName: "Rótulos" });
    expect(first[1].technicalDetails).toContain("Texto recebido: Praça \uFFFD");
    expect(first.every((issue) => issue.status === "Aberta")).toBe(true);
  });

  it("não classifica entidades sem geometria como falhas de lote automaticamente", () => {
    const issues = validateTerritoryIssues("version-1", [], [entity({ entity_type: "INSERT", geometry: null })]);
    expect(issues).toEqual([]);
  });

  it("conta anotações Quadras_Point e valores distintos sem interpretar os pontos como polígonos", () => {
    const entities = [
      ...Array.from({ length: 57 }, (_, index) => entity({
        entity_index: index + 1,
        entity_type: index % 2 ? "MTEXT" : "TEXT",
        layer_name: "Quadras_Point",
        handle: `Q${index + 1}`,
        text_content: `Quadra ${index % 53 + 1}`,
      })),
      entity({ entity_index: 99, entity_type: "TEXT", layer_name: "Lotes_Urbanos", text_content: "Não contar" }),
    ];
    expect(summarizeQuadraPointAnnotations(entities)).toEqual({ annotationCount: 57, distinctValueCount: 53 });
  });

  it("mantém chaves diferentes para a mesma feição em versões distintas", () => {
    const first = validateTerritoryIssues("published-1", [pendingLot], [])[0];
    const second = validateTerritoryIssues("published-2", [pendingLot], [])[0];
    expect(first.id).not.toBe(second.id);
  });
});
