import { offlineSnapshot, updateOfflineVault } from "./acsSecureOffline";

/**
 * Rascunho progressivo da solicitação (F1.3/T4).
 *
 * Vive somente dentro do cofre offline cifrado já existente
 * (`acsSecureOffline`, AES-GCM + PBKDF2), isolado pelo lease do usuário e do
 * município. Nenhum dado de saúde (pessoa, motivo) é persistido em texto
 * aberto no navegador: sem cofre desbloqueado válido, nada é gravado.
 * O rascunho nunca entra na fila de operações offline — enviar exige conexão
 * e confirmação explícita do servidor.
 */
export type DemandDraft = {
  /** Identidade de operação estável: retomar não cria nova solicitação. */
  operationId: string;
  personId: string | null;
  personLabel: string | null;
  serviceId: string | null;
  serviceRevision: number | null;
  reasonOption: string | null;
  reasonText: string;
  contactId: string | null;
  followupId: string | null;
  step: number;
  updatedAt: number;
};

const empty = (): DemandDraft => ({
  operationId: crypto.randomUUID(),
  personId: null,
  personLabel: null,
  serviceId: null,
  serviceRevision: null,
  reasonOption: null,
  reasonText: "",
  contactId: null,
  followupId: null,
  step: 0,
  updatedAt: Date.now(),
});

type VaultShape = {
  demandDraft?: DemandDraft | null;
  [key: string]: unknown;
};

/** Lê o rascunho do cofre desbloqueado; fora do escopo, retorna null. */
export function readDemandDraft(userId: string, municipalityId: string | null): DemandDraft | null {
  const data = offlineSnapshot(userId) as VaultShape | null;
  if (!data) return null;
  const lease = (data as { lease?: { context?: { municipality_id?: string; municipio_id?: string } } }).lease;
  const scoped = lease?.context?.municipality_id ?? lease?.context?.municipio_id;
  if (municipalityId && scoped && scoped !== municipalityId) return null;
  const draft = data.demandDraft;
  if (!draft || typeof draft.operationId !== "string") return null;
  return { ...empty(), ...draft, operationId: draft.operationId };
}

/** Grava progressivamente no cofre cifrado. Sem cofre válido, não persiste. */
export async function saveDemandDraft(
  userId: string,
  municipalityId: string | null,
  patch: Partial<DemandDraft>,
): Promise<DemandDraft | null> {
  const current = readDemandDraft(userId, municipalityId);
  const next: DemandDraft = {
    ...(current ?? empty()),
    ...patch,
    updatedAt: Date.now(),
  };
  if (!next.operationId) next.operationId = crypto.randomUUID();
  try {
    await updateOfflineVault(userId, (data) => {
      (data as unknown as VaultShape).demandDraft = next;
    });
    return next;
  } catch {
    // Cofre bloqueado/vencido: o fluxo continua em memória, sem gravar texto aberto.
    return null;
  }
}

/** Limpa o rascunho após sucesso confirmado ou descarte explícito. */
export async function clearDemandDraft(userId: string): Promise<void> {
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
