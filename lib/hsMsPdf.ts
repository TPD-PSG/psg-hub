// Group H&S stage 7 (11 Dec 2026): a method statement as an A4 PDF, made in the browser, in the group's
// look (light blue band, PSG logo): what it covers, the numbered sequence with who does each step, the
// RAs it follows, PPE, equipment and tickets, and the sign-off. Footer on every page.
import jsPDF from "jspdf";
import { autoTable, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { drawBandLogos, showLogoAsset } from "@/lib/hsPdfLogo";
import type { MsDetail } from "@/lib/hsShowMs";

const W = 210, H = 297, M = 12;
const BLUE: [number, number, number] = [31, 78, 160];
const dmy = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "");

/** `into`: draw it on new pages at the end of another document (the whole show pack). */
export async function buildMsPdf(d: MsDetail, show: string, into?: { doc: jsPDF; logo: LogoAsset; showLogo?: LogoAsset }): Promise<jsPDF> {
  const { ms } = d;
  const logo = into ? into.logo : await fetchLogoAsset();
  const showLogo = into ? into.showLogo ?? null : await showLogoAsset(d.showLogoUrl);
  const doc = into?.doc ?? pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  if (into) doc.addPage("a4", "portrait");
  const first = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  const header = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 18, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bolditalic"); doc.setFontSize(14); doc.text(show, M, 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text("Production Solutions Group", M, 14.5);
    drawBandLogos(doc, logo, showLogo, W - M, 2.5, 13, 40);
    doc.setTextColor(0, 0, 0);
  };
  header();
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("Method Statement", M, 27);
  doc.setTextColor(...BLUE); doc.setFontSize(16); doc.text(doc.splitTextToSize(`MS ${ms.number} ${ms.title}`, W - 2 * M) as string[], M, 35);
  doc.setTextColor(0, 0, 0);
  const linked = d.ras.filter(r => ms.raIds.includes(r.id)).map(r => `${r.short} ${r.title}`).join("; ");
  autoTable(doc, {
    startY: 41, theme: "grid", margin: { left: M, right: M, top: 24, bottom: 16 },
    body: [["Show", show], ["Activity", ms.title], ...(ms.summary ? [["Covers", ms.summary]] : []), ["Linked RAs", linked || "—"], ["PPE", ms.ppe ?? "—"], ["Equipment", ms.equipment ?? "—"], ["Tickets needed", ms.tickets ?? "—"]],
    styles: { fontSize: 9, cellPadding: 1.8, lineColor: [120, 120, 130], lineWidth: 0.2, textColor: [0, 0, 0] },
    columnStyles: { 0: { cellWidth: 34, fontStyle: "bold", fillColor: [237, 241, 249] } },
    didDrawPage: () => header(),
  });
  let y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60) + 6;
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Sequence", M, y);
  autoTable(doc, {
    startY: y + 2, theme: "grid", head: [["#", "Step", "What happens", "Who"]], rowPageBreak: "avoid", showHead: "everyPage",
    body: ms.steps.map((s, i) => [String(i + 1), s.title, s.detail, s.who]),
    margin: { left: M, right: M, top: 24, bottom: 16 },
    styles: { fontSize: 9, cellPadding: 1.8, valign: "top", lineColor: [120, 120, 130], lineWidth: 0.2, textColor: [0, 0, 0] },
    headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 38, fontStyle: "bold" }, 3: { cellWidth: 40 } },
    didDrawPage: () => header(),
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6;
  if (y > H - 50) { doc.addPage(); header(); y = 26; }
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Sign-off", M, y);
  autoTable(doc, {
    startY: y + 2, theme: "grid", head: [["", "Name", "Date"]],
    body: [["Written", ms.writtenName ?? "", dmy(ms.writtenAt)], ["Reviewed (competent person)", ms.reviewedName ?? "", dmy(ms.reviewedAt)], ["Countersigned (director)", ms.counterName ? `${ms.counterName} [signed in PSG Hub]` : "", dmy(ms.counterAt)]],
    margin: { left: M, right: M, top: 24, bottom: 16 },
    styles: { fontSize: 9, cellPadding: 2, minCellHeight: 8, lineColor: [120, 120, 130], lineWidth: 0.2, textColor: [0, 0, 0] },
    headStyles: { fillColor: [237, 241, 249], textColor: [0, 0, 0], fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 56, fontStyle: "bold" }, 2: { cellWidth: 30 } },
    didDrawPage: () => header(),
  });
  const last = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = first; i <= last; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100);
    doc.text(`Production Solutions Group · Exported from PSG Hub ${dmy(new Date())}`, M, H - 7);
    doc.text(`Page ${i - first + 1} of ${last - first + 1}`, W - M, H - 7, { align: "right" });
  }
  doc.setPage(last);
  doc.setTextColor(0, 0, 0);
  return doc;
}
