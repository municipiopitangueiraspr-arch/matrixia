import { supabase } from "@/lib/supabase";
import type {
  ProcurementJourneyContext,
  ProcurementJourneyData,
  ProcurementJourneyEvent,
  ProcurementJourneyIds,
  ProcurementJourneyStatus,
  ProcurementJourneyType,
} from "./procurementJourney";

const SERVER_META_KEY = "__matrixiaJourney";

type ServerJourneyRow = {
  journey_id: string;
  type: ProcurementJourneyType;
  origin: string;
  step: string;
  ids: ProcurementJourneyIds;
  data: Record<string, unknown>;
  status: ProcurementJourneyStatus;
  expires_at: string;
  events: ProcurementJourneyEvent[];
};

type PersistedJourneyData = ProcurementJourneyData & {
  [SERVER_META_KEY]: {
    operatorId: string | null;
    restrictions: string[];
    confirmations: string[];
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mapServerRow(row: unknown): ProcurementJourneyContext | null {
  if (!isRecord(row) || typeof row.journey_id !== "string" || typeof row.type !== "string") {
    return null;
  }
  const rawData = isRecord(row.data) ? row.data : {};
  const metadata = isRecord(rawData[SERVER_META_KEY]) ? rawData[SERVER_META_KEY] : {};
  const { [SERVER_META_KEY]: _ignored, ...data } = rawData;
  return {
    journeyId: row.journey_id,
    type: row.type as ProcurementJourneyType,
    origin: typeof row.origin === "string" ? row.origin : "mesa-de-trabalho",
    operatorId: typeof metadata.operatorId === "string" ? metadata.operatorId : null,
    step: typeof row.step === "string" ? row.step : "inicio",
    ids: isRecord(row.ids) ? row.ids as ProcurementJourneyIds : {},
    data: data as ProcurementJourneyData,
    restrictions: Array.isArray(metadata.restrictions) ? metadata.restrictions.filter((item): item is string => typeof item === "string") : [],
    confirmations: Array.isArray(metadata.confirmations) ? metadata.confirmations.filter((item): item is string => typeof item === "string") : [],
    status: row.status as ProcurementJourneyStatus,
    expiresAt: typeof row.expires_at === "string" ? row.expires_at : new Date(0).toISOString(),
    events: Array.isArray(row.events) ? row.events as ProcurementJourneyEvent[] : [],
  };
}

function toServerData(context: ProcurementJourneyContext): PersistedJourneyData {
  return {
    ...context.data,
    [SERVER_META_KEY]: {
      operatorId: context.operatorId,
      restrictions: context.restrictions,
      confirmations: context.confirmations,
    },
  };
}

export async function saveProcurementJourneyServer(
  context: ProcurementJourneyContext,
): Promise<ProcurementJourneyContext | null> {
  const { data, error } = await supabase.rpc("compras_salvar_jornada", {
    p_journey_id: context.journeyId,
    p_type: context.type,
    p_origin: context.origin,
    p_step: context.step,
    p_ids: context.ids,
    p_data: toServerData(context),
    p_status: context.status,
    p_expires_at: context.expiresAt,
    p_events: context.events,
    p_error: null,
  });
  if (error) throw error;
  return mapServerRow(data);
}

export async function loadProcurementJourneyServer(): Promise<ProcurementJourneyContext | null> {
  const { data, error } = await supabase.rpc("compras_obter_jornada_ativa");
  if (error) throw error;
  return mapServerRow(data);
}

export async function cancelProcurementJourneyServer(
  journeyId: string,
  status: "cancelled" | "completed" | "expired" = "cancelled",
): Promise<ProcurementJourneyContext | null> {
  const { data, error } = await supabase.rpc("compras_cancelar_jornada", {
    p_journey_id: journeyId,
    p_status: status,
  });
  if (error) throw error;
  return mapServerRow(data);
}

export function isJourneyServerRow(value: unknown): value is ServerJourneyRow {
  return Boolean(mapServerRow(value));
}
