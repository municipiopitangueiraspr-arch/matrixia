import { callAtaRpc, callAtaRpcWithSameArgsRetry } from "@/lib/atasOperations";
import { buildExportAuditStartArgs, buildRelatorioArgs, type FavoritoResultado, type RelatorioAuditFormato, type RelatorioAuditStatusFinal, type RelatorioCatalogo, type RelatorioFiltro, type RelatorioFiltrosForm, type RelatorioResultado } from "@/lib/relatorios";

export function loadRelatoriosCatalogo() {
  return callAtaRpc<RelatorioCatalogo>("compras_relatorios_catalogo");
}

export function alternarRelatorioFavorito(relatorioId: string) {
  return callAtaRpc<FavoritoResultado>("compras_alternar_relatorio_favorito", { p_relatorio_id: relatorioId });
}

export function gerarRelatorio(relatorioId: string, filtros: RelatorioFiltrosForm, suportados?: RelatorioFiltro[], page = 1) {
  return callAtaRpc<RelatorioResultado>(
    "compras_relatorio_pagina",
    {
      ...buildRelatorioArgs(relatorioId, filtros, suportados, 100),
      p_offset: Math.max(0, page - 1) * 100,
      p_limite: 100,
    },
  );
}

export function iniciarExportacaoAuditada(result: RelatorioResultado, formato: RelatorioAuditFormato, requestId: string) {
  return callAtaRpcWithSameArgsRetry<string>(
    "compras_iniciar_exportacao_auditada",
    buildExportAuditStartArgs(result, formato, requestId),
  );
}

export function finalizarExportacaoAuditada(requestId: string, status: RelatorioAuditStatusFinal) {
  return callAtaRpcWithSameArgsRetry<string>("compras_finalizar_exportacao_auditada", {
    p_request_id: requestId,
    p_status: status,
  });
}
