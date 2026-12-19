import type { LucideIcon } from "lucide-react";
import { Building2, ClipboardCheck, History, KeyRound, MailPlus, Megaphone, Power, Search, Settings2, ShieldAlert, UserPlus } from "lucide-react";

export type GovernanceTab =
  | "mesa"
  | "resumo"
  | "usuarios"
  | "acessos"
  | "modulos"
  | "atribuicoes"
  | "tarefas"
  | "convites"
  | "unidades"
  | "informativos"
  | "auditoria";

export type GovernanceJourneyType =
  | "review-invites"
  | "invite-user"
  | "review-access"
  | "manage-assignment"
  | "manage-user-state"
  | "manage-task-grants"
  | "consult-effective-access"
  | "manage-org-units"
  | "manage-module-catalog"
  | "publish-notice"
  | "investigate-audit";

export type GovernanceJourneyStatus =
  | "active"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled"
  | "expired"
  | "blocked";

export type GovernanceJourneyEvent = {
  at: string;
  type: string;
  data?: Record<string, unknown>;
};

export type GovernanceJourneyContext = {
  journeyId: string;
  type: GovernanceJourneyType;
  origin: "mesa" | "resumo" | "retaguarda";
  step: string;
  selectedIds: Record<string, string[]>;
  collectedData: Record<string, unknown>;
  status: GovernanceJourneyStatus;
  expiresAt: string | null;
  events: GovernanceJourneyEvent[];
  error: string | null;
};

export function createGovernanceJourneyEvent(type: string, result: GovernanceJourneyStatus, data: Record<string, unknown> = {}): GovernanceJourneyEvent {
  return { at: new Date().toISOString(), type, data: { ...data, operation: type, result } };
}

export type GovernanceJourneyCounts = {
  pendingInvites: number;
  usersWithoutEffectiveAccess: number;
  assignmentsToReview: number;
  inactiveUsers: number;
  taskGrantAssignments: number;
  effectiveAccesses: number;
  units: number;
  modules: number;
  notices: number;
  auditEvents: number;
};

export type GovernanceJourneyCatalogItem = {
  type: GovernanceJourneyType;
  title: string;
  description: string;
  actionLabel: string;
  icon: LucideIcon;
  tone: "blue" | "green" | "amber" | "red" | "purple";
  targetTab: Exclude<GovernanceTab, "mesa">;
  count: (counts: GovernanceJourneyCounts) => number;
  countLabel: (count: number) => string;
};

