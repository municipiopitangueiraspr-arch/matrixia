import { describe, expect, it, vi } from "vitest";
import { synchronizeAssignmentScopes, type AssignmentScope } from "./governanceAssignmentScopes";

const oldScope: AssignmentScope = { scope_type: "ORG_UNIT", scope_key: "unidade-antiga" };
const newScope: AssignmentScope = { scope_type: "MODULE", scope_key: "biblioteca" };
const anotherScope: AssignmentScope = { scope_type: "CUSTOM", scope_key: "recorte-2" };

describe("synchronizeAssignmentScopes", () => {
  it("adiciona antes de remover e não chama RPCs para escopos sem diff", async () => {
    const calls: string[] = [];
    const save = vi.fn(async (scope: AssignmentScope) => { calls.push(`add:${scope.scope_key}`); return { error: null }; });
    const remove = vi.fn(async (scope: AssignmentScope) => { calls.push(`remove:${scope.scope_key}`); return { error: null }; });

    const result = await synchronizeAssignmentScopes(
      [oldScope, newScope],
      [newScope, anotherScope],
      save,
      remove,
    );

    expect(result).toEqual({ ok: true, applied: [
      { operation: "add", scope: anotherScope },
      { operation: "remove", scope: oldScope },
    ] });
    expect(calls).toEqual(["add:recorte-2", "remove:unidade-antiga"]);
  });

  it("interrompe na falha parcial e retry usa o estado recarregado sem repetir operações concluídas", async () => {
    const failedSave = vi.fn(async (scope: AssignmentScope) => ({ error: scope.scope_key === "recorte-2" ? { message: "RPC indisponível" } : null }));
    const firstRemove = vi.fn(async () => ({ error: null }));
    const first = await synchronizeAssignmentScopes([oldScope], [newScope, anotherScope], failedSave, firstRemove);

    expect(first).toEqual({ ok: false, error: "RPC indisponível", applied: [{ operation: "add", scope: newScope }] });
    expect(firstRemove).not.toHaveBeenCalled();

    const retrySave = vi.fn(async () => ({ error: null }));
    const retryRemove = vi.fn(async () => ({ error: null }));
    const retry = await synchronizeAssignmentScopes([oldScope, newScope], [newScope, anotherScope], retrySave, retryRemove);

    expect(retry).toEqual({ ok: true, applied: [
      { operation: "add", scope: anotherScope },
      { operation: "remove", scope: oldScope },
    ] });
    expect(retrySave).toHaveBeenCalledTimes(1);
    expect(retrySave).toHaveBeenCalledWith(anotherScope);
    expect(retryRemove).toHaveBeenCalledTimes(1);
  });
});
