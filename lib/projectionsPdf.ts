// Finance › Projections (13 Dec 2026, extras): a version as a landscape A4 PDF — cash by month, the P&L,
// the balance sheet and the weekly cash grid (13 weeks a page). Pay in the staff plan is never in it.
import jsPDF from "jspdf";
import { pdfSafe } from "@/lib/exports";

export type PdfRow = { cells: (string | number | null)[]; bold?: boolean; heading?: boolean; rule?: boolean };
export type PdfTable = { title: string; note?: string; head: string[]; widths: number[]; rows: PdfRow[]; width?: number }; // width in mm (default: the page)
/** title / kind / contents (13 Dec 2026, quarterly reviews): the first page's heading, the header's kind and the contents line. */
export type ProjectionPdfData = { company: string; year: string; version: string; saved: string; summary: [string, string][]; tables: PdfTable[]; title?: string; kind?: string; contents?: string };

const W = 297, H = 210, L = 10, R = W - 10, TOP = 22, BOTTOM = H - 12;
const money = (n: number) => {
  const r = Math.round(n);
  if (r === 0) return "–";
  const s = Math.abs(r).toLocaleString("en-GB");
  return r < 0 ? `(${s})` : s;
};

export function buildProjectionPdf(d: ProjectionPdfData): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const font = (bold: boolean, size: number) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); };
  const ink = () => doc.setTextColor(20, 20, 25);
  const grey = () => doc.setTextColor(100, 100, 110);
  const header = () => {
    ink(); font(true, 9); doc.text(`${d.company} · ${d.year} · ${d.version}`, L, 10);
    grey(); font(false, 7.5); doc.text(`${d.kind ?? "Projection, saved"} ${d.saved} · figures in £, brackets are negative`, R, 10, { align: "right" });
    doc.setDrawColor(180, 180, 190); doc.setLineWidth(0.2); doc.line(L, 12.5, R, 12.5);
  };

  // first page: the summary
  header();
  ink(); font(true, 16); doc.text(`${d.company}: ${d.title ?? "projection"}`, L, 26);
  font(false, 10); grey(); doc.text(`${d.year} · ${d.version}`, L, 32);
  let y = 44;
  for (const [k, v] of d.summary) { font(false, 10); grey(); doc.text(k, L, y); ink(); font(true, 10); doc.text(v, L + 95, y); y += 7; }
  grey(); font(false, 8);
  doc.text(d.contents ?? "Contents: cash by month · P&L · balance sheet · weekly cash · actual so far · purchase tests · compared with the version before. Cash includes VAT where the line does; the P&L is without VAT, counted when paid.", L, y + 6);

  for (const t of d.tables) {
    const lineH = t.widths.length > 16 ? 3.6 : 4.4, size = t.widths.length > 16 ? 6.3 : 7.5;
    const TR = t.width ? Math.min(R, L + t.width) : R;
    const scale = (TR - L) / t.widths.reduce((a, b) => a + b, 0);
    const xs: number[] = []; let x = L;
    for (const w of t.widths) { xs.push(x); x += w * scale; }
    const colR = (i: number) => xs[i] + t.widths[i] * scale - 1;
    const drawHead = () => {
      doc.addPage(); header();
      ink(); font(true, 11); doc.text(t.title, L, 19);
      if (t.note) { grey(); font(false, 7); doc.text(t.note, R, 19, { align: "right" }); }
      y = TOP + 4;
      ink(); font(true, size);
      t.head.forEach((h, i) => (i === 0 ? doc.text(h, xs[i], y) : doc.text(h, colR(i), y, { align: "right" })));
      doc.setDrawColor(60, 60, 70); doc.setLineWidth(0.3); doc.line(L, y + 1.3, TR, y + 1.3);
      y += lineH + 0.6;
    };
    drawHead();
    for (const r of t.rows) {
      if (y > BOTTOM) drawHead();
      if (r.rule) { doc.setDrawColor(150, 150, 160); doc.setLineWidth(0.15); doc.line(L, y - lineH + 1.1, TR, y - lineH + 1.1); }
      if (r.heading) { ink(); font(true, size); doc.text(String(r.cells[0] ?? ""), xs[0], y); y += lineH; continue; }
      font(!!r.bold, size);
      r.cells.forEach((c, i) => {
        if (c == null || c === "") return;
        if (typeof c === "number") { if (c < 0) doc.setTextColor(170, 30, 30); else ink(); doc.text(money(c), colR(i), y, { align: "right" }); return; }
        ink();
        const maxW = t.widths[i] * scale - 1.5;
        const s = doc.splitTextToSize(c, maxW)[0] ?? "";
        if (i === 0) doc.text(s, xs[i], y); else doc.text(s, colR(i), y, { align: "right" });
      });
      y += lineH;
    }
  }
  // page numbers
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) { doc.setPage(p); grey(); font(false, 7); doc.text(`Page ${p} of ${n}`, R, H - 6, { align: "right" }); }
  return doc;
}
