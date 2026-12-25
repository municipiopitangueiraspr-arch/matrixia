import { offlineSnapshot, updateOfflineVault } from "./acsSecureOffline";

/**
 * Rascunho progressivo da solicitação (F1.3/T4).
 *
 * Vive somente dentro do cofre offline cifrado já existente
 * (`acsSecureOffline`, AES-GCM + PBKDF2). Além do lease do usuário/município,
 * cada rascunho carrega o contexto completo (pessoa, visita/contato e
 * acompanhamento): a retomada só ocorre quando TODOS coincidem com a jornada
 * aberta. Rascunho incompatível nunca é exibido nem sobrescrito
 * silenciosamente — fica preservado até ser retomado no contexto certo ou
 * descartado explicitamente. Uma geração monotônica impede que uma gravação
 * assíncrona atrasada restaure um rascunho já descartado. Nenhum dado de
 * saúde (pessoa, motivo) é persistido em texto aberto no navegador: sem
 * cofre desbloqueado válido, nada é gravado. O rascunho nunca entra na fila
 * de operações offline — enviar exige conexão e confirmação explícita do
 * servidor.
 */
export type DemandDraft = {
 /** Identidade de operação estável: retomar não cria nova solicitação. */
 operationId: string;
  userId: string;
  municipalityId: string | null;
 personId: string | null;
 personLabel: string | null;
 serviceId: string | null;
 serviceRevision: number | null;
 reasonOption: string | null;
 reasonText: string;
 contactId: string | null;
 followupId: string | null;
 step: number;
  generation: number;
 updatedAt: number;
};

/** Contexto completo que um rascunho precisa corresponder para ser retomado. */
export type DemandDraftContext = {
  userId: string;
  municipalityId: string | null;
  personId: string | null;
  contactId: string | null;
  followupId: string | null;
};

/**
 * Verdadeiro somente quando usuário, município, pessoa, visita e
 * acompanhamento do rascunho coincidem exatamente com a jornada aberta.
 * Qualquer divergência (inclusive pessoa ainda não escolhida) bloqueia a
 * retomada: nada é exibido e nada é sobrescrito.
 */
export function draftMatchesContext(draft: DemandDraft, ctx: DemandDraftContext): boolean {
  if (draft.userId !== ctx.userId) return false;
  if ((draft.municipalityId ?? null) !== (ctx.municipalityId ?? null)) return false;
  if (!ctx.personId || draft.personId !== ctx.personId) return false;
  if ((draft.contactId ?? null) !== (ctx.contactId ?? null)) return false;
  if ((draft.followupId ?? null) !== (ctx.followupId ?? null)) return false;
  return true;
}

// Geração local monotônica: protege contra save atrasado após descarte.
let localGeneration = 0;

const empty = (): DemandDraft => ({
  operationId: crypto.randomUUID(),
  userId: "",
  municipalityId: null,
  personId: null,
  personLabel: null,
  serviceId: null,
  serviceRevision: null,
  reasonOption: null,
  reasonText: "",
  contactId: null,
  followupId: null,
  step: 0,
  generation: 0,
  updatedAt: Date.now(),
});

type VaultShape = {
  demandDraft?: DemandDraft | null;
  [key: string]: unknown;
};

function scopedMunicipality(data: unknown): string | null {
  const lease = (data as { lease?: { context?: { municipality_id?: string; municipio_id?: string } } }).lease;
  return lease?.context?.municipality_id ?? lease?.context?.municipio_id ?? null;
}

function normalize(raw: unknown): DemandDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const draft = raw as Partial<DemandDraft>;
  if (typeof draft.operationId !== "string" || !draft.operationId) return null;
  return {
    ...empty(),
    ...draft,
    operationId: draft.operationId,
    userId: typeof draft.userId === "string" ? draft.userId : "",
    municipalityId: draft.municipalityId ?? null,
    generation: typeof draft.generation === "number" ? draft.generation : 0,
  };
}

/**
 * Lê o rascunho bruto do cofre desbloqueado (sem filtrar por contexto):
 * serve para o fluxo decidir retomada explícita. Fora do escopo do lease
 * (usuário/município divergentes), retorna null.
 */
export function readDemandDraft(userId: string, municipalityId: string | null): DemandDraft | null {
  const data = offlineSnapshot(userId) as VaultShape | null;
  if (!data) return null;
  const scoped = scopedMunicipality(data);
  if (municipalityId && scoped && scoped !== municipalityId) return null;
  return normalize(data.demandDraft);
}

/** Lê somente o rascunho retomável no contexto informado; incompatível → null. */
export function readDemandDraftForContext(ctx: DemandDraftContext): DemandDraft | null {
  const draft = readDemandDraft(ctx.userId, ctx.municipalityId);
  if (!draft) return null;
  return draftMatchesContext(draft, ctx) ? draft : null;
}

/**
 * Grava progressivamente no cofre cifrado. Retorna null quando não pôde
 * salvar (cofre indisponível) ou quando a gravação foi invalidada por um
 * descarte mais recente — o chamador deve avisar o ACS em vez de fingir
 * persistência.
 */
export async function saveDemandDraft(
  userId: string,
  municipalityId: string | null,
  patch: Partial<DemandDraft>,
): Promise<DemandDraft | null> {
  const generation = ++localGeneration;
  const current = readDemandDraft(userId, municipalityId);
  const next: DemandDraft = {
    ...(current ?? empty()),
    ...patch,
    userId,
    municipalityId,
    generation,
    updatedAt: Date.now(),
  };
  if (!next.operationId) next.operationId = crypto.randomUUID();
  try {
    await updateOfflineVault(userId, (data) => {
      const shape = data as unknown as VaultShape;
      const existing = normalize(shape.demandDraft);
      // Descarte concorrente venceu: não ressuscitar rascunho removido.
      if (generation < localGeneration) return;
      if (existing && existing.generation > generation) return;
      shape.demandDraft = next;
    });
    if (generation < localGeneration) return null;
    const stored = readDemandDraft(userId, municipalityId);
    return stored && stored.generation === generation ? stored : null;
  } catch {
    // Cofre bloqueado/vencido: o fluxo continua em memória, sem gravar texto aberto.
    return null;
  }
}

/** Limpa o rascunho após sucesso confirmado ou descarte explícito. */
export async function clearDemandDraft(userId: string): Promise<void> {
  localGeneration++;
  try {
    await updateOfflineVault(userId, (data) => {
      (data as unknown as VaultShape).demandDraft = null;
    });
  } catch {
    /* cofre indisponível: nada persistido em texto aberto para limpar */
  }
}

export function newDemandOperation(): string {
  return crypto.randomUUID();
}
