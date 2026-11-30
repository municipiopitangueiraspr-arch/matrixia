export type LibraryGovernanceRow = Record<string, unknown>;
export type NotificationReadFilter = "TODAS" | "NAO_LIDAS" | "LIDAS";

function normalize(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function dateScore(row: LibraryGovernanceRow): number {
  const value = row.created_at;
  if (value === null || value === undefined || value === "") return 0;
  const timestamp = new Date(String(value)).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function searchableText(row: LibraryGovernanceRow, fields: string[]): string {
  return fields.map((field) => {
    const value = row[field];
    if (value === null || value === undefined) return "";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value) ?? "";
      } catch {
        return String(value);
      }
    }
    return String(value);
  }).join(" ");
}

export function getAuditDetailsText(row: LibraryGovernanceRow): string {
  const value = row.dados ?? row.detalhes;
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "object") {
    if (Array.isArray(value) ? value.length === 0 : Object.keys(value).length === 0) return "";
    try {
      return JSON.stringify(value, null, 2) ?? "";
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function isNotificationRead(row: LibraryGovernanceRow): boolean {
  return Boolean(row.lida_em) || row.lida === true;
}

export function filterAuditRows(
  rows: LibraryGovernanceRow[],
  query: string,
): LibraryGovernanceRow[] {
  const needle = normalize(query.trim());
  return rows
    .filter((row) => !needle || normalize(searchableText(row, [
      "created_at", "acao", "operacao", "entidade", "entidade_id", "usuario_id", "dados", "detalhes",
    ])).includes(needle))
    .map((row, index) => ({ row, index, time: dateScore(row) }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ row }) => row);
}

export function filterNotificationRows(
  rows: LibraryGovernanceRow[],
  query: string,
  readFilter: NotificationReadFilter = "TODAS",
): LibraryGovernanceRow[] {
  const needle = normalize(query.trim());
  return rows
    .filter((row) => {
      const isRead = isNotificationRead(row);
      const matchesReadFilter = readFilter === "TODAS"
        || (readFilter === "LIDAS" && isRead)
        || (readFilter === "NAO_LIDAS" && !isRead);
      const matchesQuery = !needle || normalize(searchableText(row, [
        "created_at", "titulo", "mensagem", "tipo", "prioridade", "entidade", "entidade_id", "usuario_id",
      ])).includes(needle);
      return matchesReadFilter && matchesQuery;
    })
    .map((row, index) => ({ row, index, time: dateScore(row) }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map(({ row }) => row);
}
