import { describe, expect, it } from "vitest";
import { buildExportModel, type RelatorioResultado } from "./relatorios";
import { buildRelatorioPdf, pdfSafe } from "./relatoriosPdf";

const resultado = (linhas: number, truncado = false): RelatorioResultado => ({
  relatorio: "SALDOS", titulo: "Saldos críticos", descricao: "d", grupo: "Execução e saldos",
  colunas: [{ chave: "ata", rotulo: "Ata", tipo: "texto" }, { chave: "descricao", rotulo: "Descrição", tipo: "texto" }, { chave: "valor", rotulo: "Saldo (R$)", tipo: "moeda" }, { chave: "pct", rotulo: "Saldo %", tipo: "percentual" }],
  linhas: Array.from({ length: linhas }, (_, i) => ({ ata: `${i + 1}/2026`, descricao: `Item número ${i + 1} · açúcar, café e leite (M²) `.repeat(3), valor: 1000 + i, pct: 10 }))
  , total_linhas: linhas,
  resumo: [{ chave: "n", rotulo: "Itens críticos", valor: linhas, tipo: "numero" }],
  observacao_calculo: "Crítico = saldo derivado menor ou igual a 20% do contratado.",
  filtros_suportados: ["ata", "orgao"], filtros: { periodo_inicio: null, periodo_fim: null, ata_id: null, orgao_id: null },
  limite_aplicado: 2000, truncado, gerado_em: "2026-11-29T14:22:53+00:00", gerado_por: { id: 1, nome: "Renan Ricardo" }, municipio: { id: "m", nome: "Município de Pitangueiras - PR" },
});

describe("pdfSafe", () => {
  it("preserva acentos Latin-1 e troca caracteres fora da fonte padrão", () => {
    expect(pdfSafe("Execução · M² ação")).toBe("Execução · M² ação");
    expect(pdfSafe("a → b")).toBe("a ? b");
    expect(pdfSafe("R$\u00a01.000,00")).toBe("R$ 1.000,00");
  });
});

describe("buildRelatorioPdf", () => {
  it("gera um PDF válido com paginação para relatório grande", async () => {
    const doc = await buildRelatorioPdf(buildExportModel(resultado(120)));
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    const bytes = new Uint8Array(doc.output("arraybuffer"));
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(5000);
  });
  it("gera um PDF para relatório vazio e truncado", async () => {
    const vazio = await buildRelatorioPdf(buildExportModel(resultado(0)));
    expect(vazio.getNumberOfPages()).toBe(1);
    const truncado = await buildRelatorioPdf(buildExportModel(resultado(5, true)));
    expect(truncado.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });
});