export const governanceJourneyCatalog: readonly GovernanceJourneyCatalogItem[] = [
  {
    type: "review-invites",
    title: "Revisar convites e solicitações",
    description: "Aprovar, rejeitar ou corrigir solicitações de acesso pendentes.",
    actionLabel: "Abrir solicitações",
    icon: MailPlus,
    tone: "purple",
    targetTab: "convites",
    count: (counts) => counts.pendingInvites,
    countLabel: (count) => `${count} pendente${count === 1 ? "" : "s"}`,
  },
  {
    type: "invite-user",
    title: "Convidar usuário para o ambiente",
    description: "Registrar uma pessoa com unidade, papel, módulos e tarefas escolhidas.",
    actionLabel: "Iniciar convite",
    icon: UserPlus,
    tone: "blue",
    targetTab: "convites",
    count: () => 0,
    countLabel: () => "Nova jornada",
  },
  {
    type: "review-access",
    title: "Resolver acessos para revisar",
    description: "Investigar pessoas sem acesso efetivo e permissões com inconsistências.",
    actionLabel: "Revisar usuários",
    icon: ShieldAlert,
    tone: "red",
    targetTab: "usuarios",
    count: (counts) => counts.usersWithoutEffectiveAccess + counts.assignmentsToReview,
    countLabel: (count) => `${count} ${count === 1 ? "item" : "itens"} para revisar`,
  },
  {
    type: "manage-assignment",
    title: "Conceder ou alterar atribuição",
    description: "Definir papel, unidade, módulos, tarefas e vigência de uma atribuição.",
    actionLabel: "Gerenciar atribuições",
    icon: KeyRound,
    tone: "green",
    targetTab: "atribuicoes",
    count: (counts) => counts.assignmentsToReview,
    countLabel: (count) => `${count} atribuiç${count === 1 ? "ão" : "ões"} em atenção`,
  },
  {
    type: "manage-user-state",
    title: "Ativar ou inativar usuário",
    description: "Revisar as atribuições vinculadas antes de suspender ou restaurar o estado da conta.",
    actionLabel: "Revisar estado",
    icon: Power,
    tone: "amber",
    targetTab: "usuarios",
    count: (counts) => counts.inactiveUsers,
    countLabel: (count) => `${count} usuário${count === 1 ? "" : "s"} inativo${count === 1 ? "" : "s"} para reativar`,
  },
  {
    type: "manage-task-grants",
    title: "Revisar permissões por tarefa",
    description: "Ajustar tarefas específicas sem conceder acesso automaticamente pelo papel.",
    actionLabel: "Abrir grants",
    icon: ClipboardCheck,
    tone: "amber",
    targetTab: "tarefas",
    count: (counts) => counts.taskGrantAssignments,
    countLabel: (count) => `${count} ${count === 1 ? "atribuição elegível" : "atribuições elegíveis"}`,
  },
  {
    type: "consult-effective-access",
    title: "Consultar acessos efetivos",
    description: "Ver quem pode fazer o quê, em qual módulo e sob qual atribuição.",
    actionLabel: "Consultar acessos",
    icon: Search,
    tone: "blue",
    targetTab: "acessos",
    count: (counts) => counts.effectiveAccesses,
    countLabel: (count) => `${count} acesso${count === 1 ? "" : "s"} efetivo${count === 1 ? "" : "s"}`,
  },
  {
    type: "manage-org-units",
    title: "Gerenciar estrutura organizacional",
    description: "Criar, reorganizar ou inativar unidades com leitura do impacto nos acessos.",
    actionLabel: "Abrir unidades",
    icon: Building2,
    tone: "green",
    targetTab: "unidades",
    count: (counts) => counts.units,
    countLabel: (count) => `${count} unidade${count === 1 ? "" : "s"} no contexto`,
  },
  {
    type: "manage-module-catalog",
    title: "Administrar catálogo de módulos",
    description: "Revisar disponibilidade, descrição e impacto dos módulos municipais.",
    actionLabel: "Abrir módulos",
    icon: Settings2,
    tone: "amber",
    targetTab: "modulos",
    count: (counts) => counts.modules,
    countLabel: (count) => `${count} módulo${count === 1 ? "" : "s"} no catálogo`,
  },
  {
    type: "publish-notice",
    title: "Publicar informativo de abertura",
    description: "Preparar uma orientação institucional com vigência e imagem para a abertura.",
    actionLabel: "Abrir informativos",
    icon: Megaphone,
    tone: "purple",
    targetTab: "informativos",
    count: (counts) => counts.notices,
    countLabel: (count) => `${count} informativo${count === 1 ? "" : "s"} vigente${count === 1 ? "" : "s"}`,
  },
  {
    type: "investigate-audit",
    title: "Investigar histórico de acesso",
    description: "Localizar concessões, alterações, aceite e recálculos com filtros operacionais.",
    actionLabel: "Abrir auditoria",
    icon: History,
    tone: "red",
    targetTab: "auditoria",
    count: (counts) => counts.auditEvents,
    countLabel: (count) => `${count} evento${count === 1 ? "" : "s"} disponív${count === 1 ? "el" : "eis"}`,
  },
];

export function createGovernanceJourney(type: GovernanceJourneyType, origin: GovernanceJourneyContext["origin"] = "mesa"): GovernanceJourneyContext {
  return {
    journeyId: crypto.randomUUID(),
    type,
    origin,
    step: "start",
    selectedIds: {},
    collectedData: {},
    status: "active",
    expiresAt: null,
    events: [createGovernanceJourneyEvent("journey_started", "active", { origin, type })],
    error: null,
  };
}
