// PDF real dos relatórios (jsPDF + autotable). Importado sob demanda para não pesar o bundle inicial.
// O PDF usa exatamente as linhas devolvidas pelo backend; nada é recalculado aqui.

import type { jsPDF } from "jspdf";
import { plainSpaces, type ExportModel } from "@/lib/relatorios";

/** A fonte padrão do jsPDF cobre Latin-1; qualquer outro caractere vira "?" para não corromper o texto. */
export function pdfSafe(value: string): string {
  return plainSpaces(value).replace(/[^\u0009\u000a\u000d\u0020-\u00ff]/g, "?");
}

type AutoTableFn = (doc: jsPDF, options: Record<string, unknown>) => void;
type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } };

const COLORS = { ink: [30, 62, 85] as const, muted: [105, 128, 142] as const, accent: [18, 110, 150] as const, band: [238, 248, 252] as const, warn: [168, 112, 19] as const };

export async function buildRelatorioPdf(model: ExportModel): Promise<jsPDF> {
  const [{ jsPDF: JsPdf }, tableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = ((tableModule as unknown as { autoTable?: AutoTableFn; default?: AutoTableFn }).autoTable ?? (tableModule as unknown as { default: AutoTableFn }).default) as AutoTableFn;
  const doc = new JsPdf({ orientation: "landscape", unit: "mm", format: "a4" }) as DocWithTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  doc.setProperties({ title: pdfSafe(`${model.titulo} - ${model.municipio}`), subject: "Relatório da Central de Fluxos de Compras e Execução", author: pdfSafe(model.geradoPor), creator: "MatrixIA" });

  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...COLORS.ink);
  doc.text(pdfSafe(model.titulo), margin, y); y += 6;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...COLORS.muted);
  doc.text(pdfSafe(`${model.municipio} · Central de Fluxos de Compras e Execução`), margin, y); y += 5;

  const meta: Array<[string, string]> = [["Gerado em", `${model.geradoEm} (horário de Brasília)`], ["Gerado por", model.geradoPor], ["Filtros", model.filtros], ["Linhas no relatório", String(model.totalLinhas)]];
  doc.setFontSize(8.5);
  meta.forEach(([label, value]) => {
    doc.setFont("helvetica", "bold"); doc.setTextColor(...COLORS.ink); doc.text(`${label}:`, margin, y);
    doc.setFont("helvetica", "normal"); doc.setTextColor(...COLORS.muted);
    const lines = doc.splitTextToSize(pdfSafe(value), contentWidth - 34) as string[];
    doc.text(lines, margin + 34, y); y += lines.length * 4;
  });

  model.avisos.forEach((aviso) => {
    doc.setFont("helvetica", "bold"); doc.setTextColor(...COLORS.warn); doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(pdfSafe(`Aviso: ${aviso}`), contentWidth) as string[];
    doc.text(lines, margin, y + 1); y += lines.length * 4 + 1;
  });

  doc.setFont("helvetica", "bold"); doc.setTextColor(...COLORS.ink); doc.setFontSize(8.5);
  doc.text("Como este relatório é calculado:", margin, y + 1); y += 5;
  doc.setFont("helvetica", "normal"); doc.setTextColor(...COLORS.muted);
  const calc = doc.splitTextToSize(pdfSafe(model.observacao), contentWidth) as string[];
  doc.text(calc, margin, y); y += calc.length * 3.8 + 3;

  if (model.resumoPdf.length) {
    autoTable(doc, {
      startY: y, margin: { left: margin, right: margin }, theme: "grid",
      head: [model.resumoPdf.map((item) => pdfSafe(item.rotulo))],
      body: [model.resumoPdf.map((item) => pdfSafe(item.valor))],
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, textColor: [...COLORS.ink], lineColor: [215, 228, 235], halign: "center" },
      headStyles: { fillColor: [...COLORS.band], textColor: [...COLORS.accent], fontStyle: "bold" },
    });
    y = (doc.lastAutoTable?.finalY ?? y) + 5;
  }

  const rightAligned = new Set(model.colunas.map((coluna, index) => (["moeda", "numero", "percentual"].includes(coluna.tipo) ? index : -1)).filter((index) => index >= 0));
  const columnStyles: Record<number, Record<string, unknown>> = {};
  rightAligned.forEach((index) => { columnStyles[index] = { halign: "right" }; });

  if (model.linhasPdf.length) {
    autoTable(doc, {
      startY: y, margin: { left: margin, right: margin, bottom: 14 }, theme: "striped", showHead: "everyPage", rowPageBreak: "avoid",
      head: [model.colunas.map((coluna) => pdfSafe(coluna.rotulo))],
      body: model.linhasPdf.map((linha) => linha.map((valor) => pdfSafe(valor || "-"))),
      styles: { font: "helvetica", fontSize: 7.2, cellPadding: 1.5, overflow: "linebreak", textColor: [...COLORS.ink], valign: "top" },
      headStyles: { fillColor: [...COLORS.accent], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247, 251, 253] },
      columnStyles,
    });
  } else {
    doc.setFont("helvetica", "italic"); doc.setFontSize(9); doc.setTextColor(...COLORS.muted);
    doc.text("Nenhum registro encontrado para os filtros informados.", margin, y + 4);
  }

  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(215, 228, 235); doc.line(margin, pageHeight - 10, pageWidth - margin, pageHeight - 10);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...COLORS.muted);
    doc.text(pdfSafe(`MatrixIA · ${model.titulo} · gerado em ${model.geradoEm} por ${model.geradoPor}`), margin, pageHeight - 6);
    doc.text(`Página ${page} de ${total}`, pageWidth - margin, pageHeight - 6, { align: "right" });
  }
  return doc;
}
