import { describe, expect, it } from "vitest";
import {
  buildCsv, buildExportAuditStartArgs, buildExportModel, buildRelatorioArgs, codeLabel, codeTone, csvCell, describeFilters, exportFileName, filterAditivoReports, formatCell, formatCellForCsv, formatDateOnly, formatDateTime,
  groupRelatorios, neutralizeFormula, plainSpaces, validateFiltros, FILTROS_VAZIOS, type RelatorioResultado,
} from "./relatorios";

const base: RelatorioResultado = {
  relatorio: "EXECUCAO", titulo: "Execução por ata", descricao: "d", grupo: "Execução e saldos",
  colunas: [
    { chave: "ata", rotulo: "Ata", tipo: "texto" }, { chave: "valor", rotulo: "Contratado", tipo: "moeda" }, { chave: "pct", rotulo: "Execução", tipo: "percentual" },
    { chave: "qtd", rotulo: "Quantidade", tipo: "numero" }, { chave: "fim", rotulo: "Fim", tipo: "data" }, { chave: "quando", rotulo: "Quando", tipo: "datahora" },
    { chave: "estado", rotulo: "Estado", tipo: "estado" }, { chave: "bloq", rotulo: "Bloqueante", tipo: "booleano" },
  ],
  linhas: [
    { ata: "10/2025", valor: 26000, pct: 12.345, qtd: 1234.5, fim: "2026-02-14", quando: "2026-11-29T14:22:53.712748+00:00", estado: "APROVADO", bloq: true },
    { ata: "=HYPERLINK(\"http://x\")", valor: -1500.5, pct: 0, qtd: null, fim: null, quando: null, estado: "EM_ANALISE", bloq: false },
  ],
  total_linhas: 2,
  resumo: [{ chave: "atas", rotulo: "Atas", valor: 2, tipo: "numero" }, { chave: "total", rotulo: "Contratado", valor: 24499.5, tipo: "moeda" }],
  observacao_calculo: "Disponível = contratado - reservado - consumido; texto; com \"aspas\".",
  filtros_suportados: ["ata", "orgao"],
  filtros: { periodo_inicio: "2026-01-01", periodo_fim: "2026-11-29", ata_id: 7, orgao_id: 3 },
  limite_aplicado: 2000, truncado: false, gerado_em: "2026-11-29T14:22:53.712748+00:00",
  gerado_por: { id: 21, nome: "Renan Ricardo" }, municipio: { id: "x", nome: "Município de Pitangueiras - PR" },
};

describe("formatação por tipo de coluna", () => {
  it("formata moeda, número e percentual no padrão pt-BR", () => {
    expect(plainSpaces(formatCell(26000, "moeda"))).toBe("R$ 26.000,00");
    expect(plainSpaces(formatCell(-1500.5, "moeda"))).toBe("-R$ 1.500,50");
    expect(formatCell(1234.5, "numero")).toBe("1.234,5");
    expect(formatCell(12.345, "percentual")).toBe("12,35%");
    expect(formatCell("26000.5", "moeda")).toContain("26.000,50");
  });
  it("formata datas sem deslocar fuso e data/hora em Brasília", () => {
    expect(formatDateOnly("2026-02-14")).toBe("14/02/2026");
    expect(formatCell("2026-02-14T00:00:00", "data")).toBe("14/02/2026");
    expect(formatDateTime("2026-11-29T14:22:53.712748+00:00")).toBe("29/11/2026 11:22");
    expect(formatDateTime("2026-01-01T02:30:00+00:00")).toBe("31/12/2025 23:30");
  });
  it("formata booleano, estado e códigos", () => {
    expect(formatCell(true, "booleano")).toBe("Sim");
    expect(formatCell(false, "booleano")).toBe("Não");
    expect(formatCell("EM_ANALISE", "estado")).toBe("Em análise");
    expect(formatCell("ATE_30_DIAS", "texto")).toBe("Até 30 dias");
    expect(formatCell("PENDENTE_VALIDACAO", "texto")).toBe("Pendente de validação");
    expect(formatCell("PEDIDO_ENVIADO_APROVACAO", "texto")).toBe("Pedido enviado para aprovação");
  });
  it("mantém siglas e unidades de uma palavra e humaniza códigos desconhecidos", () => {
    expect(codeLabel("KG")).toBe("KG");
    expect(codeLabel("SADMF")).toBe("SADMF");
    expect(codeLabel("ALGUM_CODIGO_NOVO")).toBe("Algum codigo novo");
    expect(codeLabel("Texto livre")).toBe("Texto livre");
  });
  it("destaca apenas códigos conhecidos", () => {
    expect(codeTone("CRITICO")).toBe("danger");
    expect(codeTone("NA_FILA")).toBe("warning");
    expect(codeTone("APROVADO")).toBe("ok");
    expect(codeTone("KG")).toBeNull();
    expect(codeTone(12)).toBeNull();
  });
  it("devolve vazio para nulos", () => {
    expect(formatCell(null, "moeda")).toBe("");
    expect(formatCell(undefined, "texto")).toBe("");
    expect(formatCell("", "data")).toBe("");
  });
  it("gera números de planilha com vírgula decimal e sem milhar", () => {
    expect(formatCellForCsv(26000, "moeda")).toBe("26000,00");
    expect(formatCellForCsv(-1500.5, "moeda")).toBe("-1500,50");
    expect(formatCellForCsv(12.345, "percentual")).toBe("12,35");
    expect(formatCellForCsv(1234.5, "numero")).toBe("1234,5");
    expect(formatCellForCsv(3, "numero")).toBe("3");
    expect(formatCellForCsv("2026-02-14", "data")).toBe("14/02/2026");
  });
});

