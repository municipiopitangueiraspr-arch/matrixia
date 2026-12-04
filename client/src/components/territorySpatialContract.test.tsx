import { describe, expect, it } from "vitest";
import { createLotSpatialReference } from "./territorySpatialContract";

describe("contrato espacial do Território", () => {
  it("mantém a identidade municipal separada da geometria versionada", () => {
    const reference = createLotSpatialReference({
      stableMunicipalLotId: "municipal-lot-stable-01",
      importId: "map-import-version-07",
      geometryId: "map-lot-geometry-183",
      sourceHandle: "A7F",
      layerName: "Lotes_Urbanos",
    });

    expect(reference.stable).toEqual({
      kind: "stable-municipal-lot",
      id: "municipal-lot-stable-01",
    });
    expect(reference.geometry).toEqual({
      kind: "versioned-lot-geometry",
      importId: "map-import-version-07",
      geometryId: "map-lot-geometry-183",
      sourceHandle: "A7F",
      layerName: "Lotes_Urbanos",
    });
    expect(reference.stable?.id).not.toBe(reference.geometry?.geometryId);
  });

  it("permite inspecionar uma geometria sem inventar uma identidade cadastral", () => {
    const reference = createLotSpatialReference({
      importId: "map-import-version-08",
      geometryId: "map-lot-geometry-184",
      sourceHandle: "B02",
      layerName: "Lotes_Urbanos",
    });

    expect(reference.stable).toBeNull();
    expect(reference.geometry?.importId).toBe("map-import-version-08");
  });

  it("preserva a identidade cadastral mesmo quando não há geometria na versão atual", () => {
    const reference = createLotSpatialReference({
      stableMunicipalLotId: "municipal-lot-stable-02",
    });

    expect(reference.stable?.id).toBe("municipal-lot-stable-02");
    expect(reference.geometry).toBeNull();
  });

  it("rejeita uma referência geométrica sem o par importação/geometria", () => {
    expect(() =>
      createLotSpatialReference({
        importId: "map-import-version-09",
      }),
    ).toThrow(/importação e o identificador da geometria/);

    expect(() =>
      createLotSpatialReference({
        geometryId: "map-lot-geometry-185",
      }),
    ).toThrow(/importação e o identificador da geometria/);
  });
});
