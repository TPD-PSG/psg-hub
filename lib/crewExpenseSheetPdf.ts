// Crew expenses stage 3 (6 Dec 2026): the expenses sheet for one job number, laid out like Crewing's
// "STAFF EXPENSES Sheet Template.xlsx": STAFF EXPENSES SHEET, PROJECT and
// PROJECT NUMBER, then a bordered block per person and shift (name in capitals and shift down the
// side; what the train, mileage and expenses were over their amounts; total and recharge total), and
// the recharge grand total at the bottom, under the navy PSG header strip the Hub's other PDFs have.
// Approved claims only.
import jsPDF from "jspdf";
import { addFooters, autoTable, drawHeaderBar, fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { expenseSheet } from "@/lib/crewExpenseSheet";

import { sheetFileName as fileName, type SheetGroup } from "@/lib/crewExpenseSheet";
export type { SheetGroup };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = (n: number) => (n ? gbp(n) : "£   -");

export async function downloadExpenseSheetPDF(g: SheetGroup, rechargePct: number) {
  (await expenseSheetDoc(g, rechargePct)).save(fileName(g, "pdf"));
}

/** The sheet as base64, to attach to an invoice email (12 Dec 2026). */
export async function expenseSheetPdfBase64(g: SheetGroup, rechargePct: number) {
  const doc = await expenseSheetDoc(g, rechargePct);
  return { name: fileName(g, "pdf"), pdf: doc.output("datauristring").replace(/^data:application\/pdf;[^,]*,/, "") };
}

async function expenseSheetDoc(g: SheetGroup, rechargePct: number) {
  const sheet = expenseSheet(g.items, rechargePct);
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const M = 10, W = 297;
  drawHeaderBar(doc, `Staff expenses${g.project ? ` · ${g.project}` : ""}`, logo);
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(0, 0, 0);
  doc.text("STAFF EXPENSES SHEET", W / 2, 32, { align: "center" });
  doc.setFontSize(11);
  doc.text("PROJECT", M, 44); doc.text((g.for ?? "").toUpperCase(), M + 45, 44);
  doc.text("PROJECT NUMBER", M, 51); doc.text(g.project ?? "", M + 45, 51);

  const line = { lineColor: [0, 0, 0] as [number, number, number], lineWidth: 0.3 };
  const mid = { valign: "middle" as const };
  const amt = (n: number) => ({ content: money(n), styles: { fontStyle: "bold" as const, ...mid } });
  const body: unknown[] = [];
  for (const r of sheet.rows) {
    body.push([
      { content: r.crew.toUpperCase(), rowSpan: 2, styles: { fontStyle: "bold", ...mid } },
      { content: r.shift, rowSpan: 2, styles: mid },
      { content: r.trainNote, styles: { fontSize: 9 } }, { content: r.mileageNote, styles: { fontSize: 9 } }, { content: r.otherNote, styles: { fontSize: 9 } },
      { content: money(r.total), rowSpan: 2, styles: { halign: "center", ...mid } },
      { content: money(r.recharge), rowSpan: 2, styles: { halign: "center", fontStyle: "bold", ...mid } },
    ]);
    body.push([amt(r.train), amt(r.mileage), amt(r.other)]);
  }
  autoTable(doc, {
    startY: 58,
    head: [["STAFF MEMBER", "SHIFT", "TRAIN", "MILEAGE", "EXPENSES", "TOTAL", "RECHARGE TOTAL"]],
    body: body as never,
    theme: "grid",
    styles: { fontSize: 10, cellPadding: 2, textColor: [0, 0, 0], ...line },
    headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: "bold", fontSize: 11, ...line },
    columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 34 }, 2: { cellWidth: 46 }, 3: { cellWidth: 52 }, 4: { cellWidth: 40 }, 5: { cellWidth: 28 }, 6: { cellWidth: 33 } },
    margin: { left: M, right: M },
  });
  // The recharge grand total, boxed under the last column
  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  const x = W - M - 33;
  doc.setLineWidth(0.5); doc.rect(x, y, 33, 10);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12);
  doc.text(gbp(sheet.totals.recharge), x + 16.5, y + 6.6, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(90, 90, 90);
  addFooters(doc);
  return doc;
}
