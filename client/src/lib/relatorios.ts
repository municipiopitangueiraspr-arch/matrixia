// Tipos e funções puras da Central de Relatórios.
// O cálculo de cada relatório vive no banco (compras_relatorio). Aqui só existem: tipos do envelope,
// formatação por tipo de coluna, montagem dos argumentos da RPC e do modelo de exportação (CSV/PDF).
// Nenhuma fórmula de saldo, execução ou risco é recalculada no navegador.

import { pedidoEstadoLabel } from "@/lib/procurementStates";

export type RelatorioFiltro = "periodo" | "ata" | "orgao";
export type ColunaTipo = "texto" | "numero" | "moeda" | "percentual" | "data" | "datahora" | "estado" | "booleano";

export type RelatorioMeta = { id: string; titulo: string; grupo: string; descricao: string; filtros: RelatorioFiltro[] };
export type RelatorioCatalogo = { relatorios: RelatorioMeta[]; favoritos: string[] };
export type RelatorioColuna = { chave: string; rotulo: string; tipo: ColunaTipo };
export type RelatorioResumoItem = { chave: string; rotulo: string; valor: number | string | boolean | null; tipo: ColunaTipo };
export type RelatorioLinha = Record<string, unknown>;
export type RelatorioResultado = {
  relatorio: string;
  titulo: string;
  descricao: string;
  grupo: string;
  colunas: RelatorioColuna[];
  linhas: RelatorioLinha[];
  total_linhas: number;
  resumo: RelatorioResumoItem[];
  observacao_calculo: string | null;
  filtros_suportados: RelatorioFiltro[];
  filtros: { periodo_inicio: string | null; periodo_fim: string | null; ata_id: number | null; orgao_id: number | null };
  limite_aplicado: number;
  truncado: boolean;
  gerado_em: string;
  gerado_por: { id: number | null; nome: string | null };
  municipio: { id: string; nome: string | null };
};
export type FavoritoResultado = { relatorio_id: string; favorito: boolean; favoritos: string[] };
export type RelatorioAuditFormato = "CSV" | "PDF";
export type RelatorioAuditStatusFinal = "CONCLUIDA" | "FALHOU";

/** Payload de início com somente metadados permitidos; nunca serializa linhas, resumo ou valores exportados. */
export function buildExportAuditStartArgs(
  result: RelatorioResultado,
  formato: RelatorioAuditFormato,
  requestId: string,
) {
  return {
    p_tipo_relatorio: result.relatorio,
    p_formato: formato,
    p_periodo_inicio: result.filtros.periodo_inicio,
    p_periodo_fim: result.filtros.periodo_fim,
    p_filtros: {
      ata_id: result.filtros.ata_id,
      orgao_id: result.filtros.orgao_id,
      limite_aplicado: result.limite_aplicado,
      truncado: result.truncado,
    },
    p_quantidade_registros: result.linhas.length,
    p_correlacao_id: requestId,
    p_request_id: requestId,
  };
}

/** Filtros escolhidos na tela (strings vazias = sem filtro). */
export type RelatorioFiltrosForm = { periodoInicio: string; periodoFim: string; ataId: string; orgaoId: string };
export const FILTROS_VAZIOS: RelatorioFiltrosForm = { periodoInicio: "", periodoFim: "", ataId: "", orgaoId: "" };
export const LIMITE_PADRAO_RELATORIO = 2000;

const TIME_ZONE = "America/Sao_Paulo";
const NBSP = /\u00a0|\u202f/g;

