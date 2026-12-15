// Assets stage 9 (15 Dec 2026): the insurance list as an A4 landscape PDF for the insurer, drawn in the
// browser like the other PSG PDFs: logo, date, every item with its replacement value, and the total.
import jsPDF from "jspdf";
import { drawPsgLogo, pdfSafe, type LogoAsset } from "@/lib/exports";
import { INSURANCE_COLUMNS } from "@/lib/assetCountCore";

export type InsuranceRow = { number: string; company: string; type: string; name: string; makeModel: string; serial: string; location: string; replacementValue: number | null };
const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
const W = [20, 18, 26, 58, 48, 34, 40, 33]; // mm, 277 across

export function buildInsurancePdf(rows: InsuranceRow[], total: number, title: string, logo?: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const L = 10, R = 287, B = 200;
  const head = () => {
    doc.setTextColor(20, 20, 25); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(title, L, 16);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(95, 95, 105);
    doc.text(`As at ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })} · ${rows.length} items · replacement values before VAT`, L, 22);
    if (logo) { const a = logo.w / logo.h; let lw = 36, lh = lw / a; if (lh > 16) { lh = 16; lw = lh * a; } drawPsgLogo(doc, logo, R - lw, 7, lw, lh); }
    let x = L; const y = 30;
    doc.setFillColor(11, 20, 70); doc.rect(L, y - 4.5, R - L, 6.5, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(8);
    INSURANCE_COLUMNS.forEach((c, i) => { if (c.key === "replacementValue") doc.text("Replacement value", x + W[i] - 1, y, { align: "right" }); else doc.text(c.label, x + 1, y); x += W[i]; });
    return y + 6;
  };
  let y = head();
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  for (const r of rows) {
    const cells = INSURANCE_COLUMNS.map((c, i) => (c.key === "replacementValue" ? "" : doc.splitTextToSize(String(r[c.key] ?? ""), W[i] - 2) as string[]));
    const h = Math.max(1, ...cells.map(c => (Array.isArray(c) ? c.length : 1))) * 3.6 + 1.6;
    if (y + h > B) { doc.addPage(); y = head(); doc.setFont("helvetica", "normal"); doc.setFontSize(8); }
    doc.setTextColor(20, 20, 25);
    let x = L;
    INSURANCE_COLUMNS.forEach((c, i) => {
      if (c.key !== "replacementValue") doc.text(cells[i] as string[], x + 1, y);
      else if (r.replacementValue != null) doc.text(gbp(r.replacementValue), x + W[i] - 1, y, { align: "right" });
      else { doc.setTextColor(170, 60, 60); doc.text("not set", x + W[i] - 1, y, { align: "right" }); doc.setTextColor(20, 20, 25); }
      x += W[i];
    });
    doc.setDrawColor(220, 220, 228); doc.setLineWidth(0.1); doc.line(L, y + h - 3.2, R, y + h - 3.2);
    y += h;
  }
  if (y + 8 > B) { doc.addPage(); y = head(); }
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(20, 20, 25);
  doc.text("Total replacement value", L + 1, y + 3); doc.text(gbp(total), R - 1, y + 3, { align: "right" });
  return doc;
}
