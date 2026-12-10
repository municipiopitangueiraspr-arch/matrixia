// Camada única de acesso às RPCs de circulação usadas pelas jornadas do balcão.
// A interface permite injetar uma versão simulada em testes e na prévia visual,
// sem duplicar regra de negócio dentro do componente.

import { supabase } from "./supabase";
import type { BlockRow } from "./libraryJourney";

export type PessoaResult = {
  pessoa_id: string;
  nome_exibicao: string;
  cpf_mascarado?: string | null;
  leitor_id?: number | null;
  codigo_carteirinha?: string | null;
  leitor_status?: string | null;
  tipo_leitor?: string | null;
  emprestimos_ativos?: number | null;
  atrasados?: number | null;
  bloqueio_ativo?: boolean | null;
  motivo_bloqueio?: string | null;
  situacao_cadastral?: string | null;
};

export type ReaderDetailRow = Record<string, unknown> & { id: number };

export type LoanRpcResult = Record<string, unknown> & {
  id: number;
  codigo?: string | null;
  prazo_devolucao?: string | null;
  itens?: number;
};

export type LibraryService = {
  searchPessoas: (
    term: string,
    offset?: number,
    limit?: number
  ) => Promise<PessoaResult[]>;
  detalharLeitor: (leitorId: number) => Promise<ReaderDetailRow | null>;
  criarLeitor: (
    pessoaId: string
  ) => Promise<{ id: number; codigo_carteirinha?: string | null }>;
  alterarStatusLeitor: (
    leitorId: number,
    status: "ATIVO" | "INATIVO"
  ) => Promise<void>;
  bloqueioAtivo: (leitorId: number) => Promise<BlockRow | null>;
  resolverBloqueio: (bloqueioId: number, motivo: string) => Promise<void>;
  registrarEmprestimo: (
    leitorId: number,
    exemplares: number[],
    dias: number
  ) => Promise<LoanRpcResult>;
  registrarDevolucao: (
    emprestimoId: number,
    itens: number[] | null
  ) => Promise<{ itens_devolvidos: number }>;
  renovarEmprestimo: (
    emprestimoId: number,
    dias: number
  ) => Promise<LoanRpcResult>;
  registrarReserva: (
    livroId: number,
    leitorId: number,
    observacoes?: string | null
  ) => Promise<void>;
  retirarReserva: (
    reservaId: number,
    exemplarId?: number | null,
    dias?: number | null
  ) => Promise<{ reserva?: Record<string, unknown>; emprestimo?: LoanRpcResult; exemplar_id?: number }>;
};

export class LibraryServiceError extends Error {
  code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = "LibraryServiceError";
    this.code = code;
  }
}

function unwrap<T>(
  result: { data: T | null; error: { message?: string; code?: string } | null },
  fallback: string
): T {
  if (result.error)
    throw new LibraryServiceError(
      result.error.message || fallback,
      result.error.code ?? null
    );
  return result.data as T;
}

export const supabaseLibraryService: LibraryService = {
  async searchPessoas(term, offset = 0, limit = 8) {
    const data = unwrap(
      await supabase.rpc("bib_buscar_pessoas", {
        p_termo: term,
        p_limite: limit,
        p_offset: offset,
      }),
      "Não foi possível consultar o cadastro de pessoas."
    );
    return (data ?? []) as PessoaResult[];
  },

  async detalharLeitor(leitorId) {
    const data = unwrap(
      await supabase.rpc("bib_detalhar_leitor", { p_leitor_id: leitorId }),
      "Não foi possível carregar a situação do leitor."
    );
    const rows = (data ?? []) as ReaderDetailRow[];
    return rows[0] ?? null;
  },

  async criarLeitor(pessoaId) {
    const data = unwrap(
      await supabase.rpc("bib_criar_leitor", { p_pessoa_id: pessoaId }),
      "Não foi possível criar a inscrição do leitor."
    );
    return data as { id: number; codigo_carteirinha?: string | null };
  },

  async alterarStatusLeitor(leitorId, status) {
    unwrap(
      await supabase.rpc("bib_alterar_status_leitor", {
        p_leitor_id: leitorId,
        p_status: status,
      }),
      "Não foi possível alterar a situação da inscrição."
    );
  },

  async bloqueioAtivo(leitorId) {
    const result = await supabase
      .from("bib_bloqueios")
      .select("id,motivo,inicio,fim,ativo")
      .eq("leitor_id", leitorId)
      .eq("ativo", true)
      .order("inicio", { ascending: false })
      .limit(1);
    const rows = unwrap(
      result as {
        data: BlockRow[] | null;
        error: { message?: string; code?: string } | null;
      },
      "Não foi possível consultar os bloqueios do leitor."
    );
    return rows?.[0] ?? null;
  },

  async resolverBloqueio(bloqueioId, motivo) {
    unwrap(
      await supabase.rpc("bib_resolver_bloqueio", {
        p_bloqueio_id: bloqueioId,
        p_motivo: motivo,
      }),
      "Não foi possível resolver o bloqueio."
    );
  },

  async registrarEmprestimo(leitorId, exemplares, dias) {
    const data = unwrap(
      await supabase.rpc("bib_registrar_emprestimo", {
        p_leitor_id: leitorId,
        p_exemplares: exemplares,
        p_dias: dias,
      }),
      "Não foi possível registrar o empréstimo."
    );
    return data as LoanRpcResult;
  },

  async registrarDevolucao(emprestimoId, itens) {
    const data = unwrap(
      await supabase.rpc("bib_registrar_devolucao", {
        p_emprestimo_id: emprestimoId,
        p_itens: itens,
      }),
      "Não foi possível registrar a devolução."
    );
    return data as { itens_devolvidos: number };
  },

  async renovarEmprestimo(emprestimoId, dias) {
    const data = unwrap(
      await supabase.rpc("bib_renovar_emprestimo", {
        p_emprestimo_id: emprestimoId,
        p_dias: dias,
      }),
      "Não foi possível renovar o empréstimo."
    );
    return data as LoanRpcResult;
  },

  async registrarReserva(livroId, leitorId, observacoes = null) {
    unwrap(
      await supabase.rpc("bib_registrar_reserva", {
        p_livro_id: livroId,
        p_leitor_id: leitorId,
        p_observacoes: observacoes,
      }),
      "Não foi possível registrar a reserva."
    );
  },

  async retirarReserva(reservaId, exemplarId = null, dias = null) {
    const data = unwrap(
      await supabase.rpc("bib_retirar_reserva", {
        p_reserva_id: reservaId,
        p_exemplar_id: exemplarId,
        p_dias: dias,
      }),
      "Não foi possível registrar a retirada da reserva."
    );
    return data as { reserva?: Record<string, unknown>; emprestimo?: LoanRpcResult; exemplar_id?: number };
  },
};
