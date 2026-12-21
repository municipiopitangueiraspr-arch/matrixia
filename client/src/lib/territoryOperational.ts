import { supabase } from "@/lib/supabase";

export type TerritoryOperationalSummary = {
  activeUnits: number;
  unitsWithoutTeam: number;
  activeTeams: number;
  teamsWithoutProfessionals: number;
  activeProfessionals: number;
  professionalsWithoutTeam: number;
  activeMicroareas: number;
  microareasWithoutTeam: number;
  expiredAssignments: number;
  criticalPending: number;
  recentTransfers: number;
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

function numberValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function normalizeSummary(value: unknown): TerritoryOperationalSummary {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const samples = Array.isArray(raw.recent_transfer_samples) ? raw.recent_transfer_samples : [];
  return {
    activeUnits: numberValue(raw.active_units),
    unitsWithoutTeam: numberValue(raw.units_without_team),
    activeTeams: numberValue(raw.active_teams),
    teamsWithoutProfessionals: numberValue(raw.teams_without_professionals),
    activeProfessionals: numberValue(raw.active_professionals),
    professionalsWithoutTeam: numberValue(raw.professionals_without_team),
    activeMicroareas: numberValue(raw.active_microareas),
    microareasWithoutTeam: numberValue(raw.microareas_without_team),
    expiredAssignments: numberValue(raw.expired_assignments),
    criticalPending: numberValue(raw.critical_pending),
    recentTransfers: numberValue(raw.recent_transfers),
    recentTransferSamples: samples.slice(0, 5).flatMap((sample) => {
      if (!sample || typeof sample !== "object") return [];
      const item = sample as Record<string, unknown>;
      return [{ id: String(item.id || ""), entityId: String(item.entity_id || ""), createdAt: String(item.created_at || "") }];
    }),
  };
}

export async function fetchTerritoryOperationalSummary(municipalityId: string) {
  if (!municipalityId) throw new Error("Município não identificado.");
  const result = await supabase.rpc("health_territory_operational_summary", { p_municipality_id: municipalityId });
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
