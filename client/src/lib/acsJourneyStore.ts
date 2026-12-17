import { deserializeJourney, serializeJourney, type AcsJourney } from "./acsJourney";
const KEY = "matrixia:acs:journeys";
export function listJourneys(): AcsJourney[] { try { const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]; return raw.map(deserializeJourney).filter((item): item is AcsJourney => Boolean(item)); } catch { return []; } }
export function saveJourney(journey: AcsJourney): void { const journeys = listJourneys().filter(item => item.id !== journey.id); localStorage.setItem(KEY, JSON.stringify([...journeys, { ...journey, updated_at: new Date().toISOString() }].map(serializeJourney))); }
export function removeJourney(id: string): void { localStorage.setItem(KEY, JSON.stringify(listJourneys().filter(item => item.id !== id).map(serializeJourney))); }
