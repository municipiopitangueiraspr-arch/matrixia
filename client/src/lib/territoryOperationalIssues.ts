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
  severity: "error" | "warning";
  title: string;
  detail: string;
  entityType: "unit" | "team" | "professional" | "microarea" | "assignment";
  entityId: string;
  destination: "units" | "teams" | "professionals" | "areas";
  rule: string;
};

export type TerritoryOperationalIssueFilter = "all" | TerritoryOperationalIssueType;

const knownTypes = new Set<TerritoryOperationalIssueType>([
  "UNIT_WITHOUT_TEAM", "TEAM_WITHOUT_PROFESSIONAL", "PROFESSIONAL_WITHOUT_TEAM", "MICROAREA_WITHOUT_TEAM", "MICROAREA_INACTIVE_TEAM", "EXPIRED_ASSIGNMENT", "ASSIGNMENT_WITHOUT_ROLE", "MISSING_CNES", "MISSING_INE", "MISSING_POPULATION_REFERENCE", "TEAM_WITHOUT_ESTABLISHMENT", "MUNICIPALITY_INCONSISTENCY",
]);

export function normalizeTerritoryIssues(value: unknown): TerritoryOperationalIssue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const type = String(raw.issue_type || "");
    if (!knownTypes.has(type as TerritoryOperationalIssueType)) return [];
    const entityType = String(raw.entity_type || "");
    if (!["unit", "team", "professional", "microarea", "assignment"].includes(entityType)) return [];
    const destination = String(raw.destination || "");
    if (!["units", "teams", "professionals", "areas"].includes(destination)) return [];
    return [{
      id: String(raw.id || ""), type: type as TerritoryOperationalIssueType,
      severity: raw.severity === "error" ? "error" : "warning",
      title: String(raw.title || "Pendência territorial"), detail: String(raw.detail || ""),
      entityType: entityType as TerritoryOperationalIssue["entityType"], entityId: String(raw.entity_id || ""),
      destination: destination as TerritoryOperationalIssue["destination"], rule: String(raw.rule || ""),
    }];
  });
}

export async function fetchTerritoryOperationalIssues(municipalityId: string, filter: TerritoryOperationalIssueFilter = "all") {
  if (!municipalityId) throw new Error("Município não identificado.");
  const result = await supabase.rpc("health_territory_operational_issues", { p_municipality_id: municipalityId, p_issue_type: filter === "all" ? null : filter });
  if (result.error) throw new Error(result.error.message);
  return normalizeTerritoryIssues(result.data);
}