// --------------------------------------------------------------------------------------------
// Rótulos de códigos (apresentação apenas; os códigos continuam sendo os do banco)
// --------------------------------------------------------------------------------------------
const CODE_LABELS: Record<string, string> = {
  VENCIDA: "Vencida", ATIVA: "Ativa", PROXIMA: "Próxima do vencimento", ENCERRADA: "Encerrada", CANCELADA: "Cancelada", RASCUNHO: "Rascunho",
  ATE_30_DIAS: "Até 30 dias", ATE_90_DIAS: "31 a 90 dias", ACIMA_90_DIAS: "Acima de 90 dias",
  CRITICO: "Crítico", ALTO: "Alto", MEDIO: "Médio", BAIXO: "Baixo",
  CRITICA: "Crítica", ALTA: "Alta", NORMAL: "Normal", BAIXA: "Baixa",
  NA_FILA: "Na fila", APROVADO: "Aprovado", REJEITADO: "Rejeitado", DEVOLVIDO: "Devolvido",
  PENDENTE_VALIDACAO: "Pendente de validação", INCONSISTENTE: "Inconsistente", CANDIDATO_RECONCILIADO: "Conciliado",
  ESGOTADO: "Esgotado", ESGOTA_ANTES_DO_FIM: "Esgota antes do fim da vigência", SUFICIENTE: "Suficiente",
  DISPONIVEL: "Disponível", SUSPENSO: "Suspenso", FORA_LINHA: "Fora de linha",
  SALDO: "Saldo", OCORRENCIA: "Ocorrência", PEDIDO: "Pedido", ATA: "Ata",
  RESOLVIDA: "Resolvida", ABERTA: "Aberta", EM_TRATAMENTO: "Em tratamento",
  APLICADO: "Aplicado", PRAZO: "Prazo", VALOR: "Valor", AMBOS: "Prazo e valor",
  CONSUMO_CONCILIADO: "Consumo conciliado", DEVOLUCAO_ACEITA: "Devolução aceita", DEVOLUCAO_CONTESTADA: "Devolução contestada",
  ENTREGA_REGISTRADA: "Entrega registrada", OCORRENCIA_REGISTRADA: "Ocorrência registrada", OCORRENCIA_RESOLVIDA: "Ocorrência resolvida",
  PEDIDO_DEVOLVIDO_AJUSTE: "Pedido devolvido para ajuste", PEDIDO_ENVIADO_APROVACAO: "Pedido enviado para aprovação",
  PEDIDO_ITENS_AJUSTADOS: "Itens do pedido ajustados", PEDIDO_ITENS_SUBSTITUIDOS: "Itens do pedido substituídos",
  PEDIDO_RASCUNHO_CRIADO: "Rascunho de pedido criado", SALDO_RESERVADO: "Saldo reservado", STATUS_ALTERADO: "Status alterado",
  AJUSTE_SALDO: "Ajuste de saldo", ADITIVO_CRIADO: "Aditivo criado", ADITIVO_APLICADO: "Aditivo aplicado", ADITIVO_CANCELADO: "Aditivo cancelado",
};

