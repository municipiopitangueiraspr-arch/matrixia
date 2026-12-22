import { supabase } from "@/lib/supabase";

export type TerritoryOperationalIssueType =
  | "UNIT_WITHOUT_TEAM"
  | "TEAM_WITHOUT_PROFESSIONAL"
  | "PROFESSIONAL_WITHOUT_TEAM"
  | "MICROAREA_WITHOUT_TEAM"
  | "MICROAREA_INACTIVE_TEAM"
  | "EXPIRED_ASSIGNMENT"
  | "ASSIGNMENT_WITHOUT_ROLE"
  | "MISSING_CNES"
  | "MISSING_INE"
  | "MISSING_POPULATION_REFERENCE"
  | "TEAM_WITHOUT_ESTABLISHMENT"
  | "MUNICIPALITY_INCONSISTENCY";

export type TerritoryOperationalIssue = {
  id: string;
  type: TerritoryOperationalIssueType;
  severity: "info" | "warning" | "error";
  title: string;
  detail: string;
  entityType: "unit" | "team" | "professional" | "microarea" | "assignment";
  entityId: string;
  destination: "units" | "teams" | "professionals" | "areas";
};

export type TerritoryOperationalIssueFilter = "all" | TerritoryOperationalIssueType;
export type TerritoryOperationalIssueAvailability = {
  type: TerritoryOperationalIssueType;
  available: boolean;
  count: number | null;
  reason: string | null;
};
export type TerritoryOperationalIssuesPage = {
  issues: TerritoryOperationalIssue[];
  total: number;
  page: number;
  pageSize: number;
  hasNext: boolean;
  unavailableTypes: TerritoryOperationalIssueAvailability[];
  truncated: boolean;
};

const typeToRemote: Record<TerritoryOperationalIssueType, string> = {
  UNIT_WITHOUT_TEAM: "unit_without_team",
  TEAM_WITHOUT_PROFESSIONAL: "team_without_professional",
  PROFESSIONAL_WITHOUT_TEAM: "professional_without_team",
  MICROAREA_WITHOUT_TEAM: "microarea_without_team",
  MICROAREA_INACTIVE_TEAM: "microarea_inactive_team",
  EXPIRED_ASSIGNMENT: "expired_assignment",
  ASSIGNMENT_WITHOUT_ROLE: "assignment_without_role",
  MISSING_CNES: "cnes_missing",
  MISSING_INE: "ine_missing",
  MISSING_POPULATION_REFERENCE: "population_missing",
  TEAM_WITHOUT_ESTABLISHMENT: "team_without_establishment",
  MUNICIPALITY_INCONSISTENCY: "municipality_inconsistency",
};
const remoteToType = Object.fromEntries(Object.entries(typeToRemote).map(([type, remote]) => [remote, type])) as Record<string, TerritoryOperationalIssueType>;
const entityMap: Record<string, TerritoryOperationalIssue["entityType"]> = {
  health_establishments: "unit",
  health_teams: "team",
  health_professionals: "professional",
  health_microareas: "microarea",
  health_professional_assignments: "assignment",
};
const destinationMap: Record<string, TerritoryOperationalIssue["destination"]> = {
  units: "units",
  teams: "teams",
  professionals: "professionals",
  areas: "areas",
  retaguarda: "areas",
};

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function numericValue(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function normalizeTerritoryIssues(value: unknown): TerritoryOperationalIssue[] {
  const rawPage = objectValue(value);
  const rawItems = Array.isArray(rawPage?.items) ? rawPage.items : [];
  return rawItems.flatMap((entry) => {
    const raw = objectValue(entry);
    if (!raw) return [];
    const type = remoteToType[String(raw.type || "")];
    const entityType = entityMap[String(raw.entity_type || "")];
    const destination = destinationMap[String(raw.destination || "")];
    const entityId = String(raw.entity_id || "");
    if (!type || !entityType || !destination || !entityId) return [];
    const subtitle = String(raw.subtitle || "").trim();
    const problem = String(raw.problem || "").trim();
    const solution = String(raw.solution || "").trim();
    return [{
      id: `${String(raw.type)}:${entityId}`,
      type,
      severity: raw.severity === "error" || raw.severity === "warning" ? raw.severity : "info",
      title: String(raw.title || "Pendência territorial"),
      detail: [subtitle, problem, solution].filter(Boolean).join(" · "),
      entityType,
      entityId,
      destination,
    }];
  });
}

function normalizeAvailability(value: unknown): TerritoryOperationalIssueAvailability[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const raw = objectValue(entry);
    if (!raw) return [];
    const type = remoteToType[String(raw.type || "")];
    if (!type) return [];
    const count = raw.count == null ? null : numericValue(raw.count, 0);
    return [{
      type,
      available: raw.available === true,
      count,
      reason: raw.reason == null ? null : String(raw.reason),
    }];
  });
}

