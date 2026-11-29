// Classificação dos erros devolvidos pelas RPCs do Supabase (PostgREST) para a interface.
// Regras do contrato técnico: erro de RLS/permissão nunca vira lista vazia, e conflito/validação
// mostram a mensagem em português escrita pela própria RPC.

export type RpcErrorKind = "permissao" | "sessao" | "validacao" | "nao_encontrado" | "conflito" | "rede" | "desconhecido";

export type RpcErrorInfo = {
  kind: RpcErrorKind;
  /** Texto pronto para exibir ao usuário. */
  message: string;
  /** Código SQLSTATE/PostgREST, quando existir. */
  code: string | null;
  /** Mensagem técnica original (para diagnóstico, nunca como texto principal). */
  detail: string | null;
};

type ErrorLike = { code?: unknown; message?: unknown; details?: unknown; hint?: unknown; status?: unknown };

const NETWORK_PATTERN = /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|timed out|err_internet|econn/i;

function asErrorLike(error: unknown): ErrorLike {
  if (error && typeof error === "object") return error as ErrorLike;
  if (typeof error === "string") return { message: error };
  return {};
}

export function describeRpcError(error: unknown, fallback = "Não foi possível concluir a operação."): RpcErrorInfo {
  const raw = asErrorLike(error);
  const code = typeof raw.code === "string" && raw.code ? raw.code : null;
  const technical = typeof raw.message === "string" && raw.message.trim() ? raw.message.trim() : null;
  const status = typeof raw.status === "number" ? raw.status : null;

  if (error instanceof TypeError || (!code && technical && NETWORK_PATTERN.test(technical))) {
    return { kind: "rede", message: "Falha de conexão com o servidor. Verifique a internet e tente novamente.", code, detail: technical };
  }
  if (code === "PGRST301" || code === "PGRST303" || status === 401) {
    return { kind: "sessao", message: "Sua sessão expirou. Entre novamente para continuar.", code, detail: technical };
  }
  if (code === "42501" || status === 403) {
    return { kind: "permissao", message: "Você não tem permissão para acessar estes dados ou executar esta ação.", code, detail: technical };
  }
  if (code === "P0002" || code === "PGRST116") {
    return { kind: "nao_encontrado", message: technical || "Registro não encontrado ou fora do escopo autorizado.", code, detail: technical };
  }
  if (code === "40001" || code === "40P01" || code === "23505" || code === "55P03") {
    return { kind: "conflito", message: technical || "O registro foi alterado por outra operação. Atualize e tente novamente.", code, detail: technical };
  }
  if (code === "22023" || code === "22P02" || code === "22003" || code === "23502" || code === "23503" || code === "23514" || code === "P0001") {
    return { kind: "validacao", message: technical || fallback, code, detail: technical };
  }
  return { kind: "desconhecido", message: fallback, code, detail: technical };
}

export function isPermissionError(info: RpcErrorInfo) {
  return info.kind === "permissao" || info.kind === "sessao";
}
