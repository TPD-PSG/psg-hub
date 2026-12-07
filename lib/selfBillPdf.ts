// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): a self-billed invoice as a portrait A4 PDF, made
// in the browser. It's the crew member's invoice (they're the supplier) that we wrote for them under
// the self-billing agreement, so it says so at the top, carries both VAT numbers, and if they're VAT-
// registered it carries HMRC's line that the VAT shown is their output tax.
import jsPDF from "jspdf";
import { addFooters, autoTable, pdfSafe } from "@/lib/exports";
import { selfBillFileName, type SelfBillDoc } from "@/lib/selfBillCore";

type Doc = jsPDF & { lastAutoTable: { finalY: number } };
const NAVY: [number, number, number] = [10, 25, 65];
const W = 210, M = 14;
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function buildSelfBillPDF(d: SelfBillDoc): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })) as Doc;
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 26, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.text("SELF-BILLED INVOICE", M, 16);
  doc.setFontSize(11); doc.text(d.reference, W - M, 12, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  if (d.payDay) doc.text(`Date and tax point: ${dayWords(d.payDay)}`, W - M, 18, { align: "right" });

  let y = 36;
  doc.setTextColor(...NAVY); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
  doc.text("FROM (SUPPLIER)", M, y); doc.text("TO (CUSTOMER)", W / 2 + 4, y);
  doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  const from = [d.from.name, d.from.email ?? "", d.from.vatNumber ? `VAT number: ${d.from.vatNumber}` : "Not VAT-registered"].filter(Boolean);
  const to = [d.to.name, ...d.to.address.split(/\r?\n/).filter(Boolean), d.to.vatNumber ? `VAT number: ${d.to.vatNumber}` : ""].filter(Boolean);
  doc.text(from, M, y + 6); doc.text(to, W / 2 + 4, y + 6);
  y += 8 + Math.max(from.length, to.length) * 4.6;
  if (d.company && d.company !== d.to.name) { doc.setFontSize(9); doc.setTextColor(80, 80, 80); doc.text(`For work for ${d.company}`, M, y); y += 6; }

  autoTable(doc, {
    startY: y, margin: { left: M, right: M },
    head: [["Description", "Qty", "Price", "VAT", "Amount"]],
    body: d.lines.map(l => [l.description, String(l.quantity), money(l.unitPrice), `${l.vatRate}%`, money(l.quantity * l.unitPrice)]),
    styles: { fontSize: 8.5, cellPadding: 1.8 },
    headStyles: { fillColor: NAVY, textColor: 255 },
    columnStyles: { 1: { halign: "right", cellWidth: 12 }, 2: { halign: "right", cellWidth: 24 }, 3: { halign: "right", cellWidth: 14 }, 4: { halign: "right", cellWidth: 26 } },
  });
  y = doc.lastAutoTable.finalY + 6;
  doc.setFontSize(10);
  for (const [k, v, bold] of [["Net", money(d.net), false], ["VAT", money(d.vat), false], ["Total", money(d.total), true]] as const) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.text(k, W - M - 40, y); doc.text(v, W - M, y, { align: "right" }); y += 5.5;
  }
  y += 4;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(60, 60, 60);
  const notes = [
    `This is a self-billed invoice, made by ${d.to.name} on behalf of ${d.from.name} under the self-billing agreement between them. ${d.from.name} agrees not to issue their own invoice for this work.`,
    d.vat > 0 ? "The VAT shown is your output tax due to HMRC." : "No VAT is charged: the supplier has told us they aren't VAT-registered. Tell us straight away if that changes.",
    d.paid ? "Paid." : d.payDay ? `Paid by bank transfer on ${dayWords(d.payDay)}.` : "",
  ].filter(Boolean);
  for (const n of notes) { const t = doc.splitTextToSize(n, W - 2 * M) as string[]; if (y + t.length * 4 > 285) { doc.addPage(); y = 20; } doc.text(t, M, y); y += t.length * 4 + 2; }
  addFooters(doc, false);
  return doc;
}

export function downloadSelfBill(d: SelfBillDoc) {
  buildSelfBillPDF(d).save(selfBillFileName(d));
}
