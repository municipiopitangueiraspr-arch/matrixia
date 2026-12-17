export type JourneyStatus =
  | "active" | "awaiting_confirmation" | "completed" | "cancelled"
  | "blocked" | "awaiting_sync" | "awaiting_return" | "expired";

export type AcsJourneyCode =
  | "ACS-01" | "ACS-02" | "ACS-03" | "ACS-04" | "ACS-05" | "ACS-05A"
  | "ACS-06" | "ACS-07" | "ACS-08" | "ACS-09" | "ACS-10" | "ACS-11"
  | "ACS-12" | "ACS-13" | "ACS-14" | "ACS-15" | "ACS-16" | "ACS-17"
  | "ACS-18" | "ACS-19" | "ACS-20" | "ACS-21" | "ACS-22";

export type AcsJourney = {
  id: string; journey_id: string; journey_code: AcsJourneyCode; status: JourneyStatus;
  current_step: string; context: Record<string, unknown>; collected_data: Record<string, unknown>;
  pending_items: unknown[]; conflict_data: Record<string, unknown>; source: "web" | "mobile" | "offline" | "import";
  lot_id?: string; household_id?: string; family_id?: string; citizen_id?: string; mission_id?: string; client_uuid?: string;
  updated_at?: string;
};

export type AcsJourneyEvent = { event_type: "start" | "step_saved" | "confirmation_requested" | "confirmed" | "cancelled" | "conflict"; step: string; payload: Record<string, unknown>; client_uuid?: string };
export type AcsConflict = { code: string; message: string; entity?: string; expected_version?: number; actual_version?: number; server_data?: Record<string, unknown> };

export function createJourney(code: AcsJourneyCode, context: Record<string, unknown> = {}): AcsJourney {
  const id = crypto.randomUUID();
  return { id, journey_id: id, journey_code: code, status: "active", current_step: "context", context, collected_data: {}, pending_items: [], conflict_data: {}, source: "web", client_uuid: crypto.randomUUID(), updated_at: new Date().toISOString() };
}

export function serializeJourney(journey: AcsJourney): string { return JSON.stringify(journey); }
export function deserializeJourney(value: string): AcsJourney | null { try { const parsed = JSON.parse(value) as AcsJourney; return parsed?.id && parsed?.journey_code && parsed?.status ? parsed : null; } catch { return null; } }
