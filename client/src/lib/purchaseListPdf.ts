import type { jsPDF } from "jspdf";
import { pdfSafe } from "@/lib/relatoriosPdf";

type AutoTableFn = (doc: jsPDF, options: Record<string, unknown>) => void;
type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } };

export type PurchaseListPdfOrder = {
  id: number;
  ataId: number;
  numero: string;
};

export type PurchaseListPdfItem = {
  itemAtaId: number;
  ataId: number;
  quantidade: number;
  descricao: string;
  itemNumero: string;
  unidade: string;
  valorUnitario: number;
  fornecedor: string;
  numeroAta: string;
};

export type PurchaseListPdfInput = {
  lista: string;
  orgao: string;
  unidade: string;
  pedidos: PurchaseListPdfOrder[];
  itens: PurchaseListPdfItem[];
};

async function createPdf() {
  const [{ jsPDF: JsPdf }, tableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = ((tableModule as unknown as { autoTable?: AutoTableFn; default?: AutoTableFn }).autoTable ??
    (tableModule as unknown as { default: AutoTableFn }).default) as AutoTableFn;
  return { doc: new JsPdf({ orientation: "portrait", unit: "mm", format: "a4" }) as DocWithTable, autoTable };
}

function safeFilename(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "pedido";
}

function drawHeading(doc: DocWithTable, input: PurchaseListPdfInput, order: PurchaseListPdfOrder, supplier: string) {
  const margin = 14;
  doc.setProperties({
    title: pdfSafe(`Pedido ${order.numero} - Ata ${input.itens.find(item => item.ataId === order.ataId)?.numeroAta ?? ""}`),
    subject: pdfSafe(`Lista de compra ${input.lista}`),
    creator: "MatrixIA",
  });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(30, 62, 85);
  doc.text("PEDIDO DE COMPRA", margin, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(105, 128, 142);
  doc.text(`Lista ${input.lista} · Pedido ${order.numero}`, margin, 25);
  doc.text(`Ata ${input.itens.find(item => item.ataId === order.ataId)?.numeroAta ?? ""}`, margin, 31);
  doc.text(`Fornecedor: ${supplier || "Não informado"}`, margin, 37);
  doc.text(`Órgão: ${input.orgao || "Não informado"}`, margin, 43);
  doc.text(`Unidade: ${input.unidade || "Não informada"}`, margin, 49);
  return margin;
}

function drawItemsTable(doc: DocWithTable, autoTable: AutoTableFn, rows: PurchaseListPdfItem[], startY: number) {
  const total = rows.reduce((sum, row) => sum + row.quantidade * row.valorUnitario, 0);
  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 18 },
    theme: "striped",
    head: [["Item", "Descrição", "Unid.", "Qtd.", "Valor un.", "Total"]],
    body: rows.map(row => [
      pdfSafe(row.itemNumero),
      pdfSafe(row.descricao),
      pdfSafe(row.unidade),
      String(row.quantidade),
      new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(row.valorUnitario),
      new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(row.quantidade * row.valorUnitario),
    ]),
    foot: [["", "", "", "", "TOTAL", new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(total)]],
    styles: { font: "helvetica", fontSize: 8, cellPadding: 2, overflow: "linebreak", textColor: [30, 62, 85], valign: "top" },
    headStyles: { fillColor: [18, 110, 150], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [238, 248, 252], textColor: [30, 62, 85], fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 14 }, 2: { cellWidth: 16 }, 3: { cellWidth: 16, halign: "right" }, 4: { cellWidth: 25, halign: "right" }, 5: { cellWidth: 25, halign: "right" } },
  });
}

export async function downloadPurchaseOrderPdfs(input: PurchaseListPdfInput) {
  const groups = input.pedidos.map(order => ({
    order,
    items: input.itens.filter(item => item.ataId === order.ataId),
  }));
  for (const { order, items } of groups) {
    if (!items.length) continue;
    const { doc, autoTable } = await createPdf();
    const supplier = items[0].fornecedor;
    const margin = drawHeading(doc, input, order, supplier);
    drawItemsTable(doc, autoTable, items, 57);
    doc.save(`${safeFilename(order.numero)}-ata-${safeFilename(items[0].numeroAta)}.pdf`);
    void margin;
  }
}

export async function downloadUnifiedPurchaseListPdf(input: PurchaseListPdfInput) {
  const { doc, autoTable } = await createPdf();
  const margin = 14;
  doc.setProperties({ title: pdfSafe(`Lista de compra ${input.lista}`), creator: "MatrixIA" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(30, 62, 85);
  doc.text("LISTA DE COMPRA", margin, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(105, 128, 142);
  doc.text(`Lista ${input.lista} · Órgão: ${input.orgao || "Não informado"}`, margin, 25);
  doc.text(`Unidade: ${input.unidade || "Não informada"}`, margin, 31);
  let y = 41;
  for (const order of input.pedidos) {
    const rows = input.itens.filter(item => item.ataId === order.ataId);
    if (!rows.length) continue;
    if (y > 235) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(18, 110, 150);
    doc.text(pdfSafe(`Pedido ${order.numero} · Ata ${rows[0].numeroAta} · ${rows[0].fornecedor || "Fornecedor não informado"}`), margin, y);
    y += 5;
    drawItemsTable(doc, autoTable, rows, y);
    y = (doc.lastAutoTable?.finalY ?? y) + 9;
  }
  doc.save(`${safeFilename(input.lista)}-unificado.pdf`);
}
