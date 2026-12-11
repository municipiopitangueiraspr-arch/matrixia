import { supabase } from "@/lib/supabase";
import type { Ata, AtasWorkspaceData, ItemAta } from "@/lib/atas";

const PURCHASE_DOCUMENT_BUCKET = "compras-documentos";
const PURCHASE_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
const PURCHASE_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "application/json",
]);

export async function callAtaRpc<T = unknown>(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

/** Repete apenas com o mesmo payload; indicado para RPCs cujo request_id já garante idempotência no banco. */
export async function callAtaRpcWithSameArgsRetry<T = unknown>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await callAtaRpc<T>(name, args);
    } catch (error) {
      if (attempt === 0 && isRetryableRpcFailure(error)) continue;
      throw error;
    }
  }
  throw new Error("A RPC idempotente não retornou resultado.");
}

const IDEMPOTENT_RPC_NAMES = new Set([
  "compras_criar_rascunho_ata_importacao",
  "compras_criar_rascunho_nova_ata",
  "compras_salvar_rascunho_ata_importacao",
  "compras_publicar_ata_importacao",
  "compras_finalizar_lista_compra",
  "compras_registrar_entrega",
  "compras_conciliar_consumo_pedido",
  "compras_encerrar_pedido",
]);
const pendingIdempotencyRequests = new Map<string, string>();

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object")
    return JSON.stringify(value) ?? String(value);
  if (Array.isArray(value))
    return `[${value.map(stableSerialize).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableSerialize(entry)}`)
    .join(",")}}`;
}

function isRetryableRpcFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const failure = error as { status?: unknown; message?: unknown };
  if (
    typeof failure.status === "number"
  ) return failure.status === 0 || failure.status >= 500;
  return (
    typeof failure.message === "string" &&
    /failed to fetch|fetch failed|network request failed|networkerror when attempting to fetch|load failed|socket hang up|econnreset|econnrefused|etimedout|request timed out|connection reset|connection refused/i.test(failure.message)
  );
}

export async function callAtaRpcWithRetry<T = unknown>(
  name: string,
  args: Record<string, unknown> = {}
): Promise<T> {
  if (!IDEMPOTENT_RPC_NAMES.has(name)) return callAtaRpc<T>(name, args);
  const requestKey = `${name}:${stableSerialize(args)}`;
  const requestId = typeof args.p_request_id === "string" && args.p_request_id
    ? args.p_request_id
    : pendingIdempotencyRequests.get(requestKey) || crypto.randomUUID();
  pendingIdempotencyRequests.set(requestKey, requestId);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabase.rpc(`${name}_idempotente`, {
        ...args,
        p_request_id: requestId,
      });
      if (error) throw error;
      pendingIdempotencyRequests.delete(requestKey);
      return data as T;
    } catch (error) {
      if (isRetryableRpcFailure(error)) {
        if (attempt === 0) continue;
      } else {
        pendingIdempotencyRequests.delete(requestKey);
      }
      throw error;
    }
  }
  throw new Error("A RPC idempotente não retornou resultado.");
}

export type PurchaseDocumentEntity =
  | "ATA"
  | "IMPORTACAO_ATA"
  | "ADITIVO"
  | "PEDIDO"
  | "ENTREGA"
  | "OCORRENCIA"
  | "ESTORNO";

export async function uploadPurchaseDocument(input: {
  entity: PurchaseDocumentEntity;
  entityId: string;
  municipioId: string;
  file: File;
}) {
  const { entity, entityId, municipioId, file } = input;
  if (!municipioId || !entityId) {
    throw new Error("Município e entidade são obrigatórios para anexar o documento.");
  }
  if (file.size <= 0 || file.size > PURCHASE_DOCUMENT_MAX_BYTES) {
    throw new Error("O arquivo deve ter entre 1 byte e 25 MiB.");
  }
  if (!PURCHASE_DOCUMENT_MIME_TYPES.has(file.type)) {
    throw new Error("Formato não permitido. Use PDF, Word, Excel, PNG, JPEG ou JSON de staging.");
  }
  if (entity === "IMPORTACAO_ATA" && file.type !== "application/json") {
    throw new Error("O documento associado à identidade de staging deve ser JSON.");
  }

  const safeName = file.name.replace(/[^\w.\-]+/g, "_") || "documento";
  const path = `${municipioId}/${entity}/${entityId}/${crypto.randomUUID()}-${safeName}`;
  let registered: { id?: string };
  try {
    registered = entity === "IMPORTACAO_ATA"
      ? await callAtaRpc<{ id?: string }>("compras_registrar_documento_importacao", {
          p_entidade_id: entityId,
          p_nome_arquivo: file.name,
          p_storage_path: path,
          p_mime_type: file.type,
          p_tamanho_bytes: file.size,
        })
      : await callAtaRpc<{ id?: string }>("compras_registrar_documento", {
          p_entidade: entity,
          p_entidade_id: entityId,
          p_nome_arquivo: file.name,
          p_storage_path: path,
          p_mime_type: file.type,
          p_tamanho_bytes: file.size,
        });
  } catch (registrationError) {
    try {
      await callAtaRpc("compras_cancelar_upload_documento_por_caminho", {
        p_storage_path: path,
      });
    } catch (cleanupError) {
      const originalMessage =
        registrationError instanceof Error
          ? registrationError.message
          : String(registrationError);
      const cleanupMessage =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(
        `O pré-registro falhou e sua compensação não pôde ser confirmada. O caminho pendente ${path} deve ser limpo com segurança. Falha original: ${originalMessage}. Falha de limpeza: ${cleanupMessage}`,
      );
    }
    throw registrationError;
  }
  const documentId = String(registered?.id || "");
  if (!documentId) {
    try {
      await callAtaRpc("compras_cancelar_upload_documento_por_caminho", {
        p_storage_path: path,
      });
    } catch (cleanupError) {
      const cleanupMessage =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(
        `O Supabase não retornou o ID do pré-registro e a compensação falhou: ${cleanupMessage}`,
      );
    }
    throw new Error("O Supabase não retornou o identificador do pré-registro documental.");
  }

  try {
    const upload = await supabase.storage
      .from(PURCHASE_DOCUMENT_BUCKET)
      .upload(path, file, { upsert: false, contentType: file.type });
    if (upload.error) throw upload.error;

    try {
      await callAtaRpc("compras_confirmar_upload_documento", {
        p_documento_id: documentId,
      });
    } catch (firstError) {
      // A primeira resposta pode se perder depois do commit remoto; a RPC é idempotente.
      try {
        await callAtaRpc("compras_confirmar_upload_documento", {
          p_documento_id: documentId,
        });
      } catch {
        throw firstError;
      }
    }
    return documentId;
  } catch (uploadError) {
    // Tenta remover mesmo quando a chamada de upload falhou: o servidor pode ter
    // persistido o objeto antes de a conexão retornar erro.
    let removalErrorMessage: string | null = null;
    try {
      const removal = await supabase.storage
        .from(PURCHASE_DOCUMENT_BUCKET)
        .remove([path]);
      if (removal.error) removalErrorMessage = removal.error.message;
    } catch (error) {
      removalErrorMessage = error instanceof Error ? error.message : String(error);
    }
    try {
      await callAtaRpc("compras_cancelar_upload_documento", {
        p_documento_id: documentId,
      });
    } catch (cleanupError) {
      const originalMessage =
        uploadError instanceof Error ? uploadError.message : String(uploadError);
      const cleanupMessage =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      const removalMessage = removalErrorMessage
        ? `Falha ao remover o objeto: ${removalErrorMessage}. `
        : "";
      throw new Error(
        `O upload ou sua confirmação falhou, e não foi possível confirmar a compensação. Verifique o documento ${documentId} no caminho ${path}; seu estado pode exigir reconciliação. ${removalMessage}Falha original: ${originalMessage}. Falha de limpeza: ${cleanupMessage}`,
      );
    }
    throw uploadError;
  }
}

export async function createAtaWithItems(ata: Record<string, unknown>, itens: Array<Record<string, unknown>>) {
  return callAtaRpc<{ id: number }>("compras_criar_ata_com_itens", { p_ata: ata, p_itens: itens });
}

export async function createPedidoDraft(input: { numero: string; ata: Ata; orgaoId: number; unidadeId: string; unidadeLegado?: string | null; localEntrega?: string | null; dataPrevistaEntrega?: string | null; itens: Array<{ itemAtaId: number; quantidade: number; lote?: string }> }) {
  const created = await callAtaRpc<{ id: number }>("compras_criar_pedido_rascunho_com_itens", {
    p_numero_pedido: input.numero,
    p_ata_id: input.ata.id,
    p_orgao_solicitante_id: input.orgaoId,
    p_fornecedor_id: input.ata.fornecedor_id,
    p_data_solicitacao: new Date().toISOString().slice(0, 10),
    p_unidade_id: input.unidadeLegado || input.unidadeId,
    p_unidade_organizacional_id: input.unidadeId,
    p_itens: input.itens.map((item) => ({ item_ata_id: item.itemAtaId, quantidade: item.quantidade, lote_numero: item.lote || null })),
    p_numero_requisicao: null,
    p_observacoes: "Criado pelo carrinho do MatrixIA.",
    p_justificativa: null,
    p_local_entrega: input.localEntrega?.trim() || null,
  });
  if (input.dataPrevistaEntrega) await callAtaRpc("compras_atualizar_data_prevista_entrega", { p_pedido_id: created.id, p_data_prevista_entrega: input.dataPrevistaEntrega });
  return created;
}

export async function finalizeCart(groups: Array<{ numero: string; ata: Ata; orgaoId: number; unidadeId: string; unidadeLegado?: string | null; localEntrega?: string | null; dataPrevistaEntrega?: string | null; itens: Array<{ itemAtaId: number; quantidade: number; lote?: string }> }>) {
  return callAtaRpc<{ ok: boolean; pedidos: Array<{ id: number }>; pedidos_criados: number; transacional: true }>("compras_finalizar_carrinho", {
    p_pedidos: groups.map((group) => ({
      numero_pedido: group.numero,
      ata_id: group.ata.id,
      orgao_solicitante_id: group.orgaoId,
      fornecedor_id: group.ata.fornecedor_id,
      data_solicitacao: new Date().toISOString().slice(0, 10),
      unidade_id: group.unidadeLegado || group.unidadeId,
      unidade_organizacional_id: group.unidadeId,
      itens: group.itens.map((item) => ({ item_ata_id: item.itemAtaId, quantidade: item.quantidade, lote_numero: item.lote || null })),
      local_entrega: group.localEntrega?.trim() || null,
      data_prevista_entrega: group.dataPrevistaEntrega || null,
    })),
  });
}

export function itemExecution(item: ItemAta, data: AtasWorkspaceData) {
  const consumed = data.consumos.filter((row) => row.item_ata_id === item.id).reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
  const reserved = data.reservas.filter((row) => row.item_ata_id === item.id && ["ATIVA", "RESERVADA"].includes(row.status)).reduce((sum, row) => sum + Number(row.quantidade || 0), 0);
  const total = Number(item.quantidade_contratada || 0);
  return { consumed, reserved, total, available: Math.max(Number(item.saldo_quantidade || total), 0), percentage: total ? Math.min(100, ((total - Number(item.saldo_quantidade || 0)) / total) * 100) : 0 };
}

export function csvDownload(filename: string, rows: Array<Record<string, unknown>>) {
  const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const content = [keys.map(escape).join(","), ...rows.map((row) => keys.map((key) => escape(row[key])).join(","))].join("\n");
  const blob = new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
}