/** Rótulo legível para códigos do banco. Valores desconhecidos de uma palavra (siglas, unidades) não são alterados. */
export function codeLabel(value: string): string {
  const known = CODE_LABELS[value];
  if (known) return known;
  if (/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(value)) {
    const text = value.replaceAll("_", " ").toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  return value;
}

export type CodeTone = "ok" | "warning" | "danger";
const CODE_TONES: Record<string, CodeTone> = {
  CRITICO: "danger", CRITICA: "danger", VENCIDA: "danger", INCONSISTENTE: "danger", REJEITADO: "danger", ESGOTADO: "danger",
  ALTO: "warning", ALTA: "warning", MEDIO: "warning", ATE_30_DIAS: "warning", ATE_90_DIAS: "warning", ESGOTA_ANTES_DO_FIM: "warning",
  PENDENTE_VALIDACAO: "warning", NA_FILA: "warning", DEVOLVIDO: "warning", PROXIMA: "warning",
  APROVADO: "ok", SUFICIENTE: "ok", ATIVA: "ok", APLICADO: "ok", CANDIDATO_RECONCILIADO: "ok", RESOLVIDA: "ok",
};
/** Tom visual de um código conhecido (exato). Valores livres, siglas e unidades não recebem destaque. */
export function codeTone(value: unknown): CodeTone | null {
  return typeof value === "string" ? CODE_TONES[value] ?? null : null;
}

// --------------------------------------------------------------------------------------------
// Formatação de células
// --------------------------------------------------------------------------------------------
const moneyFormat = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** "2026-02-14" ou "2026-02-14T00:00:00..." -> "14/02/2026" (sem converter fuso, pois é data de calendário). */
export function formatDateOnly(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Instante ISO (timestamptz) -> "29/11/2026 11:22" no fuso de Brasília. */
export function formatDateTime(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = Object.fromEntries(dateTimeFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Data de calendário (YYYY-MM-DD) de um instante ISO, no fuso de Brasília (para nomes de arquivo). */
export function isoToLocalDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Texto exibido na tela e no PDF. Vazio quando não há valor (a tela mostra "—"). */
export function formatCell(value: unknown, tipo: ColunaTipo): string {
  if (value === null || value === undefined || value === "") return "";
  switch (tipo) {
    case "moeda": { const n = toNumber(value); return n === null ? String(value) : moneyFormat.format(n); }
    case "numero": { const n = toNumber(value); return n === null ? String(value) : numberFormat.format(n); }
    case "percentual": { const n = toNumber(value); return n === null ? String(value) : `${percentFormat.format(n)}%`; }
    case "data": return formatDateOnly(value);
    case "datahora": return formatDateTime(value);
    case "booleano": return value === true || value === "true" ? "Sim" : "Não";
    case "estado": return pedidoEstadoLabel(String(value));
    default: return codeLabel(String(value));
  }
}

/** Valor para planilha: números em formato decimal brasileiro (vírgula) sem separador de milhar, para continuarem numéricos. */
export function formatCellForCsv(value: unknown, tipo: ColunaTipo): string {
  if (value === null || value === undefined || value === "") return "";
  const n = toNumber(value);
  switch (tipo) {
    case "moeda": return n === null ? String(value) : n.toFixed(2).replace(".", ",");
    case "percentual": return n === null ? String(value) : n.toFixed(2).replace(".", ",");
    case "numero": return n === null ? String(value) : String(Number(n.toFixed(4))).replace(".", ",");
    default: return formatCell(value, tipo);
  }
}

export function summaryValue(item: RelatorioResumoItem): string {
  return formatCell(item.valor, item.tipo) || "—";
}

// --------------------------------------------------------------------------------------------
// Filtros e argumentos da RPC
// --------------------------------------------------------------------------------------------
export function validateFiltros(filtros: RelatorioFiltrosForm): string | null {
  if (filtros.periodoInicio && filtros.periodoFim && filtros.periodoInicio > filtros.periodoFim) return "A data inicial deve ser anterior ou igual à data final.";
  return null;
}

export function buildRelatorioArgs(relatorio: string, filtros: RelatorioFiltrosForm, suportados?: RelatorioFiltro[], limite = LIMITE_PADRAO_RELATORIO) {
  const permite = (filtro: RelatorioFiltro) => !suportados || suportados.includes(filtro);
  const ata = Number(filtros.ataId);
  const orgao = Number(filtros.orgaoId);
  return {
    p_relatorio: relatorio,
    p_periodo_inicio: permite("periodo") && filtros.periodoInicio ? filtros.periodoInicio : null,
    p_periodo_fim: permite("periodo") && filtros.periodoFim ? filtros.periodoFim : null,
    p_ata_id: permite("ata") && filtros.ataId && Number.isInteger(ata) && ata > 0 ? ata : null,
    p_orgao_id: permite("orgao") && filtros.orgaoId && Number.isInteger(orgao) && orgao > 0 ? orgao : null,
    p_limite: limite,
  };
}

export type FilterLookup = { ata?: string | null; orgao?: string | null };

/** Descrição textual dos filtros efetivamente aplicados (somente os que o relatório suporta). */
export function describeFilters(result: Pick<RelatorioResultado, "filtros" | "filtros_suportados">, lookup: FilterLookup = {}): string[] {
  const parts: string[] = [];
  const { periodo_inicio: inicio, periodo_fim: fim, ata_id: ata, orgao_id: orgao } = result.filtros;
  if (result.filtros_suportados.includes("periodo")) {
    if (inicio && fim) parts.push(`Período: ${formatDateOnly(inicio)} a ${formatDateOnly(fim)}`);
    else if (inicio) parts.push(`Período: a partir de ${formatDateOnly(inicio)}`);
    else if (fim) parts.push(`Período: até ${formatDateOnly(fim)}`);
  }
  if (result.filtros_suportados.includes("ata") && ata) parts.push(`Ata: ${lookup.ata || `#${ata}`}`);
  if (result.filtros_suportados.includes("orgao") && orgao) parts.push(`Órgão: ${lookup.orgao || `#${orgao}`}`);
  return parts;
}

// --------------------------------------------------------------------------------------------
// Modelo de exportação (CSV e PDF usam exatamente as linhas devolvidas pelo backend)
// --------------------------------------------------------------------------------------------
export type ExportModel = {
  relatorio: string;
  titulo: string;
  municipio: string;
  geradoEm: string;
  geradoEmIso: string;
  geradoPor: string;
  filtros: string;
  observacao: string;
  avisos: string[];
  totalLinhas: number;
  colunas: Array<{ rotulo: string; rotuloCsv: string; tipo: ColunaTipo }>;
  /** Linhas formatadas para leitura humana (tela e PDF). */
  linhasPdf: string[][];
  /** Linhas em formato de planilha (números sem separador de milhar). */
  linhasCsv: string[][];
  resumoPdf: Array<{ rotulo: string; valor: string }>;
  resumoCsv: Array<{ rotulo: string; valor: string }>;
};

function csvHeaderLabel(rotulo: string, tipo: ColunaTipo): string {
  if (tipo === "moeda" && !rotulo.includes("R$")) return `${rotulo} (R$)`;
  if (tipo === "percentual" && !rotulo.includes("%")) return `${rotulo} (%)`;
  return rotulo;
}

export function buildExportModel(result: RelatorioResultado, lookup: FilterLookup = {}): ExportModel {
  const filtros = describeFilters(result, lookup);
  const avisos: string[] = [];
  if (result.truncado) avisos.push(`Relatório truncado: exibidas e exportadas apenas as primeiras ${result.total_linhas} linhas (limite de ${result.limite_aplicado}). Refine os filtros para obter o conjunto completo.`);
  return {
    relatorio: result.relatorio,
    titulo: result.titulo,
    municipio: result.municipio?.nome || "Município",
    geradoEm: formatDateTime(result.gerado_em),
    geradoEmIso: result.gerado_em,
    geradoPor: result.gerado_por?.nome || (result.gerado_por?.id ? `Usuário #${result.gerado_por.id}` : "Usuário não identificado"),
    filtros: filtros.length ? filtros.join(" | ") : "Sem filtros adicionais (todo o escopo autorizado ao usuário)",
    observacao: result.observacao_calculo || "Sem observação de cálculo registrada para este relatório.",
    avisos,
    totalLinhas: result.linhas.length,
    colunas: result.colunas.map((coluna) => ({ rotulo: coluna.rotulo, rotuloCsv: csvHeaderLabel(coluna.rotulo, coluna.tipo), tipo: coluna.tipo })),
    linhasPdf: result.linhas.map((linha) => result.colunas.map((coluna) => formatCell(linha[coluna.chave], coluna.tipo))),
    linhasCsv: result.linhas.map((linha) => result.colunas.map((coluna) => formatCellForCsv(linha[coluna.chave], coluna.tipo))),
    resumoPdf: result.resumo.map((item) => ({ rotulo: item.rotulo, valor: summaryValue(item) })),
    resumoCsv: result.resumo.map((item) => ({ rotulo: item.rotulo, valor: formatCellForCsv(item.valor, item.tipo) })),
  };
}

// --------------------------------------------------------------------------------------------
// CSV
// --------------------------------------------------------------------------------------------
const CSV_DELIMITER = ";";
const FORMULA_START = /^[=+\-@\t\r]/;

/** Neutraliza injeção de fórmula em planilhas (OWASP CSV Injection): prefixa apóstrofo em texto iniciado por = + - @ TAB CR. */
export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

export function csvCell(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function csvLine(cells: string[]) {
  return cells.map(csvCell).join(CSV_DELIMITER);
}

const TEXT_TYPES: ReadonlySet<ColunaTipo> = new Set<ColunaTipo>(["texto", "estado"]);

/** Conteúdo do CSV (sem BOM; o download acrescenta o BOM UTF-8 para o Excel). Separador ';' e fim de linha CRLF. */
export function buildCsv(model: ExportModel): string {
  const safe = (value: string) => neutralizeFormula(value);
  const lines: string[] = [
    csvLine(["Relatório", safe(model.titulo)]),
    csvLine(["Município", safe(model.municipio)]),
    csvLine(["Gerado em (horário de Brasília)", model.geradoEm]),
    csvLine(["Gerado por", safe(model.geradoPor)]),
    csvLine(["Filtros", safe(model.filtros)]),
    csvLine(["Linhas exportadas", String(model.totalLinhas)]),
    ...model.avisos.map((aviso) => csvLine(["Aviso", safe(aviso)])),
    csvLine(["Como é calculado", safe(model.observacao)]),
    "",
  ];
  if (model.resumoCsv.length) {
    lines.push(csvLine(["Resumo", "Valor"]));
    model.resumoCsv.forEach((item) => lines.push(csvLine([safe(item.rotulo), item.valor])));
    lines.push("");
  }
  lines.push(csvLine(model.colunas.map((coluna) => safe(coluna.rotuloCsv))));
  model.linhasCsv.forEach((linha) => lines.push(csvLine(linha.map((valor, index) => (TEXT_TYPES.has(model.colunas[index]?.tipo) ? safe(valor) : valor)))));
  return lines.join("\r\n") + "\r\n";
}

export function exportFileName(model: Pick<ExportModel, "relatorio" | "geradoEmIso">, extension: "csv" | "pdf"): string {
  const slug = model.relatorio.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "relatorio";
  return `matrixia-relatorio-${slug}-${isoToLocalDate(model.geradoEmIso)}.${extension}`;
}

// --------------------------------------------------------------------------------------------
// Catálogo
// --------------------------------------------------------------------------------------------
export type RelatorioGrupo = { nome: string; relatorios: RelatorioMeta[] };

/** A Central não exibe relatórios de aditivos; o catálogo e os dados backend permanecem preservados. */
export function filterAditivoReports(relatorios: RelatorioMeta[]): RelatorioMeta[] {
  return relatorios.filter((relatorio) => !/aditiv/i.test(`${relatorio.id} ${relatorio.titulo}`));
}

export function groupRelatorios(relatorios: RelatorioMeta[]): RelatorioGrupo[] {
  const grupos: RelatorioGrupo[] = [];
  relatorios.forEach((relatorio) => {
    let grupo = grupos.find((item) => item.nome === relatorio.grupo);
    if (!grupo) { grupo = { nome: relatorio.grupo, relatorios: [] }; grupos.push(grupo); }
    grupo.relatorios.push(relatorio);
  });
  return grupos;
}

/** Remove NBSP/NNBSP do Intl para comparações e exportações em texto simples. */
export function plainSpaces(value: string) {
  return value.replace(NBSP, " ");
}
