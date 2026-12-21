import { supabase } from "@/lib/supabase";

export type Ata = { id: number; municipio_id: string; numero_ata: string; numero_contratacao?: string | null; processo_administrativo: string | null; numero_pregao: string | null; objeto: string | null; data_homologacao?: string | null; data_assinatura: string | null; data_inicio_vigencia: string | null; data_fim_vigencia: string | null; valor_global: number | null; fornecedor_id: number | null; situacao: string | null; observacoes: string | null; modalidade: string | null; processo_compras_id: string | null; orgao_responsavel_id: number | null };
export type Fornecedor = { id: number; razao_social: string; nome_fantasia: string | null; cnpj: string };
export type Orgao = { id: number; nome: string; sigla: string | null };
export type ItemAta = { id: number; ata_id: number; item_numero: string; descricao: string; descricao_detalhada?: string | null; especificacao_tecnica?: string | null; unidade_medida: string; quantidade_contratada: number; valor_unitario: number; valor_total: number; saldo_quantidade: number; saldo_valor: number; saldo_abertura_quantidade?: number | null; data_saldo_abertura?: string | null; quantidade_executada_legada?: number | null; situacao: string | null };
export type Pedido = { id: number; numero_pedido: string | null; ata_id: number; fornecedor_id: number | null; status: string | null; status_aprovacao: string | null; estado_fluxo: string | null; prioridade: string | null; responsavel_id: number | null; correlacao_id: string | null; versao: number; valor_total: number | null; data_solicitacao: string | null; data_prevista_entrega: string | null; local_entrega?: string | null; orgao_solicitante_id: number | null; unidade_organizacional_id: string | null; unidade_id: string | null; created_at: string };
export type ItemPedido = { id: number; pedido_id: number; item_ata_id: number; quantidade_solicitada: number; valor_total: number; valor_unitario: number };
export type AtaOrgao = { id: number; ata_id: number; orgao_id: number; ativo: boolean; observacoes: string | null };
export type AtaHistorico = { id: number; ata_id: number; campo_alterado: string; valor_antigo: string | null; valor_novo: string | null; created_at: string; usuario_id: number | null };
export type Unidade = { id: string; nome: string; sigla: string | null; legacy_unidade_id: string | null; legacy_orgao_id: number | null; ativo: boolean };
export type Reserva = { id: string; pedido_id: number; item_pedido_id: number; item_ata_id: number; quantidade: number; valor: number; status: string; criada_em: string; liberada_em?: string | null; motivo_liberacao?: string | null };
export type Entrega = { id: string; pedido_id: number; numero: number; data_entrega: string; tipo: string; documento_referencia: string | null; observacao: string | null };
export type EntregaItem = { id: string; entrega_id: string; pedido_id: number; item_pedido_id: number; quantidade: number; observacao: string | null; unidade_fisica?: string | null; quantidade_fisica?: number | null; conteudo_esperado?: number | null; conteudo_recebido?: number | null; fator_equivalencia?: number | null; quantidade_equivalente?: number | null; divergencia_composicao?: "EXATA" | "ABAIXO" | "ACIMA" | null; diferenca_equivalencia?: number | null; composicao_aceita?: boolean | null; composicao_esperada?: Record<string, unknown> | null; composicao_recebida?: Record<string, unknown> | null };
export type PedidoEvento = { id: number; pedido_id: number; evento: string; status_anterior: string | null; status_novo: string | null; justificativa: string | null; ocorrido_em: string; metadados: Record<string, unknown> | null };
export type PedidoOcorrencia = { id: number; municipio_id: string; pedido_id: number; entrega_id: string | null; tipo: string; severidade: string; descricao: string; resolvida: boolean; status: string; responsavel_id: number | null; prazo: string | null; bloqueante: boolean; instrucao: string | null; resolucao: string | null; registrada_por: number; resolvida_por: number | null; resolvida_em: string | null; created_at: string; updated_at: string };
export type Consumo = { id: number; ata_id: number; item_ata_id: number; orgao_solicitante_id: number | null; quantidade: number; valor_total: number; data_consumo: string; observacao: string | null; pedido_id: number | null; entrega_id: string | null; item_pedido_id: number | null; entrega_item_id: string | null };
export type DocumentoModulo = { id: string; municipio_id: string; entidade: string; entidade_id: string; nome_arquivo: string; storage_path: string; mime_type: string; tamanho_bytes: number; enviado_por: number; status: "PENDENTE_UPLOAD" | "DISPONIVEL"; created_at: string };
export type ImportacaoAta = { id: string; municipio_id: string; documento_id: string | null; ata_id: number | null; modo?: "NOVA" | "JSON" | "MANUAL" | "EXISTENTE"; status: string; dados: Record<string, unknown>; itens: Array<Record<string, unknown>>; pendencias: Array<string | Record<string, unknown>>; source_json?: Record<string, unknown> | null; source_file_name?: string | null; criado_por: number; revisado_por: number | null; created_at: string; updated_at: string; revisado_em: string | null };
export type Estorno = { id: number; pedido_id: number; status: string; justificativa: string; solicitado_em: string; decidido_em: string | null; observacao_decisao: string | null };
export type CompraListaPersistida = { id: string; numero_lista: string; request_id: string; orgao_solicitante_id: number; unidade_id: string; unidade_organizacional_id: string; local_entrega: string | null; data_prevista_entrega: string | null; resultado: Record<string, unknown> | null; created_at: string };
export type SaldoItemCanonico = { item_ata_id: number; saldo_armazenado_qtd: number; reservado_qtd: number; consumido_qtd_operacional: number; saldo_derivado_qtd: number; divergencia_qtd: number; reconciliacao_status: string };

