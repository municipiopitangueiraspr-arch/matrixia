export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type PageRequest = {
  page: number;
  pageSize: number;
  search?: string;
  orderBy?: string;
  ascending?: boolean;
};

export type PageMetadata = {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

export type PageResult<T> = PageMetadata & { rows: T[] };

export function normalizePageRequest(
  request: Partial<PageRequest> = {}
): PageRequest {
  const rawPage = Number(request.page ?? 1);
  const rawPageSize = Number(request.pageSize ?? DEFAULT_PAGE_SIZE);
  return {
    page: Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1,
    pageSize: Number.isFinite(rawPageSize)
      ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(rawPageSize)))
      : DEFAULT_PAGE_SIZE,
    ...(request.search !== undefined ? { search: request.search.trim() } : {}),
    ...(request.orderBy !== undefined ? { orderBy: request.orderBy } : {}),
    ...(request.ascending !== undefined
      ? { ascending: request.ascending }
      : {}),
  };
}

export function getPageMetadata(
  page: number,
  pageSize: number,
  total: number
): PageMetadata {
  const request = normalizePageRequest({ page, pageSize });
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const pageCount = Math.max(1, Math.ceil(safeTotal / request.pageSize));
  const safePage = Math.min(request.page, pageCount);
  return {
    page: safePage,
    pageSize: request.pageSize,
    total: safeTotal,
    pageCount,
    hasPrevious: safePage > 1,
    hasNext: safePage < pageCount,
  };
}

export function getPageRange(metadata: PageMetadata) {
  if (metadata.total === 0) return { start: 0, end: 0 };
  return {
    start: (metadata.page - 1) * metadata.pageSize + 1,
    end: Math.min(metadata.page * metadata.pageSize, metadata.total),
  };
}