async function requestIssuePage(municipalityId: string, type: string | null, page: number, pageSize: number) {
  const result = await supabase.rpc("health_territory_list_issues", {
    p_municipality_id: municipalityId,
    p_type: type,
    p_page: page,
    p_page_size: pageSize,
  });
  if (result.error) throw new Error(result.error.message);
  return objectValue(result.data) || {};
}

export async function fetchTerritoryOperationalIssues(
  municipalityId: string,
  filter: TerritoryOperationalIssueFilter = "all",
  page = 0,
  pageSize = 50,
): Promise<TerritoryOperationalIssuesPage> {
  if (!municipalityId) throw new Error("Município não identificado.");
  if (filter !== "all") {
    const raw = await requestIssuePage(municipalityId, typeToRemote[filter], page, pageSize);
    return {
      issues: normalizeTerritoryIssues(raw),
      total: numericValue(raw.total),
      page: numericValue(raw.page, page),
      pageSize: numericValue(raw.pageSize, pageSize),
      hasNext: raw.hasNext === true,
      unavailableTypes: normalizeAvailability(raw.types).filter((item) => !item.available),
      truncated: false,
    };
  }

  // A implementação remota usa `type = p_type`; portanto NULL não significa
  // “todos”. Consulte primeiro o catálogo e agregue apenas os tipos aprovados.
  const catalog = await requestIssuePage(municipalityId, null, 0, 100);
  const availability = normalizeAvailability(catalog.types);
  const availableTypes = availability.filter((item) => item.available && item.count !== null && item.count > 0);
  const totalAvailable = availableTypes.reduce((sum, item) => sum + (item.count || 0), 0);
  const maxPagesPerType = 10;
  const pageTasks = availableTypes.flatMap((item) => {
    const pageCount = Math.min(Math.ceil((item.count || 0) / 100), maxPagesPerType);
    return Array.from({ length: pageCount }, (_, pageIndex) => ({ type: typeToRemote[item.type], pageIndex }));
  });
  const truncated = availableTypes.some((item) => (item.count || 0) > maxPagesPerType * 100);
  const mergedItems: TerritoryOperationalIssue[] = [];
  let taskIndex = 0;
  const worker = async () => {
    while (taskIndex < pageTasks.length) {
      const task = pageTasks[taskIndex++];
      const rawPage = await requestIssuePage(municipalityId, task.type, task.pageIndex, 100);
      mergedItems.push(...normalizeTerritoryIssues(rawPage));
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, pageTasks.length) }, () => worker()));
  mergedItems.sort((left, right) => left.type.localeCompare(right.type) || left.title.localeCompare(right.title) || left.entityId.localeCompare(right.entityId));
  const effectiveTotal = truncated ? mergedItems.length : Math.min(totalAvailable, mergedItems.length);
  const start = Math.max(0, page) * pageSize;
  const issues = mergedItems.slice(start, start + pageSize);
  return {
    issues,
    total: effectiveTotal,
    page: Math.max(0, page),
    pageSize,
    hasNext: start + pageSize < effectiveTotal,
    unavailableTypes: availability.filter((item) => !item.available),
    truncated,
  };
}
