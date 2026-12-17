import { describe, expect, it } from "vitest";
import { createJourney, deserializeJourney, serializeJourney } from "./acsJourney";

describe("contrato de jornada ACS", () => {
  it("cria uma jornada serializável e retomável", () => {
    const journey = createJourney("ACS-05A", { household_id: "h-1" });
    const restored = deserializeJourney(serializeJourney(journey));
    expect(restored).toMatchObject({ journey_code: "ACS-05A", status: "active", context: { household_id: "h-1" } });
  });
  it("rejeita JSON inválido ou sem campos essenciais", () => {
    expect(deserializeJourney("não é json")).toBeNull();
    expect(deserializeJourney(JSON.stringify({ status: "active" }))).toBeNull();
  });
});
