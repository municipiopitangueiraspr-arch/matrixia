import { describe, expect, it } from "vitest";
import { describeRpcError, isPermissionError } from "./rpcErrors";

describe("describeRpcError", () => {
  it("classifica falta de permissão (RLS) sem esconder como lista vazia", () => {
    const info = describeRpcError({ code: "42501", message: "permission denied for function compras_relatorio" });
    expect(info.kind).toBe("permissao");
    expect(info.message).toMatch(/permissão/);
    expect(isPermissionError(info)).toBe(true);
  });
  it("classifica sessão expirada", () => {
    expect(describeRpcError({ code: "PGRST301", message: "JWT expired" }).kind).toBe("sessao");
    expect(describeRpcError({ status: 401, message: "x" }).kind).toBe("sessao");
  });
  it("mostra a mensagem em português das validações e conflitos", () => {
    const validacao = describeRpcError({ code: "22023", message: "Período inválido: a data inicial deve preceder a final" });
    expect(validacao.kind).toBe("validacao");
    expect(validacao.message).toBe("Período inválido: a data inicial deve preceder a final");
    expect(describeRpcError({ code: "P0001", message: "Ata vencida não aceita aditivo" }).kind).toBe("validacao");
    expect(describeRpcError({ code: "40001", message: "Aditivo alterado por outra operação" }).kind).toBe("conflito");
    expect(describeRpcError({ code: "P0002", message: "Ata não encontrada" })).toMatchObject({ kind: "nao_encontrado", message: "Ata não encontrada" });
  });
  it("detecta falha de rede", () => {
    expect(describeRpcError(new TypeError("Failed to fetch")).kind).toBe("rede");
    expect(describeRpcError({ message: "NetworkError when attempting to fetch resource." }).kind).toBe("rede");
  });
  it("usa o texto padrão para erros desconhecidos e preserva o detalhe técnico", () => {
    const info = describeRpcError({ code: "XX000", message: "internal" }, "Falha ao gerar o relatório.");
    expect(info).toMatchObject({ kind: "desconhecido", message: "Falha ao gerar o relatório.", detail: "internal", code: "XX000" });
    expect(describeRpcError(null).kind).toBe("desconhecido");
    expect(describeRpcError("texto solto").detail).toBe("texto solto");
  });
});