export type AtasWorkspaceData = { atas: Ata[]; fornecedores: Fornecedor[]; orgaos: Orgao[]; itens: ItemAta[]; pedidos: Pedido[]; itensPedidos: ItemPedido[]; atasOrgaos: AtaOrgao[]; historico: AtaHistorico[]; unidades: Unidade[]; reservas: Reserva[]; entregas: Entrega[]; entregasItens: EntregaItem[]; eventos: PedidoEvento[]; ocorrencias: PedidoOcorrencia[]; consumos: Consumo[]; documentos: DocumentoModulo[]; importacoes: ImportacaoAta[]; estornos: Estorno[]; listasCompra?: CompraListaPersistida[]; saldosCanonicos?: SaldoItemCanonico[] };

type PagedQuery<T> = {
  range: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: unknown;
  }>;
};

async function fetchAll<T>(factory: () => PagedQuery<T>, pageSize = 500): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 0; ; page += 1) {
    const result = await factory().range(page * pageSize, (page + 1) * pageSize - 1);
    if (result.error) throw result.error;
    const batch = result.data || [];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }
}

export async function loadAtasWorkspace(): Promise<AtasWorkspaceData> {
  const queries = await Promise.all([
    fetchAll(() => supabase.from("atas").select("id,municipio_id,numero_ata,numero_contratacao,processo_administrativo,numero_pregao,objeto,data_homologacao,data_assinatura,data_inicio_vigencia,data_fim_vigencia,valor_global,fornecedor_id,situacao,observacoes,modalidade,processo_compras_id,orgao_responsavel_id").order("data_fim_vigencia", { ascending: true, nullsFirst: false })),
    fetchAll(() => supabase.from("fornecedores").select("id,razao_social,nome_fantasia,cnpj").order("razao_social", { ascending: true })),
    fetchAll(() => supabase.from("orgaos").select("id,nome,sigla").order("nome", { ascending: true })),
    fetchAll(() => supabase.from("itens_ata").select("id,ata_id,item_numero,descricao,descricao_detalhada,especificacao_tecnica,unidade_medida,quantidade_contratada,valor_unitario,valor_total,saldo_quantidade,saldo_valor,saldo_abertura_quantidade,data_saldo_abertura,quantidade_executada_legada,situacao").order("item_numero", { ascending: true })),
    fetchAll(() => supabase.from("pedidos").select("id,numero_pedido,ata_id,fornecedor_id,status,status_aprovacao,estado_fluxo,prioridade,responsavel_id,correlacao_id,versao,valor_total,data_solicitacao,data_prevista_entrega,local_entrega,orgao_solicitante_id,unidade_organizacional_id,unidade_id,created_at").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("itens_pedido").select("id,pedido_id,item_ata_id,quantidade_solicitada,valor_unitario,valor_total")),
    fetchAll(() => supabase.from("atas_orgaos_consumidores").select("id,ata_id,orgao_id,ativo,observacoes")),
    fetchAll(() => supabase.from("atas_historico").select("id,ata_id,campo_alterado,valor_antigo,valor_novo,created_at,usuario_id").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("unidades_organizacionais").select("id,nome,sigla,legacy_unidade_id,legacy_orgao_id,ativo").eq("ativo", true).order("nome")),
    fetchAll(() => supabase.from("pedidos_reservas").select("id,pedido_id,item_pedido_id,item_ata_id,quantidade,valor,status,criada_em").order("criada_em", { ascending: false })),
    fetchAll(() => supabase.from("pedidos_entregas").select("id,pedido_id,numero,data_entrega,tipo,documento_referencia,observacao").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("pedidos_entregas_itens").select("id,entrega_id,pedido_id,item_pedido_id,quantidade,observacao,unidade_fisica,quantidade_fisica,conteudo_esperado,conteudo_recebido,fator_equivalencia,quantidade_equivalente,divergencia_composicao,diferenca_equivalencia,composicao_aceita,composicao_esperada,composicao_recebida")),
    fetchAll(() => supabase.from("pedidos_eventos").select("id,pedido_id,evento,status_anterior,status_novo,justificativa,ocorrido_em,metadados").order("ocorrido_em", { ascending: false })),
    fetchAll(() => supabase.from("pedidos_ocorrencias").select("id,municipio_id,pedido_id,entrega_id,tipo,severidade,descricao,resolvida,status,responsavel_id,prazo,bloqueante,instrucao,resolucao,registrada_por,resolvida_por,resolvida_em,created_at,updated_at").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("consumos").select("id,ata_id,item_ata_id,orgao_solicitante_id,quantidade,valor_total,data_consumo,observacao,pedido_id,entrega_id,item_pedido_id,entrega_item_id").order("data_consumo", { ascending: false })),
    fetchAll(() => supabase.from("compras_documentos_modulo").select("id,municipio_id,entidade,entidade_id,nome_arquivo,storage_path,mime_type,tamanho_bytes,enviado_por,status,created_at").eq("entidade", "ATA").eq("status", "DISPONIVEL").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("compras_atas_importacoes").select("id,municipio_id,documento_id,ata_id,modo,status,dados,itens,pendencias,source_json,source_file_name,criado_por,revisado_por,created_at,updated_at,revisado_em").order("updated_at", { ascending: false })),
    fetchAll(() => supabase.from("pedidos_estornos").select("id,pedido_id,status,justificativa,solicitado_em,decidido_em,observacao_decisao").order("solicitado_em", { ascending: false })),
    fetchAll(() => supabase.from("compras_listas_compra").select("id,numero_lista,request_id,orgao_solicitante_id,unidade_id,unidade_organizacional_id,local_entrega,data_prevista_entrega,resultado,created_at").order("created_at", { ascending: false })),
    fetchAll(() => supabase.from("vw_matrixia_atas_saude_itens").select("item_ata_id,saldo_armazenado_qtd,reservado_qtd,consumido_qtd_operacional,saldo_derivado_qtd,divergencia_qtd,reconciliacao_status")),
  ]);
  const [atas, fornecedores, orgaos, itens, pedidos, itensPedidos, atasOrgaos, historico, unidades, reservas, entregas, entregasItens, eventos, ocorrencias, consumos, documentos, importacoes, estornos, listasCompra, saldosCanonicos] = queries;
  return { atas: atas as Ata[], fornecedores: fornecedores as Fornecedor[], orgaos: orgaos as Orgao[], itens: itens as ItemAta[], pedidos: pedidos as Pedido[], itensPedidos: itensPedidos as ItemPedido[], atasOrgaos: atasOrgaos as AtaOrgao[], historico: historico as AtaHistorico[], unidades: unidades as Unidade[], reservas: reservas as Reserva[], entregas: entregas as Entrega[], entregasItens: entregasItens as EntregaItem[], eventos: eventos as PedidoEvento[], ocorrencias: ocorrencias as PedidoOcorrencia[], consumos: consumos as Consumo[], documentos: documentos as DocumentoModulo[], importacoes: importacoes as ImportacaoAta[], estornos: estornos as Estorno[], listasCompra: listasCompra as CompraListaPersistida[], saldosCanonicos: saldosCanonicos as SaldoItemCanonico[] };
}

export function formatDate(value: string | null | undefined) { if (!value) return "Não informado"; const date = new Date(`${value.slice(0, 10)}T00:00:00Z`); return Number.isNaN(date.getTime()) ? "Data inválida" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" }).format(date); }
export function formatMoney(value: number | null | undefined) { if (value === null || value === undefined) return "Não informado"; return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value)); }
export function formatNumber(value: number | null | undefined) { if (value === null || value === undefined) return "—"; return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(Number(value)); }
export function isExpiring(ata: Ata) { if (!ata.data_fim_vigencia) return false; const end = new Date(`${ata.data_fim_vigencia.slice(0, 10)}T00:00:00Z`).getTime(); return end >= Date.now() && end - Date.now() <= 1000 * 60 * 60 * 24 * 90; }
