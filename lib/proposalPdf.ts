// The proposal PDF (stage 5, brief's mock-up): landscape A4 in PSG's look. A cover page, then a page
// (or more) per section: "05 · VENUE PLAN" at the top, a navy heading, the words in two columns,
// or a picture on the left with the words beside it. Made in the browser, like the quote PDF.
import jsPDF from "jspdf";
import { drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { blocks, numbering } from "@/lib/proposalCore";

type Rgb = [number, number, number];
const NAVY: Rgb = [10, 25, 65];
const GOLD: Rgb = [242, 196, 107]; // the bid accent
const GOLD_INK: Rgb = [150, 104, 18]; // gold dark enough to read on white
const INK: Rgb = [33, 37, 52];
const MUTED: Rgb = [110, 116, 135];
const W = 297, H = 210, M = 16, TOP = 16, BOTTOM = 192;

export type Picture = { dataUrl: string; w: number; h: number };
export type PdfSection = { id: number; kind: string; title: string; subtitle: string | null; body: string; image: unknown };
export type PdfInput = { tender: { title: string; buyer: string | null; closesAt: string | Date | null }; company: string; sections: PdfSection[] };

/** A section picture, shrunk and flattened to JPEG so the PDF stays a sensible size. */
export async function loadPicture(url: string, maxPx = 1600): Promise<Picture | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blobUrl = URL.createObjectURL(await res.blob());
    try {
      const img = await new Promise<HTMLImageElement | null>(resolve => {
        const i = new window.Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = blobUrl;
      });
      if (!img || !img.naturalWidth) return null;
      const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff"; // see-through PNGs (CAD exports) go on white, not black
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { dataUrl: c.toDataURL("image/jpeg", 0.86), w: c.width, h: c.height };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    return null;
  }
}

const fit = (p: Picture, bw: number, bh: number) => {
  const s = Math.min(bw / p.w, bh / p.h);
  return { w: p.w * s, h: p.h * s };
};

