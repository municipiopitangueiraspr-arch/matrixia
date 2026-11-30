import { describe, expect, it } from "vitest";
import { getInventoryPage, getInventoryProgress } from "./libraryInventoryView";

const rows = Array.from({ length: 61 }, (_, i) => ({ id: i + 1, title: `Inventário ${i + 1}` }));
const title = (row: { title: string }) => row.title;

describe("visualização de inventários", () => {
  it("pagina a lista em grupos de 25 sem perder o último item", () => {
    expect(getInventoryPage(rows, "", 1, title).rows).toHaveLength(25);
    expect(getInventoryPage(rows, "", 2, title).rows[0].id).toBe(26);
    expect(getInventoryPage(rows, "", 3, title).rows.map((row) => row.id)).toEqual(rows.slice(50).map((row) => row.id));
  });

  it("limita a página após a busca reduzir os resultados", () => {
    const result = getInventoryPage(rows, "Inventário 61", 3, title);
    expect(result.currentPage).toBe(1);
    expect(result.total).toBe(1);
    expect(result.rows[0].id).toBe(61);
  });

  it("aceita acentos, diferenças de caixa e espaços nas pontas da busca", () => {
    const result = getInventoryPage([{ title: "Conferência São João" }], "  conferencia SAO JOAO ", 1, title);
    expect(result.total).toBe(1);
  });

  it("considera apenas os campos apresentados pelo painel", () => {
    const data = [{ title: "I-2026 Ana", hidden: "segredo" }];
    expect(getInventoryPage(data, "Ana", 1, title).total).toBe(1);
    expect(getInventoryPage(data, "segredo", 1, title).total).toBe(0);
  });

  it("trata a busca em branco como ausência de filtro", () => {
    expect(getInventoryPage(rows, "   ", 1, title).total).toBe(61);
  });

  it("retorna estado vazio e página válida sem resultados", () => {
    expect(getInventoryPage(rows, "inexistente", 9, title)).toMatchObject({ rows: [], currentPage: 1, total: 0 });
  });

  it("mantém a primeira página para uma lista sem inventários", () => {
    expect(getInventoryPage([], "", 4, title)).toMatchObject({ rows: [], currentPage: 1, total: 0 });
  });

  it("permite pesquisar código, livro e situação no texto dos exemplares", () => {
    const items = [{ title: "EX-042 Dom Casmurro Pendente" }, { title: "EX-099 O Cortiço Conferido" }];
    expect(getInventoryPage(items, "ex-042", 1, title).rows).toEqual([items[0]]);
    expect(getInventoryPage(items, "cortico", 1, title).rows).toEqual([items[1]]);
    expect(getInventoryPage(items, "pendente", 1, title).total).toBe(1);
  });
});

describe("progresso do inventário", () => {
  it("trata inventário sem itens sem divisão por zero", () => {
    expect(getInventoryProgress([])).toEqual({ total: 0, reviewed: 0, pending: 0, percent: 0 });
  });

  it("conta conferidos e pendentes usando lido_em como no fluxo existente", () => {
    const items = [{ lido_em: "2026-11-30T12:00:00Z" }, { lido_em: null }, {}];
    expect(getInventoryProgress(items)).toEqual({ total: 3, reviewed: 1, pending: 2, percent: 33 });
  });

  it("mantém o progresso global separado do filtro da tabela", () => {
    const items = [{ title: "conferido", lido_em: "2026-11-30T12:00:00Z" }, { title: "pendente", lido_em: null }];
    expect(getInventoryPage(items, "pendente", 1, title).total).toBe(1);
    expect(getInventoryProgress(items)).toEqual({ total: 2, reviewed: 1, pending: 1, percent: 50 });
  });

  it("representa conclusão integral como 100% sem modificar os itens", () => {
    const items = [{ lido_em: "2026-11-30" }, { lido_em: "2026-11-30" }];
    const before = JSON.stringify(items);
    expect(getInventoryProgress(items).percent).toBe(100);
    expect(JSON.stringify(items)).toBe(before);
  });
});
