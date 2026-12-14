import { describe, expect, it } from "vitest";
import { groupGovernanceTasks, normalizeGovernanceTaskCatalog, reconcileActiveTaskIds, reconcileTaskIds, type GovernanceTask } from "./governanceTasks";

const catalog: GovernanceTask[] = [
  { id: "a", module_id: "m1", code: "A", label: "A", description: "", status: "ATIVA", risk: "BAIXO" },
  { id: "b", module_id: "m1", code: "B", label: "B", description: "", status: "EM_REVISAO", risk: "ALTO" },
  { id: "c", module_id: "m2", code: "C", label: "C", description: "", status: "INATIVA", risk: "MEDIO" },
];

describe("governanceTasks", () => {
  it("removes duplicate, inactive and orphan tasks when a module is revoked", () => {
    expect(reconcileTaskIds(["a", "a", "b", "c", "missing"], ["m1"], catalog)).toEqual(["a", "b"]);
    expect(reconcileTaskIds(["a", "b"], [], catalog)).toEqual([]);
  });

  it("includes only active tasks in global invitations", () => {
    expect(reconcileActiveTaskIds(["a", "a", "b", "c", "missing"], ["m1", "m2"], catalog)).toEqual(["a"]);
    expect(reconcileActiveTaskIds(["a", "b"], ["m2"], catalog)).toEqual([]);
  });

  it("groups tasks by module, lifecycle state and risk", () => {
    const groups = groupGovernanceTasks(catalog);
    expect(groups["m1::ATIVA::BAIXO"].map((task) => task.id)).toEqual(["a"]);
    expect(groups["m1::EM_REVISAO::ALTO"].map((task) => task.id)).toEqual(["b"]);
    expect(groups["m2::INATIVA::MEDIO"].map((task) => task.id)).toEqual(["c"]);
  });

  it("normalizes remote catalog rows using the persisted task id and risk", () => {
    expect(normalizeGovernanceTaskCatalog([
      { id: "biblioteca.livros.consultar", module_id: "biblioteca", label: "Consultar livros", description: "Consulta", is_active: true, risk: "consulta" },
      { id: "biblioteca.circulacao.registrar_emprestimo", module_id: "biblioteca", label: "Registrar empréstimo", description: "Operação sensível", is_active: true, risk: "sensivel" },
      { id: "biblioteca.antiga", module_id: "biblioteca", label: "Antiga", is_active: false, risk: "gravacao" },
    ])).toEqual([
      { id: "biblioteca.livros.consultar", module_id: "biblioteca", code: "biblioteca.livros.consultar", label: "Consultar livros", description: "Consulta", status: "ATIVA", risk: "BAIXO" },
      { id: "biblioteca.circulacao.registrar_emprestimo", module_id: "biblioteca", code: "biblioteca.circulacao.registrar_emprestimo", label: "Registrar empréstimo", description: "Operação sensível", status: "ATIVA", risk: "ALTO" },
      { id: "biblioteca.antiga", module_id: "biblioteca", code: "biblioteca.antiga", label: "Antiga", description: "", status: "INATIVA", risk: "MEDIO" },
    ]);
  });
});
