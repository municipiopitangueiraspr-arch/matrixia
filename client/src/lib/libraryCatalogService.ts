import { supabase } from "./supabase";

type CatalogPayload = Record<string, unknown>;

export type CatalogKind = "autores" | "editoras" | "categorias" | "exemplares";
export type CatalogReadKind = CatalogKind | "livros" | "estantes" | "prateleiras" | "livro_autores" | "livro_categorias";

function value(payload: CatalogPayload, key: string): string | null {
  const raw = payload[key];
  return raw === null || raw === undefined || String(raw).trim() === "" ? null : String(raw).trim();
}

function integer(payload: CatalogPayload, key: string): number | null {
  const raw = value(payload, key);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) ? parsed : null;
}

function resultError(result: { error: { message?: string } | null }) {
  if (result.error) throw result.error;
}

export async function saveLibraryCatalog(kind: CatalogKind, payload: CatalogPayload, id?: number | null) {
  if (kind === "autores") {
    const result = await supabase.rpc("bib_salvar_autor", {
      p_id: id ?? null,
      p_nome: value(payload, "nome"),
      p_nacionalidade: value(payload, "nacionalidade"),
      p_biografia: value(payload, "biografia"),
      p_ativo: payload.ativo !== false,
    });
    resultError(result);
    return result.data;
  }
  if (kind === "editoras") {
    const result = await supabase.rpc("bib_salvar_editora", {
      p_id: id ?? null,
      p_nome: value(payload, "nome"),
      p_cidade: value(payload, "cidade"),
      p_uf: value(payload, "uf"),
      p_ativo: payload.ativo !== false,
    });
    resultError(result);
    return result.data;
  }
  if (kind === "categorias") {
    const result = await supabase.rpc("bib_salvar_categoria", {
      p_id: id ?? null,
      p_nome: value(payload, "nome"),
      p_descricao: value(payload, "descricao"),
      p_cor: value(payload, "cor"),
      p_ativo: payload.ativo !== false,
    });
    resultError(result);
    return result.data;
  }
  const result = await supabase.rpc("bib_salvar_exemplar", {
    p_id: id ?? null,
    p_codigo: value(payload, "codigo"),
    p_livro_id: integer(payload, "livro_id"),
    p_estado_conservacao: value(payload, "estado_conservacao"),
    p_situacao: value(payload, "situacao") ?? "DISPONIVEL",
    p_observacoes: value(payload, "observacoes"),
    p_ativo: payload.ativo !== false,
  });
  resultError(result);
  return result.data;
}

export async function saveLibraryBook(payload: {
  id?: number | null;
  titulo: string;
  subtitulo: string | null;
  isbn: string | null;
  editora_id: number | null;
  ano_publicacao: number | null;
  edicao: string | null;
  idioma: string | null;
  numero_paginas: number | null;
  sinopse: string | null;
  ativo: boolean;
  autor_ids: number[];
  categoria_ids: number[];
}) {
  const result = await supabase.rpc("bib_salvar_livro", {
    p_id: payload.id ?? null,
    p_titulo: payload.titulo,
    p_subtitulo: payload.subtitulo,
    p_isbn: payload.isbn,
    p_editora_id: payload.editora_id,
    p_ano_publicacao: payload.ano_publicacao,
    p_edicao: payload.edicao,
    p_idioma: payload.idioma,
    p_numero_paginas: payload.numero_paginas,
    p_sinopse: payload.sinopse,
    p_ativo: payload.ativo,
    p_autor_ids: payload.autor_ids,
    p_categoria_ids: payload.categoria_ids,
  });
  resultError(result);
  return result.data;
}

export async function setLibraryCatalogActive(kind: CatalogKind | "livros", id: number, active: boolean) {
  const result = await supabase.rpc("bib_alterar_status_catalogo", {
    p_tabela: kind,
    p_id: id,
    p_ativo: active,
  });
  resultError(result);
  return result.data;
}

export async function listLibraryCatalog(kind: CatalogReadKind, limit = 1000, offset = 0) {
  const result = await supabase.rpc("bib_listar_catalogo", {
    p_tabela: kind,
    p_limite: limit,
    p_offset: offset,
  });
  resultError(result);
  return result.data || [];
}
