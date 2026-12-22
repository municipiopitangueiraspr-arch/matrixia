import { supabase } from "@/lib/supabase";

export type TerritoryOperationalSummary = {
  activeUnits: number | null;
  unitsWithoutTeam: number | null;
  activeTeams: number | null;
  teamsWithoutProfessionals: number | null;
  activeProfessionals: number | null;
  professionalsWithoutTeam: number | null;
  activeMicroareas: number | null;
  microareasWithoutTeam: number | null;
  expiredAssignments: number | null;
  criticalPending: number | null;
  recentTransfers: number | null;
  recentTransferSamples: Array<{ id: string; entityId: string; createdAt: string }>;
};

export type TerritorySearchEntity = "unit" | "team" | "professional" | "microarea";
export type TerritorySearchResult = {
  id: string;
  entity: TerritorySearchEntity;
  title: string;
  detail: string;
  reference: string;
};

export type TerritorySearchPage = {
  rows: TerritorySearchResult[];
  total: number;
  page: number;
  pageSize: number;
};

type OperationalMetric = { available?: unknown; count?: unknown };

function metricCount(metrics: Record<string, unknown>, key: string): number | null {
  const metric = metrics[key] && typeof metrics[key] === "object"
    ? metrics[key] as OperationalMetric
    : null;
  if (!metric || metric.available !== true || metric.count == null) return null;
  const count = Number(metric.count);
  return Number.isFinite(count) ? count : null;
}

function normalizeSummary(value: unknown): TerritoryOperationalSummary {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const metrics = raw.metrics && typeof raw.metrics === "object"
    ? raw.metrics as Record<string, unknown>
    : {};
  return {
    activeUnits: metricCount(metrics, "activeUnits"),
    unitsWithoutTeam: metricCount(metrics, "unitsWithoutTeams"),
    activeTeams: metricCount(metrics, "activeTeams"),
    teamsWithoutProfessionals: metricCount(metrics, "teamsWithoutProfessionals"),
    activeProfessionals: metricCount(metrics, "activeProfessionals"),
    professionalsWithoutTeam: metricCount(metrics, "professionalsWithoutTeams"),
    activeMicroareas: metricCount(metrics, "activeMicroareas"),
    microareasWithoutTeam: metricCount(metrics, "microareasWithoutTeams"),
    expiredAssignments: metricCount(metrics, "expiredAssignments"),
    criticalPending: metricCount(metrics, "criticalIssues"),
    recentTransfers: metricCount(metrics, "recentTransfers"),
    recentTransferSamples: [],
  };
}

export async function fetchTerritoryOperationalSummary(municipalityId: string) {
  if (!municipalityId) throw new Error("Município não identificado.");
  const result = await supabase.rpc("health_territory_workdesk_summary", { p_municipality_id: municipalityId });
  if (result.error) throw new Error(result.error.message);
  return normalizeSummary(result.data);
}

function searchPattern(value: string) {
  return value.trim().replace(/[%,]/g, " ").replace(/\s+/g, " ");
}

export async function searchTerritoryOperational(municipalityId: string, term: string, page = 0, pageSize = 8): Promise<TerritorySearchPage> {
  if (!municipalityId) throw new Error("Município não identificado.");
  const pattern = searchPattern(term);
  if (!pattern) return { rows: [], total: 0, page, pageSize };
  const like = `%${pattern}%`;
  const from = page * pageSize;
  const to = from + pageSize - 1;
  const [units, teams, professionals, microareas] = await Promise.all([
    supabase.from("health_establishments").select("id,name,cnes,establishment_type", { count: "exact" }).eq("municipality_id", municipalityId).or(`name.ilike.${like},cnes.ilike.${like}`).order("name").range(from, to),
    supabase.from("health_teams").select("id,name,ine,team_type", { count: "exact" }).eq("municipality_id", municipalityId).or(`name.ilike.${like},ine.ilike.${like}`).order("name").range(from, to),
    supabase.from("health_professionals").select("id,full_name,cns,cpf,cbo,professional_category", { count: "exact" }).eq("municipality_id", municipalityId).or(`full_name.ilike.${like},cns.ilike.${like},cpf.ilike.${like},cbo.ilike.${like}`).order("full_name").range(from, to),
    supabase.from("health_microareas").select("id,code,name,team_id", { count: "exact" }).eq("municipality_id", municipalityId).or(`code.ilike.${like},name.ilike.${like}`).order("code").range(from, to),
  ]);
  const error = units.error || teams.error || professionals.error || microareas.error;
  if (error) throw new Error(error.message);
  const rows: TerritorySearchResult[] = [
    ...((units.data || []) as Array<Record<string, unknown>>).map((row) => ({ id: String(row.id), entity: "unit" as const, title: String(row.name || "Unidade"), detail: `${String(row.establishment_type || "Unidade")} · CNES ${String(row.cnes || "não informado")}`, reference: "Unidades" })),
    ...((teams.data || []) as Array<Record<string, unknown>>).map((row) => ({ id: String(row.id), entity: "team" as const, title: String(row.name || "Equipe"), detail: `${String(row.team_type || "Equipe")} · INE ${String(row.ine || "não informado")}`, reference: "Equipes" })),
    ...((professionals.data || []) as Array<Record<string, unknown>>).map((row) => ({ id: String(row.id), entity: "professional" as const, title: String(row.full_name || "Profissional"), detail: `${String(row.professional_category || "Categoria não informada")} · CBO ${String(row.cbo || "não informado")}`, reference: "Profissionais" })),
    ...((microareas.data || []) as Array<Record<string, unknown>>).map((row) => ({ id: String(row.id), entity: "microarea" as const, title: `${String(row.code || "Microárea")} · ${String(row.name || "Sem nome")}`, detail: row.team_id ? "Equipe responsável vinculada" : "Sem equipe responsável", reference: "Áreas de atuação" })),
  ];
  const total = (units.count || 0) + (teams.count || 0) + (professionals.count || 0) + (microareas.count || 0);
  return { rows: rows.slice(0, pageSize), total, page, pageSize };
}
