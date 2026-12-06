// Marketing stage 2a (6 Dec 2026): the monthly marketing report (and the weekly summary, on the
// Reports tab) as an A4 PDF, made on the server so it can go with the email. Navy header bar in
// the PSG style; the figures as kept in the report.
import jsPDF from "jspdf";
import { autoTable, pdfSafe } from "@/lib/exports";
import { adCell, change, channelName, leadLine, salesLine, type ReportData } from "@/lib/marketingReportsCore";

const NAVY: [number, number, number] = [15, 23, 42];
const n = (x: number) => x.toLocaleString("en-GB");
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function buildReportPdf(d: ReportData): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const W = 210, L = 14;
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 26, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  doc.text(d.kind === "monthly" ? "Monthly marketing report" : "Weekly marketing summary", L, 12);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(`Production Solutions Group · ${d.label}`, L, 19);
  doc.setTextColor(20, 20, 20);
  let y = 34;

  doc.setFontSize(10);
  const t = d.totals;
  const lines = [
    `${t.posted} post${t.posted === 1 ? "" : "s"} went out${t.failed ? `, ${t.failed} failed` : ""}${t.waiting ? `, ${t.waiting} waiting to go` : ""}.`,
    t.hasMetrics ? `Reach ${n(t.now.reach)} (${change(t.now.reach, t.before.reach) || "no earlier figure"}) · engagement ${n(t.now.engagement)} (${change(t.now.engagement, t.before.engagement) || "no earlier figure"}) · clicks ${n(t.now.clicks)} (${change(t.now.clicks, t.before.clicks) || "no earlier figure"}).` : "Reach and engagement fill in once LinkedIn and Meta are connected.",
    ...(d.leads ? [leadLine(d.leads)] : []),
    ...(d.sales ? [salesLine(d.sales)] : []),
  ];
  for (const l of lines) { doc.text(doc.splitTextToSize(l, W - 2 * L), L, y); y += 6; }

  const fig = (now: number, before: number, has: boolean) => (has ? `${n(now)} ${change(now, before)}`.trim() : "—");
  autoTable(doc, {
    startY: y + 2, margin: { left: L, right: L }, theme: "grid",
    headStyles: { fillColor: NAVY, fontSize: 9 }, bodyStyles: { fontSize: 9 },
    head: [["Brand", "Posts", "Failed", "Reach", "Engagement", "Clicks", "Ad spend"]],
    body: d.brands.map(b => [b.name, String(b.posted), String(b.failed || ""), fig(b.now.reach, b.before.reach, b.hasMetrics), fig(b.now.engagement, b.before.engagement, b.hasMetrics), fig(b.now.clicks, b.before.clicks, b.hasMetrics), adCell(b)]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  const byChannel = new Map<string, number>();
  for (const b of d.brands) for (const [c, k] of Object.entries(b.byChannel)) byChannel.set(c, (byChannel.get(c) ?? 0) + k);
  if (byChannel.size) {
    autoTable(doc, {
      startY: y, margin: { left: L, right: L }, theme: "grid", headStyles: { fillColor: NAVY, fontSize: 9 }, bodyStyles: { fontSize: 9 },
      head: [["Channel", "Posts"]], body: [...byChannel].map(([c, k]) => [channelName(c), String(k)]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  const top = d.brands.flatMap(b => b.top.map(p => [day(p.day), b.name, channelName(p.channel), p.title]));
  if (top.length) {
    autoTable(doc, {
      startY: y, margin: { left: L, right: L }, theme: "grid", headStyles: { fillColor: NAVY, fontSize: 9 }, bodyStyles: { fontSize: 9 },
      head: [["Date", "Brand", "Channel", "What went out"]], body: top, columnStyles: { 3: { cellWidth: 90 } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  if (y > 260) { doc.addPage(); y = 20; }
  doc.setFontSize(8); doc.setTextColor(110, 110, 110);
  doc.text(doc.splitTextToSize(`Not in this report yet: ${d.notYet.join("; ")}.`, W - 2 * L), L, y);
  doc.text("PSG Hub · internal, not for sharing", L, 290);
  return doc;
}

export async function reportPdfBase64(d: ReportData): Promise<string> {
  return Buffer.from(buildReportPdf(d).output("arraybuffer")).toString("base64");
}
