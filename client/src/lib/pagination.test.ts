import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  getPageMetadata,
  getPageRange,
  MAX_PAGE_SIZE,
  normalizePageRequest,
} from "./pagination";

describe("paginação server-side", () => {
  it("normaliza página e tamanho, com padrão 25 e máximo 100", () => {
    expect(normalizePageRequest({})).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
    expect(normalizePageRequest({ page: 0, pageSize: -5 })).toEqual({
      page: 1,
      pageSize: 1,
    });
    expect(normalizePageRequest({ page: 2.8, pageSize: 500 })).toEqual({
      page: 2,
      pageSize: MAX_PAGE_SIZE,
    });
    expect(
      normalizePageRequest({
        page: Number.NaN,
        pageSize: Number.POSITIVE_INFINITY,
      })
    ).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });

  it("calcula total, página final e intervalos sem afirmar página inexistente", () => {
    const metadata = getPageMetadata(99, 25, 61);
    expect(metadata).toEqual({
      page: 3,
      pageSize: 25,
      total: 61,
      pageCount: 3,
      hasPrevious: true,
      hasNext: false,
    });
    expect(getPageRange(metadata)).toEqual({ start: 51, end: 61 });
  });

  it("representa corretamente páginas vazias", () => {
    const metadata = getPageMetadata(1, 25, 0);
    expect(metadata).toEqual({
      page: 1,
      pageSize: 25,
      total: 0,
      pageCount: 1,
      hasPrevious: false,
      hasNext: false,
    });
    expect(getPageRange(metadata)).toEqual({ start: 0, end: 0 });
  });
});
