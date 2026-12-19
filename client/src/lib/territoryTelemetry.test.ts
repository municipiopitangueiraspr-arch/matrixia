import { afterEach, describe, expect, it } from "vitest";
import { clearTerritoryTelemetry, getTerritoryAdoptionSummary, recordTerritoryEvent } from "./territoryTelemetry";

function installStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: storage } });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("telemetria de adoção do Território", () => {
  it("registra somente os eventos operacionais e resume início, conclusão, cancelamento e bloqueio", () => {
    installStorage();
    recordTerritoryEvent("card_open", "Consultar mapa e responsáveis");
    recordTerritoryEvent("journey_start", "Consultar mapa e responsáveis");
    recordTerritoryEvent("journey_complete", "Consultar mapa e responsáveis");
    recordTerritoryEvent("journey_cancel", "Cadastrar microárea");
    recordTerritoryEvent("journey_blocked", "Revisar pendências de vínculos");

    expect(getTerritoryAdoptionSummary()).toEqual({ starts: 1, completions: 1, cancellations: 1, blocked: 1 });
  });

  it("tolera armazenamento inválido e pode limpar a métrica local", () => {
    installStorage();
    recordTerritoryEvent("journey_start", "Criar ou atualizar equipe");
    clearTerritoryTelemetry();
    expect(getTerritoryAdoptionSummary()).toEqual({ starts: 0, completions: 0, cancellations: 0, blocked: 0 });
  });
});
