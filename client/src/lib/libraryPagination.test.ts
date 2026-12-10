import { describe, expect, it } from "vitest";
import {
  buildSearchPattern,
  createLibraryPage,
  normalizePageRequest,
  pageRange,
} from "./libraryPagination";

describe("contrato de paginação da Biblioteca", () => {
  it("normaliza página, tamanho e busca sem aceitar valores inválidos", () => {
    expect(
      normalizePageRequest({ page: -2, pageSize: 500, search: "  atraso  " })
    ).toMatchObject({ page: 1, pageSize: 100, search: "atraso" });
  });

  it("calcula o range inclusivo usado por consultas server-side", () => {
    expect(pageRange({ page: 3, pageSize: 25 })).toEqual({ from: 50, to: 74 });
  });

  it("monta metadados de página sem perder a página válida", () => {
    expect(createLibraryPage(["a"], 51, { page: 3, pageSize: 25 })).toEqual({
      rows: ["a"],
      page: 3,
      pageSize: 25,
      total: 51,
      pageCount: 3,
      hasPrevious: true,
      hasNext: false,
    });
    expect(createLibraryPage([], 0, { page: 8, pageSize: 25 }).page).toBe(1);
  });

  it("escapa curingas antes de montar busca com ilike", () => {
    expect(buildSearchPattern("  50%_off  ")).toBe("%50\\%\\_off%");
    expect(buildSearchPattern(" ")).toBeNull();
  });
});
