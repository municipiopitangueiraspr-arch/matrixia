export type NamedValueSource = { get(name: string): FormDataEntryValue | null };

const limpar = (value: FormDataEntryValue | null) => {
  const text = String(value ?? "").trim();
  return text || null;
};

export type LeitorPayload = {
  codigo_carteirinha: string | null;
  email: string | null;
  telefone: string | null;
  tipo_leitor: string;
  status: string;
  observacoes: string | null;
};

/**
 * Payload da inscrição bibliotecária. A identidade (nome, CPF, nascimento)
 * pertence ao cadastro compartilhado de Pessoas e nunca é gravada em bib_leitores.
 */
export function buildLeitorPayload(source: NamedValueSource): LeitorPayload {
  return {
    codigo_carteirinha: limpar(source.get("carteirinha")),
    email: limpar(source.get("email")),
    telefone: limpar(source.get("telefone")),
    tipo_leitor: String(source.get("tipo") || "COMUNIDADE").trim().toUpperCase() || "COMUNIDADE",
    status: String(source.get("status") || "ATIVO").trim().toUpperCase() || "ATIVO",
    observacoes: limpar(source.get("observacoes")),
  };
}

export type PessoaPayload = {
  p_nome_completo: string;
  p_data_nascimento: string | null;
  p_sexo_codigo: string;
  p_cpf: string | null;
  p_nome_social: string | null;
  p_nome_mae: string | null;
};

/** Payload mínimo aceito por public.bib_criar_pessoa. */
export function buildPessoaPayload(source: NamedValueSource): PessoaPayload {
  return {
    p_nome_completo: String(source.get("nome_completo") || "").trim(),
    p_data_nascimento: limpar(source.get("data_nascimento")),
    p_sexo_codigo: String(source.get("sexo") || "").trim().toUpperCase(),
    p_cpf: limpar(source.get("cpf")),
    p_nome_social: limpar(source.get("nome_social")),
    p_nome_mae: limpar(source.get("nome_mae")),
  };
}

/** A inscrição exige uma pessoa selecionada, exceto quando já existe leitor em edição. */
export function canSubmitReader(editingId: unknown, pessoaId: unknown) {
  if (editingId) return true;
  return Boolean(String(pessoaId ?? "").trim());
}

/** Só é possível habilitar como leitor quem ainda não tem inscrição na Biblioteca. */
export function podeHabilitarComoLeitor(pessoa: { leitor_id?: unknown }) {
  return !pessoa?.leitor_id;
}
