export type TerritoryTelemetryEvent =
  | "card_open"
  | "journey_start"
  | "journey_cancel"
  | "journey_complete"
  | "journey_blocked";

type StoredTerritoryEvent = {
  event: TerritoryTelemetryEvent;
  card: string;
  at: string;
};

const STORAGE_KEY = "matrixia:territorio:adoption-events";
const MAX_EVENTS = 200;

function readEvents(): StoredTerritoryEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item) => item && typeof item.card === "string") : [];
  } catch {
    return [];
  }
}

export function recordTerritoryEvent(event: TerritoryTelemetryEvent, card: string) {
  if (typeof window === "undefined") return;
  const next = [...readEvents(), { event, card, at: new Date().toISOString() }].slice(-MAX_EVENTS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A métrica é opcional: falha de armazenamento não pode interromper o trabalho.
  }
}

export function getTerritoryAdoptionSummary() {
  const events = readEvents();
  return {
    starts: events.filter((item) => item.event === "journey_start").length,
    completions: events.filter((item) => item.event === "journey_complete").length,
    cancellations: events.filter((item) => item.event === "journey_cancel").length,
    blocked: events.filter((item) => item.event === "journey_blocked").length,
  };
}

export function clearTerritoryTelemetry() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