describe("filtros e argumentos da RPC", () => {
  it("valida o período", () => {
    expect(validateFiltros({ ...FILTROS_VAZIOS, periodoInicio: "2026-12-01", periodoFim: "2026-01-01" })).toMatch(/anterior/);
    expect(validateFiltros({ ...FILTROS_VAZIOS, periodoInicio: "2026-01-01", periodoFim: "2026-01-01" })).toBeNull();
    expect(validateFiltros(FILTROS_VAZIOS)).toBeNull();
  });
  it("envia somente os filtros suportados pelo relatório", () => {
    const filtros = { periodoInicio: "2026-01-01", periodoFim: "2026-02-01", ataId: "7", orgaoId: "3" };
    expect(buildRelatorioArgs("CONSUMO", filtros, ["periodo", "ata", "orgao"])).toEqual({ p_relatorio: "CONSUMO", p_periodo_inicio: "2026-01-01", p_periodo_fim: "2026-02-01", p_ata_id: 7, p_orgao_id: 3, p_limite: 2000 });
    expect(buildRelatorioArgs("EXECUCAO", filtros, ["ata", "orgao"])).toMatchObject({ p_periodo_inicio: null, p_periodo_fim: null });
    expect(buildRelatorioArgs("EXECUCAO", { ...FILTROS_VAZIOS, ataId: "abc" }, ["ata"])).toMatchObject({ p_ata_id: null });
  });
  it("descreve apenas filtros suportados", () => {
    expect(describeFilters(base, { ata: "78/2025", orgao: "SADMF" })).toEqual(["Ata: 78/2025", "Órgão: SADMF"]);
    expect(describeFilters({ ...base, filtros_suportados: ["periodo", "ata"] }, {})).toEqual(["Período: 01/01/2026 a 29/11/2026", "Ata: #7"]);
    expect(describeFilters({ ...base, filtros: { ...base.filtros, periodo_fim: null }, filtros_suportados: ["periodo"] })).toEqual(["Período: a partir de 01/01/2026"]);
  });
});

describe("auditoria de exportação", () => {
  it("envia somente metadados permitidos, sem linhas, resumo ou valores do relatório", () => {
    const args = buildExportAuditStartArgs(base, "CSV", "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8");
    expect(args).toEqual({
      p_tipo_relatorio: "EXECUCAO",
      p_formato: "CSV",
      p_periodo_inicio: "2026-01-01",
      p_periodo_fim: "2026-11-29",
      p_filtros: { ata_id: 7, orgao_id: 3, limite_aplicado: 2000, truncado: false },
      p_quantidade_registros: 2,
      p_correlacao_id: "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8",
      p_request_id: "7edfe316-6d6e-4af8-9fd4-f89c3ce63ac8",
    });
    const payload = JSON.stringify(args);
    expect(payload).not.toContain("10/2025");
    expect(payload).not.toContain("HYPERLINK");
    expect(payload).not.toContain("Renan Ricardo");
    expect(payload).not.toContain("Pitangueiras");
    expect(payload).not.toContain("24499.5");
  });
});

