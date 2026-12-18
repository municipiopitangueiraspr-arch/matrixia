export type AssignmentScope = { scope_type: string; scope_key: string };
export type AssignmentScopeChange = { operation: "add" | "remove"; scope: AssignmentScope };
export type ScopeRpcResult = { error: { message?: string } | null };

function scopeKey(scope: AssignmentScope) {
  return `${scope.scope_type}\u0000${scope.scope_key}`;
}

function normalizedScopes(scopes: AssignmentScope[]) {
  return new Map(scopes
    .map((scope) => ({ scope_type: scope.scope_type.trim(), scope_key: scope.scope_key.trim() }))
    .filter((scope) => scope.scope_type && scope.scope_key)
    .map((scope) => [scopeKey(scope), scope] as const));
}

/**
 * Reconciles persisted assignment scopes through separate server RPCs.
 * Additions run first to avoid removing an existing restriction before its replacement succeeds.
 * The caller must reload current scopes before every retry; no atomicity is implied.
 */
export async function synchronizeAssignmentScopes(
  currentScopes: AssignmentScope[],
  desiredScopes: AssignmentScope[],
  saveScope: (scope: AssignmentScope) => PromiseLike<ScopeRpcResult>,
  deleteScope: (scope: AssignmentScope) => PromiseLike<ScopeRpcResult>,
): Promise<{ ok: true; applied: AssignmentScopeChange[] } | { ok: false; error: string; applied: AssignmentScopeChange[] }> {
  const current = normalizedScopes(currentScopes);
  const desired = normalizedScopes(desiredScopes);
  const applied: AssignmentScopeChange[] = [];

  for (const [key, scope] of desired) {
    if (current.has(key)) continue;
    const result = await saveScope(scope);
    if (result.error) return { ok: false, error: result.error.message || "Falha ao adicionar escopo.", applied };
    current.set(key, scope);
    applied.push({ operation: "add", scope });
  }

  for (const [key, scope] of current) {
    if (desired.has(key)) continue;
    const result = await deleteScope(scope);
    if (result.error) return { ok: false, error: result.error.message || "Falha ao remover escopo.", applied };
    current.delete(key);
    applied.push({ operation: "remove", scope });
  }

  return { ok: true, applied };
}
