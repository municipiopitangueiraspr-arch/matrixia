import { describe, expect, it } from "vitest";
import { parseAtaImportJson, validateAtaImportCandidate } from "./ataImport";

const sample = {
  $schema_version: "1.0",
  metadata: {
    arquivo_origem: "origem.xlsx",
    data_extracao: "2026-09-22T00:00:00Z",
    processo_origem: "8/2026",
    campo_novo_nao_mapeado: "preservar",
  },
  cabecalho: {
    numero_ata: "2/2026",
    numero_contratacao: "1406",
    numero_processo: "8/2026",
    numero_pregao: "1",
    modalidade: "Pregão",
    forma_julgamento: "Menor preço",
    data_homologacao: "2026-02-19",
    data_assinatura: "2026-02-13",
    vigencia_inicio: "2026-02-13",
    vigencia_fim: "2027-02-13",
    objeto: "Material de teste",
    orgao: "Secretaria de Administração",
  },
  fornecedor: { razao_social: "Fornecedor Exemplo", cnpj: "00.000.000/0001-00" },
  itens: [
    {
      numero: "1",
      descricao: "Material de teste",
      unidade_medida: "UN",
      valor_unitario: 2.5,
      quantidade_contratada: 100,
      quantidade_aditivo: 5,
      quantidade_executada: 40,
      quantidade_saldo: 60,
      valor_total: 250,
      campo_item_novo: { manter: true },
    },
  ],
  observacoes: "Observação de origem",
  extensao_futura: { conservar: true },
};

describe("importação JSON de Ata v1.0", () => {
  it("mapeia os campos oficiais e mantém a quantidade contratada sem somar o aditivo", () => {
    const candidate = parseAtaImportJson(sample);

    expect(candidate.dados.numero_ata).toBe("2/2026");
    expect(candidate.dados.numero_contratacao).toBe("1406");
    expect(candidate.dados.data_homologacao).toBe("2026-02-19");
    expect(candidate.dados.processo_administrativo).toBe("8/2026");
    expect(candidate.itens[0].quantidade_contratada).toBe(100);
    expect(candidate.itens[0].saldo_abertura_quantidade).toBe(60);
    expect(candidate.itens[0].quantidade_executada_legada).toBe(40);
    expect(candidate.itens[0].data_saldo_abertura).toBe("2026-09-22");
    expect(candidate.itens[0].quantidade_contratada).not.toBe(105);
  });

  it("preserva o JSON inteiro, inclusive metadados e campos ainda não mapeados", () => {
    const candidate = parseAtaImportJson(sample);
    expect(candidate.sourceJson).toEqual(sample);
    expect(candidate.sourceJson.extensao_futura).toEqual({ conservar: true });
    expect(candidate.itens[0].metadata_origem.campo_item_novo).toEqual({ manter: true });
  });

  it("recusa versão, estrutura, datas e números inválidos com mensagens acionáveis", () => {
    expect(() => parseAtaImportJson({ ...sample, $schema_version: "2.0" })).toThrow(/versão/i);
    expect(() => parseAtaImportJson({ ...sample, itens: [] })).toThrow(/ao menos um item/i);
    expect(() => parseAtaImportJson({ ...sample, metadata: { data_extracao: "ontem" } })).toThrow(/data_extracao/i);
    expect(() => parseAtaImportJson({ ...sample, itens: [{ ...sample.itens[0], quantidade_saldo: "x" }] })).toThrow(/quantidade_saldo/i);
  });

  it("exige resolução explícita de fornecedor e órgão, sem exigir equação entre consumo histórico e abertura", () => {
    const candidate = parseAtaImportJson(sample);
    expect(validateAtaImportCandidate(candidate.dados, candidate.itens)).toContain(
      "Resolva explicitamente o fornecedor antes de validar."
    );

    const resolved = {
      ...candidate.dados,
      fornecedor_id: 7,
      orgao_responsavel_id: 2,
    };
    expect(validateAtaImportCandidate(resolved, candidate.itens)).toEqual([]);
    expect(validateAtaImportCandidate(resolved, [
      { ...candidate.itens[0], saldo_abertura_quantidade: 59 },
    ])).toEqual([]);
  });

  it("aceita importação sem consumo histórico e ainda rejeita valor histórico negativo", () => {
    const { quantidade_executada: _historico, ...itemWithoutHistory } = sample.itens[0];
    const candidate = parseAtaImportJson({ ...sample, itens: [itemWithoutHistory] });
    const resolved = { ...candidate.dados, fornecedor_id: 7, orgao_responsavel_id: 2 };

    expect(candidate.itens[0].quantidade_executada_legada).toBeNull();
    expect(validateAtaImportCandidate(resolved, candidate.itens)).toEqual([]);

    expect(validateAtaImportCandidate(resolved, [
      { ...candidate.itens[0], quantidade_executada_legada: -1 },
    ]).some(issue => issue.includes("não pode ser negativo"))).toBe(true);
  });
});
