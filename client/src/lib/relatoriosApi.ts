import { callAtaRpc } from "@/lib/atasOperations";
import { buildRelatorioArgs, type FavoritoResultado, type RelatorioCatalogo, type RelatorioFiltro, type RelatorioFiltrosForm, type RelatorioResultado } from "@/lib/relatorios";

export function loadRelatoriosCatalogo() {
  return callAtaRpc<RelatorioCatalogo>("compras_relatorios_catalogo");
}

export function alternarRelatorioFavorito(relatorioId: string) {
  return callAtaRpc<FavoritoResultado>("compras_alternar_relatorio_favorito", { p_relatorio_id: relatorioId });
}

export function gerarRelatorio(relatorioId: string, filtros: RelatorioFiltrosForm, suportados?: RelatorioFiltro[]) {
  return callAtaRpc<RelatorioResultado>("compras_relatorio", buildRelatorioArgs(relatorioId, filtros, suportados));
}
