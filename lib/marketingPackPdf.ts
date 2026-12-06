// Marketing stage 3d-3 (6 Dec 2026): the award entry and the tender marketing pack as A4 PDFs, made
// on the server. Navy header bar in the PSG style, with the brand's own colour as a thin strip.
import jsPDF from "jspdf";
import { pdfSafe } from "@/lib/exports";
import type { EntryAnswer } from "@/lib/marketingAwardsCore";

const NAVY: [number, number, number] = [15, 23, 42];
const W = 210, L = 16, BOTTOM = 280;
const rgb = (hex: string | null): [number, number, number] => (/^#[0-9a-f]{6}$/i.test(hex ?? "") ? [parseInt(hex!.slice(1, 3), 16), parseInt(hex!.slice(3, 5), 16), parseInt(hex!.slice(5, 7), 16)] : [42, 92, 170]);

function header(doc: jsPDF, title: string, sub: string, color: string | null) {
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 28, "F");
  doc.setFillColor(...rgb(color)); doc.rect(0, 28, W, 1.6, "F");
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  doc.text(doc.splitTextToSize(title, W - 2 * L)[0], L, 13);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(sub, L, 21);
  doc.setTextColor(20, 20, 20);
}

/** Write wrapped text, starting new pages as needed; returns the next y. */
function para(doc: jsPDF, text: string, y: number, o: { size?: number; bold?: boolean; gap?: number; color?: [number, number, number] } = {}): number {
  doc.setFont("helvetica", o.bold ? "bold" : "normal"); doc.setFontSize(o.size ?? 10.5); doc.setTextColor(...(o.color ?? [20, 20, 20]));
  const lh = (o.size ?? 10.5) * 0.45;
  for (const block of text.replace(/\*\*(.+?)\*\*/g, "$1").split(/\n{2,}/)) {
    for (const line of doc.splitTextToSize(block.trim(), W - 2 * L) as string[]) {
      if (y > BOTTOM) { doc.addPage(); y = 20; }
      doc.text(line, L, y); y += lh;
    }
    y += o.gap ?? 2.5;
  }
  return y;
}

function footer(doc: jsPDF, line: string) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120, 120, 120); doc.setFont("helvetica", "normal");
    doc.text(line, L, 290); doc.text(`${i} of ${n}`, W - L, 290, { align: "right" });
  }
}

export type AwardPdf = { brand: string; color: string | null; award: string; category: string | null; organiser: string | null; deadline: Date | null; answers: EntryAnswer[]; approvedBy: string | null };

export function buildAwardPdf(a: AwardPdf): jsPDF {
  const doc = pdfSafe(new jsPDF({ unit: "mm", format: "a4" }));
  header(doc, a.award, [a.brand, a.category, a.organiser].filter(Boolean).join(" · "), a.color);
  let y = 38;
  doc.setFontSize(9); doc.setTextColor(95, 98, 106);
  doc.text([a.deadline ? `Deadline ${a.deadline.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : null, a.approvedBy ? `Approved by ${a.approvedBy}` : "Draft: not yet approved"].filter(Boolean).join(" · "), L, y);
  y += 9;
  for (const q of a.answers) {
    if (y > BOTTOM - 20) { doc.addPage(); y = 20; }
    if (q.question) y = para(doc, q.question, y, { bold: true, size: 11, gap: 1.5 });
    y = para(doc, q.answer, y);
    doc.setFontSize(8); doc.setTextColor(120, 120, 120);
    doc.text(`${q.answer.trim() ? q.answer.trim().split(/\s+/).length : 0} words`, L, y - 1); y += 6;
  }
  footer(doc, `${a.brand} · award entry, for entering on the organiser's site`);
  return doc;
}

export type PackPhoto = { dataUrl: string; format: "JPEG" | "PNG"; caption: string | null };
export type TenderPackPdf = { brand: string; color: string | null; tender: string; buyer: string | null; intro: string | null; figures: string[]; cases: { title: string; text: string }[]; photos: PackPhoto[]; website: string | null };

export function buildTenderPackPdf(p: TenderPackPdf): jsPDF {
  const doc = pdfSafe(new jsPDF({ unit: "mm", format: "a4" }));
  header(doc, p.brand, `For ${p.tender}${p.buyer ? ` · ${p.buyer}` : ""}`, p.color);
  let y = 40;
  if (p.intro) y = para(doc, p.intro, y, { size: 11 });
  if (p.figures.length) {
    y += 2;
    doc.setFillColor(243, 244, 246); doc.rect(L, y - 5, W - 2 * L, 8 + p.figures.length * 5.5, "F");
    y = para(doc, "In numbers", y, { bold: true, size: 10, gap: 0.5 });
    for (const f of p.figures) y = para(doc, `•  ${f}`, y, { gap: 0.6 });
    y += 6;
  }
  for (const c of p.cases) {
    if (y > BOTTOM - 30) { doc.addPage(); y = 20; }
    y = para(doc, c.title, y, { bold: true, size: 12, gap: 1.5 });
    y = para(doc, c.text, y);
    y += 3;
  }
  if (p.photos.length) {
    doc.addPage(); y = 20;
    y = para(doc, "Our work", y, { bold: true, size: 13, gap: 3 });
    const colW = (W - 2 * L - 6) / 2;
    let col = 0, rowH = 0;
    for (const ph of p.photos) {
      let props: { width: number; height: number };
      try { props = doc.getImageProperties(ph.dataUrl); } catch { continue; } // a broken picture is left out
      if (!props.width || !props.height) continue;
      const ratio = props.height / Math.max(1, props.width);
      const h = Math.min(colW * ratio, 80);
      const w = h / ratio;
      if (y + h + 8 > BOTTOM) { doc.addPage(); y = 20; col = 0; rowH = 0; }
      const x = L + col * (colW + 6);
      doc.addImage(ph.dataUrl, ph.format, x, y, w, h, undefined, "MEDIUM");
      if (ph.caption) { doc.setFontSize(7.5); doc.setTextColor(110, 110, 110); doc.text(doc.splitTextToSize(ph.caption, colW)[0], x, y + h + 3.5); }
      rowH = Math.max(rowH, h + 7);
      if (col === 1) { y += rowH; col = 0; rowH = 0; } else col = 1;
    }
  }
  footer(doc, `${p.brand}${p.website ? ` · ${p.website.replace(/^https:\/\//, "").replace(/\/$/, "")}` : ""} · photos used with our clients' permission`);
  return doc;
}
