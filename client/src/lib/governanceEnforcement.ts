export type GovernanceEnforcementEvidence = {
  backendContractsConfirmed: boolean;
  taskCatalogPersisted: boolean;
  assignmentTaskGrantsPersisted: boolean;
  effectiveAccessIncludesTasks: boolean;
  directDmlRevoked: boolean;
  anonymousDenied: boolean;
  negativeRpcTestsPassed: boolean;
  explicitApproval: boolean;
};

export type GovernanceEnforcementReadiness = {
  ready: boolean;
  mode: "amplo-provisorio" | "pronto-para-aprovacao";
  blockers: string[];
};

/**
 * Release gate only. This function is not an authorization check and must not
 * be used to protect a page, RPC, table or Storage object.
 */
export function evaluateGovernanceEnforcementReadiness(
  evidence: GovernanceEnforcementEvidence,
): GovernanceEnforcementReadiness {
  const blockers: string[] = [];
  if (!evidence.backendContractsConfirmed) blockers.push("Contratos server-side da Governança não confirmados.");
  if (!evidence.taskCatalogPersisted) blockers.push("Catálogo persistido de tarefas não confirmado.");
  if (!evidence.assignmentTaskGrantsPersisted) blockers.push("Vínculos de tarefas nas atribuições não confirmados.");
  if (!evidence.effectiveAccessIncludesTasks) blockers.push("Acesso efetivo ainda não demonstra tarefas.");
  if (!evidence.directDmlRevoked) blockers.push("DML direto ainda não foi comprovadamente revogado onde necessário.");
  if (!evidence.anonymousDenied) blockers.push("Negação para usuários anônimos ainda não foi comprovada.");
  if (!evidence.negativeRpcTestsPassed) blockers.push("Testes negativos das RPCs privilegiadas ainda não passaram.");
  if (!evidence.explicitApproval) blockers.push("Aprovação explícita para ativar enforcement ainda não foi registrada.");
  const ready = blockers.length === 0;
  return { ready, mode: ready ? "pronto-para-aprovacao" : "amplo-provisorio", blockers };
}
