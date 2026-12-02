export type GovernanceStatus = "Vigente" | "Programada" | "Expirada" | "Inativa" | "Inconsistente";

export const governanceCopy = {
  assignment: "Permissão de trabalho",
  assignmentHelp: "Combina pessoa, papel, unidade, módulos e período de validade.",
  effectiveAccess: "O que a pessoa pode abrir",
  effectiveAccessHelp: "Acesso calculado a partir de uma permissão vigente e válida.",
  globalScope: "Todas as unidades",
  globalScopeHelp: "Não há uma restrição de unidade cadastrada para esta permissão.",
  legacyRole: "Perfil antigo",
  legacyRoleHelp: "Mantido apenas como referência histórica; não define o acesso atual.",
  validity: "Período de validade",
  validityHelp: "Data em que a permissão começa e, quando informado, termina.",
  needsCorrection: "Precisa de correção",
  protectedAccess: "Acesso protegido",
  protectedAccessHelp: "As regras de autorização são aplicadas no servidor.",
} as const;

export const governanceStatusCopy: Record<GovernanceStatus, { label: string; help: string; tone: "green" | "blue" | "amber" | "red" | "gray" }> = {
  Vigente: { label: "Vigente", help: "A permissão está ativa e dentro do período de validade.", tone: "green" },
  Programada: { label: "Programada", help: "A permissão começa em uma data futura.", tone: "blue" },
  Expirada: { label: "Expirada", help: "O período de validade terminou.", tone: "amber" },
  Inativa: { label: "Inativa", help: "A permissão foi desativada administrativamente.", tone: "gray" },
  Inconsistente: { label: "Precisa de correção", help: "Existe algum dado inválido ou incompleto na permissão.", tone: "red" },
};

export const governanceScopeCopy: Record<string, string> = {
  ORG_UNIT: "Unidade organizacional",
  SECRETARIAT: "Secretaria",
  MODULE: "Módulo",
  CUSTOM: "Personalizado",
};

export function statusToneClass(status: GovernanceStatus): string {
  return `governance-pill--${governanceStatusCopy[status].tone}`;
}

export function formatScopeLabel(scopeType?: string | null, scopeKey?: string | null): string {
  const typeLabel = governanceScopeCopy[scopeType || ""] || scopeType || "Escopo";
  return scopeKey ? `${typeLabel} · ${scopeKey}` : typeLabel;
}

export function explainIssue(issue: string): string {
  const explanations: Record<string, string> = {
    "Usuário inativo": "A pessoa está desativada e não deve possuir acesso efetivo.",
    "Atribuição inativa": "Esta permissão foi desativada administrativamente.",
    "Papel inexistente ou inativo": "Escolha um papel organizacional ativo.",
    "Unidade inexistente ou inativa": "Escolha uma unidade organizacional ativa.",
    "Atribuição sem módulos": "Adicione pelo menos um módulo à permissão de trabalho.",
    "Módulo não encontrado": "Um dos módulos vinculados não existe mais no catálogo.",
    "Módulo indisponível para uso": "Remova o módulo indisponível ou aguarde sua liberação.",
  };
  return explanations[issue] || issue;
}