export function buildProposalPDF(d: PdfInput, pictures: Map<number, Picture>, logo: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" }));
  const nums = numbering(d.sections);
  const cover = d.sections.find(s => s.kind === "cover");
  const when = d.tender.closesAt ? new Date(d.tender.closesAt) : new Date();
  const dateLine = when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });

  // ── Cover ──
  const drawCover = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, 104, H, "F");
    doc.setFillColor(...GOLD);
    doc.rect(104, 0, 2.2, H, "F");
    if (logo) {
      const lw = Math.min(56, (logo.w / logo.h) * 26), lh = lw / (logo.w / logo.h);
      drawPsgLogo(doc, logo, M, 20, lw, lh);
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold"); doc.setFontSize(13);
    doc.text(doc.splitTextToSize(d.company, 104 - 2 * M) as string[], M, H - 30);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(200, 208, 230);
    doc.text(dateLine, M, H - 18);

    const x = 122, w = W - x - M;
    doc.setTextColor(...GOLD_INK);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9);
    doc.text("PROPOSAL", x, 34, { charSpace: 0.8 });
    doc.setTextColor(...NAVY); doc.setFontSize(28);
    const title = doc.splitTextToSize(cover?.title || d.tender.title, w) as string[];
    doc.text(title, x, 48, { lineHeightFactor: 1.15 });
    let y = 48 + title.length * 11.5;
    const sub = cover?.subtitle ?? (d.tender.buyer ? `Prepared for ${d.tender.buyer}` : null);
    if (sub) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(13); doc.setTextColor(...MUTED);
      const lines = doc.splitTextToSize(sub, w) as string[];
      doc.text(lines, x, y + 2);
      y += lines.length * 6 + 4;
    }
    if (cover?.body.trim()) {
      doc.setFontSize(10); doc.setTextColor(...INK);
      const lines = doc.splitTextToSize(cover.body.replace(/\n+/g, " "), w) as string[];
      doc.text(lines.slice(0, 8), x, y + 6, { lineHeightFactor: 1.4 });
      y += Math.min(8, lines.length) * 5 + 8;
    }
    const pic = cover ? pictures.get(cover.id) : undefined;
    if (pic) {
      const top = Math.max(y + 6, 100), f = fit(pic, w, H - M - top);
      doc.addImage(pic.dataUrl, "JPEG", x, top, f.w, f.h, undefined, "FAST");
    }
  };
  drawCover();

  // ── Sections ──
  const header = (num: string | null, title: string, continued: boolean) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...GOLD_INK);
    doc.text(`${num ? `${num}  ·  ` : ""}${title.toUpperCase()}${continued ? "  (CONTINUED)" : ""}`.slice(0, 90), M, TOP, { charSpace: 0.5 });
    doc.setFont("helvetica", "normal"); doc.setTextColor(...MUTED);
    const right = `${d.company}  ·  ${d.tender.title}`;
    doc.text(right.length > 80 ? right.slice(0, 79) + "…" : right, W - M, TOP, { align: "right" });
    doc.setDrawColor(...GOLD); doc.setLineWidth(0.5);
    doc.line(M, TOP + 3, W - M, TOP + 3);
  };

  for (let i = 0; i < d.sections.length; i++) {
    const s = d.sections[i];
    if (s.kind === "cover") continue;
    doc.addPage();
    header(nums[i], s.title, false);
    doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...NAVY);
    const titleLines = doc.splitTextToSize(s.title, W - 2 * M) as string[];
    doc.text(titleLines, M, TOP + 15, { lineHeightFactor: 1.15 });
    let top = TOP + 15 + (titleLines.length - 1) * 8.2;
    if (s.subtitle) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(...MUTED);
      doc.text(doc.splitTextToSize(s.subtitle, W - 2 * M) as string[], M, top + 7);
      top += 7;
    }
    top += 10;

    // Columns on this page: a picture takes the left half, else two columns of words
    const gap = 10;
    const half = (W - 2 * M - gap) / 2;
    let cols: { x: number; w: number }[];
    const pic = pictures.get(s.id);
    if (pic) {
      const f = fit(pic, half, BOTTOM - top);
      doc.setDrawColor(222, 226, 236); doc.setLineWidth(0.2);
      doc.addImage(pic.dataUrl, "JPEG", M, top, f.w, f.h, undefined, "FAST");
      doc.rect(M, top, f.w, f.h, "S");
      cols = [{ x: M + half + gap, w: half }];
    } else cols = [{ x: M, w: half }, { x: M + half + gap, w: half }];

    let col = 0, y = top;
    const nextColumn = () => {
      col++;
      if (col >= cols.length) {
        doc.addPage();
        header(nums[i], s.title, true);
        cols = [{ x: M, w: half }, { x: M + half + gap, w: half }];
        col = 0;
        y = TOP + 14;
        return;
      }
      y = top + 4;
    };
    const put = (lines: string[], lh: number, style: { font: "normal" | "bold"; size: number; color: Rgb; indent?: number; bullet?: boolean }) => {
      const pen = () => { doc.setFont("helvetica", style.font); doc.setFontSize(style.size); doc.setTextColor(...style.color); };
      pen();
      lines.forEach((line, k) => {
        if (y + lh > BOTTOM) { nextColumn(); pen(); } // a new page's header changes the font
        const c = cols[col];
        if (style.bullet && k === 0) { doc.setTextColor(...GOLD_INK); doc.text("•", c.x + 0.5, y); doc.setTextColor(...style.color); }
        doc.text(line, c.x + (style.indent ?? 0), y);
        y += lh;
      });
    };
    const bs = blocks(s.body);
    if (!bs.length) bs.push({ t: "p", text: "[Nothing written for this section yet]" });
    y += 4;
    let prev: string | null = null;
    for (const blk of bs) {
      if (prev === "li" && blk.t !== "li") y += 1.8; // a little air after a list
      prev = blk.t;
      const c = cols[col];
      if (blk.t === "h") {
        doc.setFont("helvetica", "bold"); doc.setFontSize(11);
        if (y > top + 4) y += 2.5;
        if (y + 14 > BOTTOM) nextColumn(); // keep a heading with its first lines
        put(doc.splitTextToSize(blk.text, cols[col].w) as string[], 5.2, { font: "bold", size: 11, color: NAVY });
        y += 0.8;
      } else if (blk.t === "li") {
        doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
        put(doc.splitTextToSize(blk.text, c.w - 5) as string[], 4.6, { font: "normal", size: 9.5, color: INK, indent: 5, bullet: true });
        y += 0.8;
      } else {
        doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
        put(doc.splitTextToSize(blk.text, c.w) as string[], 4.6, { font: "normal", size: 9.5, color: INK });
        y += 2.6;
      }
    }
  }

  // Footers: page numbers on every page but the cover
  const pages = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  for (let p = 2; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 9, { align: "right" });
    doc.text(d.tender.buyer ? `Proposal for ${d.tender.buyer}` : "Proposal", M, H - 9);
  }
  return doc;
}

/** Everything the PDF needs fetched (logo, pictures), then the PDF. */
export async function makeProposalPDF(tenderId: number, d: PdfInput) {
  const [logo, pics] = await Promise.all([
    fetchLogoAsset("/psg-logo.png"),
    Promise.all(d.sections.filter(s => s.image).map(async s => [s.id, await loadPicture(`/api/tenders/${tenderId}/proposal/sections/${s.id}/image`)] as const)),
  ]);
  const pictures = new Map<number, Picture>();
  for (const [id, p] of pics) if (p) pictures.set(id, p);
  return buildProposalPDF(d, pictures, logo);
}

export const proposalFileName = (title: string) => `Proposal - ${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}.pdf`;
