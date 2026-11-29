// Download de arquivos gerados no navegador (CSV/PDF). Mantido fora de relatorios.ts para que as funções puras não dependam do DOM.
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV em UTF-8 com BOM (necessário para o Excel abrir acentos corretamente). */
export function downloadCsvText(filename: string, content: string) {
  downloadBlob(filename, new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }));
}
