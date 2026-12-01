import { describe, expect, it } from "vitest";
import { buildLeitorPayload, buildPessoaPayload, canSubmitReader, podeHabilitarComoLeitor } from "./libraryReaderForm";

const source = (values: Record<string, string>) => ({
  get: (name: string) => (name in values ? values[name] : null),
});

describe("formulário de leitor integrado a Pessoas", () => {
  it("monta o payload da inscrição apenas com dados do vínculo bibliotecário", () => {
    const payload = buildLeitorPayload(source({
      carteirinha: " 2026-0001 ",
      email: " leitor@example.com ",
      telefone: " (43) 99999-0000 ",
      tipo: "estudante",
      status: "suspenso",
      observacoes: "  ",
      nome: "Não deve ir para bib_leitores",
      cpf: "000.000.000-00",
    }));
    expect(payload).toEqual({
      codigo_carteirinha: "2026-0001",
      email: "leitor@example.com",
      telefone: "(43) 99999-0000",
      tipo_leitor: "ESTUDANTE",
      status: "SUSPENSO",
      observacoes: null,
    });
    expect(Object.keys(payload)).not.toContain("nome");
    expect(Object.keys(payload)).not.toContain("cpf");
  });

  it("usa os padrões de tipo e situação quando o formulário não informa", () => {
    const payload = buildLeitorPayload(source({}));
    expect(payload.tipo_leitor).toBe("COMUNIDADE");
    expect(payload.status).toBe("ATIVO");
    expect(payload.codigo_carteirinha).toBeNull();
  });

  it("normaliza o payload da pessoa compartilhada", () => {
    const payload = buildPessoaPayload(source({
      nome_completo: "  Maria da Silva ",
      nome_social: "Maria Silva",
      data_nascimento: "1990-05-10",
      sexo: "f",
      cpf: " 123.456.789-09 ",
      nome_mae: "",
    }));
    expect(payload).toEqual({
      p_nome_completo: "Maria da Silva",
      p_data_nascimento: "1990-05-10",
      p_sexo_codigo: "F",
      p_cpf: "123.456.789-09",
      p_nome_social: "Maria Silva",
      p_nome_mae: null,
    });
  });

  it("exige pessoa selecionada somente na criação da inscrição", () => {
    expect(canSubmitReader(null, "")).toBe(false);
    expect(canSubmitReader(null, "  ")).toBe(false);
    expect(canSubmitReader(null, "6c1f0f43-0000-4000-8000-000000000000")).toBe(true);
    expect(canSubmitReader(12, "")).toBe(true);
  });

  it("só habilita como leitor quem ainda não possui inscrição", () => {
    expect(podeHabilitarComoLeitor({ leitor_id: null })).toBe(true);
    expect(podeHabilitarComoLeitor({ leitor_id: 7 })).toBe(false);
  });
});
