/** Contratos de paginação usados pelas consultas grandes da Biblioteca. */
export type LibraryPageRequest = {
  page: number;
  pageSize: number;
  search?: string | null;
  orderBy?: string;
  ascending?: boolean;
};

export type LibraryPage<T> = {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

export function normalizePageRequest(
  request: Partial<LibraryPageRequest> = {},
  defaults: Pick<LibraryPageRequest, "page" | "pageSize"> = {
    page: 1,
    pageSize: 25,
  }
): LibraryPageRequest {
  const page = Number(request.page ?? defaults.page);
  const pageSize = Number(request.pageSize ?? defaults.pageSize);
  return {
    page: Number.isFinite(page) ? Math.max(1, Math.floor(page)) : defaults.page,
    pageSize: Number.isFinite(pageSize)
      ? Math.min(100, Math.max(1, Math.floor(pageSize)))
      : defaults.pageSize,
    search: request.search?.trim() || null,
    orderBy: request.orderBy,
    ascending: request.ascending ?? false,
  };
}

export function pageRange(request: LibraryPageRequest): {
  from: number;
  to: number;
} {
  const normalized = normalizePageRequest(request);
  const from = (normalized.page - 1) * normalized.pageSize;
  return { from, to: from + normalized.pageSize - 1 };
}

export function createLibraryPage<T>(
  rows: T[],
  total: number,
  request: LibraryPageRequest
): LibraryPage<T> {
  const normalized = normalizePageRequest(request);
  const safeTotal = Math.max(0, Math.floor(Number(total) || 0));
  const pageCount = Math.max(1, Math.ceil(safeTotal / normalized.pageSize));
  const page = Math.min(normalized.page, pageCount);
  return {
    rows,
    page,
    pageSize: normalized.pageSize,
    total: safeTotal,
    pageCount,
    hasPrevious: page > 1,
    hasNext: page < pageCount,
  };
}

export function buildSearchPattern(search: string | null | undefined): string | null {
  const value = String(search ?? "").trim();
  return value ? `%${value.replaceAll("%", "\\%").replaceAll("_", "\\_")}%` : null;
}
