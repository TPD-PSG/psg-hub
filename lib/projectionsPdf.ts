// Finance › Projections (13 Dec 2026, extras): a version as a landscape A4 PDF — cash by month, the P&L,
// the balance sheet and the weekly cash grid (13 weeks a page). Pay in the staff plan is never in it.
import jsPDF from "jspdf";
import { pdfSafe } from "@/lib/exports";
import { PSG_BRAND, type PdfBrand } from "@/lib/projectionsBrandCore";

export type PdfRow = { cells: (string | number | null)[]; bold?: boolean; heading?: boolean; rule?: boolean };
/** brand (14 Dec 2026): a table's pages in another company's look (the group pack's comment pages); company:
 *  the name in their band instead of the report's. */
export type PdfTable = { title: string; note?: string; head: string[]; widths: number[]; rows: PdfRow[]; width?: number; brand?: PdfBrand; company?: string }; // width in mm (default: the page)
/** title / kind / contents (13 Dec 2026, quarterly reviews): the first page's heading, the header's kind and the contents line. */
/** brand (14 Dec 2026): the company's look — a coloured band with its logo on each page, headings and table
 *  heads in its colours (lib/projectionsBrand.ts picks it); without one, PSG's colours and no logo. */
export type ProjectionPdfData = { company: string; year: string; version: string; saved: string; summary: [string, string][]; tables: PdfTable[]; title?: string; kind?: string; contents?: string; brand?: PdfBrand };

const W = 297, H = 210, L = 10, R = W - 10, BAND = 16, TOP = 30, BOTTOM = H - 13;
const money = (n: number) => {
  const r = Math.round(n);
  if (r === 0) return "–";
  const s = Math.abs(r).toLocaleString("en-GB");
  return r < 0 ? `(${s})` : s;
};

export function buildProjectionPdf(d: ProjectionPdfData): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const font = (bold: boolean, size: number) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); };
  const base = d.brand ?? { ...PSG_BRAND, logo: null };
  let b = base, company = d.company;
  const pageBrand: PdfBrand[] = []; // each page's look, for its footer
  const logoAlias = new Map<string, string>();
  const ink = () => doc.setTextColor(20, 20, 25);
  const grey = () => doc.setTextColor(100, 100, 110);
  const brandInk = () => doc.setTextColor(...b.ink);
  // the band: the logo on a white ground at the left, what this is beside it, when at the right
  const header = () => {
    pageBrand[doc.getNumberOfPages()] = b;
    doc.setFillColor(...b.band); doc.rect(0, 0, W, BAND, "F");
    doc.setFillColor(...b.rule); doc.rect(0, BAND, W, 1.2, "F");
    let textX = L;
    if (b.logo) {
      const lw = Math.min(30, 10 * (b.logo.w / b.logo.h)), h2 = lw / (b.logo.w / b.logo.h);
      textX = L + lw + 7;
      if (!logoAlias.has(b.logo.dataUrl)) logoAlias.set(b.logo.dataUrl, `brand-logo-${logoAlias.size}`);
      doc.setFillColor(255, 255, 255); doc.roundedRect(L - 1.5, (BAND - h2) / 2 - 1.5, lw + 3, h2 + 3, 1.2, 1.2, "F");
      doc.addImage(b.logo.dataUrl, /^data:image\/jpe?g/i.test(b.logo.dataUrl) ? "JPEG" : "PNG", L, (BAND - h2) / 2, lw, h2, logoAlias.get(b.logo.dataUrl), "FAST");
    }
    // the right-hand note first, so a long name on the left stops short of it
    doc.setTextColor(...b.bandInk); font(false, 7.5);
    const note = `${d.kind ?? "Projection, saved"} ${d.saved} · figures in £, brackets are negative`;
    doc.text(note, R, BAND / 2 + 1.5, { align: "right" });
    font(true, 10);
    const room = R - doc.getTextWidth(note) - 6 - textX;
    let left = `${company} · ${d.year} · ${d.version}`;
    if (doc.getTextWidth(left) > room) { while (left.length > 4 && doc.getTextWidth(left + "…") > room) left = left.slice(0, -1); left = left.trimEnd() + "…"; }
    doc.text(left, textX, BAND / 2 + 1.5);
  };

  // first page: the summary
  header();
  brandInk(); font(true, 18); doc.text(`${d.company}: ${d.title ?? "projection"}`, L, 32);
  font(false, 10); grey(); doc.text(`${d.year} · ${d.version}`, L, 38);
  doc.setFillColor(...b.rule); doc.rect(L, 42, 24, 0.9, "F");
  let y = 52;
  for (const [k, v] of d.summary) { font(false, 10); grey(); doc.text(k, L, y); ink(); font(true, 10); doc.text(v, L + 95, y); y += 7; }
  grey(); font(false, 8);
  doc.text(d.contents ?? "Contents: cash by month · P&L · balance sheet · weekly cash · actual so far · purchase tests · compared with the version before. Cash includes VAT where the line does; the P&L is without VAT, counted when paid.", L, y + 6);

  for (const t of d.tables) {
    b = t.brand ?? base; company = t.company ?? d.company;
    const lineH = t.widths.length > 16 ? 3.6 : 4.4, size = t.widths.length > 16 ? 6.3 : 7.5;
    const TR = t.width ? Math.min(R, L + t.width) : R;
    const scale = (TR - L) / t.widths.reduce((a, b) => a + b, 0);
    const xs: number[] = []; let x = L;
    for (const w of t.widths) { xs.push(x); x += w * scale; }
    const colR = (i: number) => xs[i] + t.widths[i] * scale - 1;
    const drawHead = () => {
      doc.addPage(); header();
      brandInk(); font(true, 12); doc.text(t.title, L, 25);
      if (t.note) { grey(); font(false, 7); doc.text(t.note, R, 25, { align: "right" }); }
      y = TOP + 4;
      // the column heads on a tint, a rule in the company's colour under them (none for a table of text)
      if (t.head.some(h => h)) {
        doc.setFillColor(...b.tint); doc.rect(L - 1, y - lineH + 0.6, TR - L + 2, lineH + 1.4, "F");
        brandInk(); font(true, size);
        t.head.forEach((h, i) => (i === 0 ? doc.text(h, xs[i], y) : doc.text(h, colR(i), y, { align: "right" })));
        doc.setDrawColor(...b.rule); doc.setLineWidth(0.4); doc.line(L - 1, y + 2, TR + 1, y + 2);
        y += lineH + 1.4;
      }
    };
    drawHead();
    for (const r of t.rows) {
      if (y > BOTTOM) drawHead();
      if (r.rule) { doc.setDrawColor(150, 150, 160); doc.setLineWidth(0.15); doc.line(L, y - lineH + 1.1, TR, y - lineH + 1.1); }
      if (r.heading) { brandInk(); font(true, size); doc.text(String(r.cells[0] ?? ""), xs[0], y); y += lineH; continue; }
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
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    b = pageBrand[p] ?? base;
    doc.setDrawColor(...b.tint); doc.setLineWidth(0.3); doc.line(L, H - 9.5, R, H - 9.5);
    grey(); font(false, 7); doc.text(`${b.name} · confidential`, L, H - 6); doc.text(`Page ${p} of ${n}`, R, H - 6, { align: "right" });
  }
  return doc;
}
