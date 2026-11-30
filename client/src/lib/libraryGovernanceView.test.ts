import { describe, expect, it } from "vitest";
import {
  filterAuditRows,
  filterNotificationRows,
  getAuditDetailsText,
  isNotificationRead,
} from "./libraryGovernanceView";

describe("visualização de auditoria e notificações da Biblioteca", () => {
  it("lê os dados de auditoria do campo dados e mantém compatibilidade com detalhes", () => {
    expect(getAuditDetailsText({ dados: { prazo: "2026-12-01", renovacoes: 1 } })).toContain('"prazo": "2026-12-01"');
    expect(getAuditDetailsText({ detalhes: "Registro legado" })).toBe("Registro legado");
    expect(getAuditDetailsText({ dados: {} })).toBe("");
  });

  it("reconhece leitura por lida_em e também o campo legado lida", () => {
    expect(isNotificationRead({ lida_em: "2026-11-30T10:00:00Z" })).toBe(true);
    expect(isNotificationRead({ lida: true })).toBe(true);
    expect(isNotificationRead({ lida_em: null, lida: false })).toBe(false);
    expect(isNotificationRead({})).toBe(false);
  });

  it("busca auditoria em acentos, identificadores e dados apresentados", () => {
    const rows = [
      { id: 1, acao: "EMPRESTIMO_RENOVADO", entidade: "EMPRESTIMO", entidade_id: "42", dados: { leitor: "João" }, created_at: "2026-11-29T10:00:00Z" },
      { id: 2, acao: "RESERVA_CRIADA", entidade: "RESERVA", entidade_id: "7", created_at: "2026-11-28T10:00:00Z" },
    ];

    expect(filterAuditRows(rows, "joao").map((row) => row.id)).toEqual([1]);
    expect(filterAuditRows(rows, "42").map((row) => row.id)).toEqual([1]);
    expect(filterAuditRows(rows, "reserva").map((row) => row.id)).toEqual([2]);
  });

  it("filtra notificações pelo texto e pelo estado de leitura, ordenando as mais recentes primeiro", () => {
    const rows = [
      { id: "old", titulo: "Atraso", mensagem: "Prazo vencido", lida_em: null, created_at: "2026-11-28T10:00:00Z" },
      { id: "new", titulo: "Devolução", mensagem: "Item recebido", lida_em: "2026-11-30T10:00:00Z", created_at: "2026-11-30T10:00:00Z" },
      { id: "middle", titulo: "Atraso", mensagem: "Verificar prazo", created_at: "2026-11-29T10:00:00Z" },
    ];

    expect(filterNotificationRows(rows, "devolucao").map((row) => row.id)).toEqual(["new"]);
    expect(filterNotificationRows(rows, "", "NAO_LIDAS").map((row) => row.id)).toEqual(["middle", "old"]);
    expect(filterNotificationRows(rows, "", "LIDAS").map((row) => row.id)).toEqual(["new"]);
    expect(filterNotificationRows(rows, "").map((row) => row.id)).toEqual(["new", "middle", "old"]);
  });

  it("não modifica a ordem original das coleções recebidas", () => {
    const rows = [
      { id: 1, acao: "ANTIGA", created_at: "2026-11-28T10:00:00Z" },
      { id: 2, acao: "RECENTE", created_at: "2026-11-30T10:00:00Z" },
    ];
    const before = [...rows];

    expect(filterAuditRows(rows, "").map((row) => row.id)).toEqual([2, 1]);
    expect(rows).toEqual(before);
  });
});