describe("exportação CSV", () => {
  const model = buildExportModel(base, { ata: "10/2025", orgao: "SADMF" });
  const csv = buildCsv(model);
  const lines = csv.split("\r\n");

  it("inclui município, data de geração, usuário, filtros e observação de cálculo", () => {
    expect(lines[0]).toBe("Relatório;Execução por ata");
    expect(lines).toContain("Município;Município de Pitangueiras - PR");
    expect(lines).toContain("Gerado em (horário de Brasília);29/11/2026 11:22");
    expect(lines).toContain("Gerado por;Renan Ricardo");
    expect(lines).toContain("Filtros;Ata: 10/2025 | Órgão: SADMF");
    expect(lines).toContain("Linhas exportadas;2");
    expect(csv).toContain("Como é calculado;\"Disponível = contratado - reservado - consumido; texto; com \"\"aspas\"\".\"");
  });
  it("usa cabeçalho com unidades e linhas no formato de planilha", () => {
    expect(lines).toContain("Ata;Contratado (R$);Execução (%);Quantidade;Fim;Quando;Estado;Bloqueante");
    expect(lines).toContain("10/2025;26000,00;12,35;1234,5;14/02/2026;29/11/2026 11:22;Aprovado;Sim");
  });
  it("neutraliza injeção de fórmula em texto, mas preserva números negativos", () => {
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://x\"\")\";-1500,50;0,00;;;;Em análise;Não");
    expect(neutralizeFormula("=1+1")).toBe("'=1+1");
    expect(neutralizeFormula("+55")).toBe("'+55");
    expect(neutralizeFormula("-x")).toBe("'-x");
    expect(neutralizeFormula("@cmd")).toBe("'@cmd");
    expect(neutralizeFormula("\tabc")).toBe("'\tabc");
    expect(neutralizeFormula("normal")).toBe("normal");
  });
  it("escapa delimitador, aspas e quebras de linha", () => {
    expect(csvCell("a;b")).toBe("\"a;b\"");
    expect(csvCell("a\"b")).toBe("\"a\"\"b\"");
    expect(csvCell("a\nb")).toBe("\"a\nb\"");
    expect(csvCell("simples")).toBe("simples");
  });
  it("avisa explicitamente quando o relatório foi truncado", () => {
    const truncated = buildCsv(buildExportModel({ ...base, truncado: true, limite_aplicado: 2 }));
    expect(truncated).toMatch(/Aviso;"?Relatório truncado/);
  });
  it("exporta relatório vazio apenas com o cabeçalho", () => {
    const empty = buildCsv(buildExportModel({ ...base, linhas: [], total_linhas: 0, resumo: [] }));
    expect(empty.trimEnd().split("\r\n").pop()).toBe("Ata;Contratado (R$);Execução (%);Quantidade;Fim;Quando;Estado;Bloqueante");
  });
  it("gera nome de arquivo estável com a data de geração em Brasília", () => {
    expect(exportFileName(model, "csv")).toBe("matrixia-relatorio-execucao-2026-11-29.csv");
    expect(exportFileName({ relatorio: "DIVERGENCIAS", geradoEmIso: "2026-12-01T01:00:00+00:00" }, "pdf")).toBe("matrixia-relatorio-divergencias-2026-11-30.pdf");
  });
});

describe("catálogo", () => {
  it("não expõe relatórios de aditivos na Central", () => {
    const result = filterAditivoReports([
      { id: "EXECUCAO", titulo: "Execução", grupo: "Geral", descricao: "", filtros: [] },
      { id: "ADITIVOS", titulo: "Aditivos", grupo: "Contratos", descricao: "", filtros: ["ata"] },
      { id: "alteracoes", titulo: "Aditivos por ata", grupo: "Contratos", descricao: "", filtros: ["ata"] },
    ]);
    expect(result.map((item) => item.id)).toEqual(["EXECUCAO"]);
  });

  it("agrupa preservando a ordem do backend", () => {
    const grupos = groupRelatorios([
      { id: "A", titulo: "A", grupo: "G1", descricao: "", filtros: [] }, { id: "B", titulo: "B", grupo: "G2", descricao: "", filtros: [] }, { id: "C", titulo: "C", grupo: "G1", descricao: "", filtros: [] },
    ]);
    expect(grupos.map((grupo) => [grupo.nome, grupo.relatorios.map((item) => item.id)])).toEqual([["G1", ["A", "C"]], ["G2", ["B"]]]);
  });
});
