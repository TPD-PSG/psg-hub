// Events stage 3.1: a day's run sheet as a PDF (made in the browser): time, what, where, who, then radio channels
// and site contacts.
import jsPDF from "jspdf";
import { fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { dayLabel, type Channel, type RunRow } from "@/lib/eventOnDayCore";

const W = 210, H = 297, M = 14;
export type RunSheetPdf = { event: string; day: string; status: string; notes: string | null; rows: RunRow[]; channels: Channel[]; site: { name: string; role: string | null; phone: string | null; radio: number | null }[] };

export async function buildRunSheetPdf(p: RunSheetPdf): Promise<jsPDF> {
  const logo = await fetchLogoAsset();
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const cols = [{ k: "time", w: 16 }, { k: "what", w: 74 }, { k: "where", w: 44 }, { k: "who", w: 48 }] as const;
  const header = () => {
    doc.setFillColor(197, 217, 241); doc.rect(0, 0, W, 18, "F");
    doc.setTextColor(20, 30, 60); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(`Run sheet: ${dayLabel(p.day)}`, M, 8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(`${p.event}${p.status === "draft" ? " · DRAFT" : ""}`, M, 13.5);
    if (logo) { try { const h = 10, w = (logo.w / logo.h) * h; doc.addImage(logo.dataUrl, "PNG", W - M - w, 4, w, h); } catch { /* no logo */ } }
    let x = M; doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(74, 82, 128);
    for (const c of cols) { doc.text(c.k.toUpperCase(), x, 25); x += c.w; }
    doc.setTextColor(0, 0, 0);
  };
  header();
  let y = 31;
  for (const r of p.rows) {
    doc.setFontSize(9.5);
    const cells = cols.map(c => doc.splitTextToSize(c.k === "what" && r.notes ? `${r.what}\n${r.notes}` : r[c.k] || "", c.w - 3) as string[]);
    const hgt = Math.max(...cells.map(l => l.length)) * 4.4 + 2;
    if (y + hgt > H - 16) { doc.addPage(); header(); y = 31; }
    doc.setDrawColor(213, 219, 240); doc.line(M, y - 4, W - M, y - 4);
    let x = M;
    cells.forEach((l, i) => { doc.setFont("helvetica", i === 0 ? "bold" : "normal"); doc.text(l, x, y); x += cols[i].w; });
    y += hgt;
  }
  const block = (title: string, lines: string[]) => {
    if (!lines.length) return;
    if (y + 10 + lines.length * 5 > H - 16) { doc.addPage(); header(); y = 31; }
    y += 4; doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.text(title, M, y); y += 5.5;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
    for (const l of lines) { doc.text(l, M, y); y += 4.8; }
  };
  if (p.notes) block("Notes", doc.splitTextToSize(p.notes, W - 2 * M) as string[]);
  block("Radio channels", p.channels.map(c => `Ch ${c.ch}  ${c.label}`));
  block("Site contacts", p.site.map(s => [s.role, s.name, s.phone, s.radio ? `Radio Ch ${s.radio}` : null].filter(Boolean).join(" · ")));
  const n = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90, 90, 100); doc.text(`Production Solutions Group · ${p.event} · printed ${new Date().toLocaleString("en-GB", { timeZone: "Europe/London" })}`, M, H - 8); doc.text(`Page ${i} of ${n}`, W - M, H - 8, { align: "right" }); }
  doc.setTextColor(0, 0, 0);
  return doc;
}
