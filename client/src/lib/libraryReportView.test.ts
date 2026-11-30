import { describe, expect, it } from "vitest";
import { buildLibraryCirculationCsv, getLibraryReportData } from "./libraryReportView";

const now = new Date(2026, 10, 30, 12, 0, 0);

function report(overrides: Partial<Parameters<typeof getLibraryReportData>[0]> = {}) {
  return getLibraryReportData({
    loans: [],
    loanItems: [],
    copies: [],
    overdue: [],
    periodDays: 30,
    status: "TODOS",
    now,
    ...overrides,
  });
}

describe("visualização dos relatórios da Biblioteca", () => {
  it("aplica período e status aos empréstimos e indicadores relacionados", () => {
    const result = report({
      loans: [
        { id: 1, status: "ATRASADO", data_retirada: "2026-11-20" },
        { id: 2, status: "DEVOLVIDO", data_retirada: "2026-10-01" },
        { id: 3, status: "ABERTO", data_retirada: "2026-11-25" },
      ],
      overdue: [{ id: 1 }],
      loanItems: [
        { id: 10, emprestimo_id: 1, exemplar_id: 100, data_devolucao: "2026-11-29" },
        { id: 11, emprestimo_id: 2, exemplar_id: 200, data_devolucao: "2026-11-29" },
      ],
      copies: [
        { id: 100, livro_id: 1000 },
        { id: 200, livro_id: 2000 },
      ],
      status: "ATRASADO",
    });

    expect(result.filteredLoans.map((loan) => loan.id)).toEqual([1]);
    expect(result.returnedItems.map((item) => item.id)).toEqual([10]);
    expect(result.delayedLoans.map((loan) => loan.id)).toEqual([1]);
    expect(result.activeLoans.map((loan) => loan.id)).toEqual([1]);
    expect(result.topBooks).toEqual([{ bookId: "1000", count: 2 }]);
  });

  it("inclui devoluções do período mesmo quando a retirada ocorreu antes dele", () => {
    const result = report({
      loans: [{ id: 1, status: "DEVOLVIDO", data_retirada: "2026-09-01" }],
      loanItems: [{ id: 10, emprestimo_id: 1, exemplar_id: 100, data_devolucao: "2026-11-28" }],
      copies: [{ id: 100, livro_id: 1000 }],
      status: "DEVOLVIDO",
    });

    expect(result.filteredLoans).toEqual([]);
    expect(result.returnedItems).toHaveLength(1);
    expect(result.topBooks).toEqual([{ bookId: "1000", count: 1 }]);
  });

  it("conta retirada e devolução como eventos distintos, sem duplicar itens por associação", () => {
    const result = report({
      loans: [{ id: 1, status: "DEVOLVIDO", data_retirada: "2026-11-20" }],
      loanItems: [{ id: 10, emprestimo_id: 1, exemplar_id: 100, data_devolucao: "2026-11-25" }],
      copies: [{ id: 100, livro_id: 1000 }],
    });

    expect(result.topBooks).toEqual([{ bookId: "1000", count: 2 }]);
  });

  it("usa o intervalo de datas local e mantém empréstimos sem data de retirada visíveis", () => {
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - 30);
    const result = report({
      loans: [
        { id: 1, status: "ABERTO", data_retirada: cutoff.toISOString() },
        { id: 2, status: "ABERTO", data_retirada: new Date(cutoff.getTime() - 1).toISOString() },
        { id: 3, status: "ABERTO" },
      ],
    });

    expect(result.filteredLoans.map((loan) => loan.id)).toEqual([1, 3]);
  });

  it("gera CSV UTF-8 compatível com acentos e escapa aspas e vírgulas", () => {
    const csv = buildLibraryCirculationCsv([
      { id: 1, codigo: 'EMP,"1"', leitor_id: 7, data_retirada: "2026-11-30", status: "ABERTO" },
    ], () => "José, \"Júnior\"");

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"EMP,""1""","José, ""Júnior"""');
    expect(csv).toContain("\r\n");
  });
});
