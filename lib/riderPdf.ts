// Production riders, stage 2 (14 Dec 2026): the rider as a PDF, laid out like PSG's own (cover with title,
// tour, version and date, then each section in order, the crew calls and contacts as tables, a notes page).
// The navy bar is the production schedules' (show's logo left, PSG's right). Made in the browser, then
// downloaded or (stage 4) handed to the server to email.
import jsPDF from "jspdf";
import { addFooters, autoTable, drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { NEED_GROUPS } from "@/lib/fitCheckCore";
import { showValue } from "@/lib/venueDirectoryCore";
import { callsByPhase, isSubHeading, pictureSize, riderFilename, startsPage, type RiderContact, type RiderData, type RiderPictureInfo } from "@/lib/riderCore";

type WithAutoTable = jsPDF & { lastAutoTable: { finalY: number } };
const NAVY: [number, number, number] = [10, 25, 65];
const W = 210, H = 297, M = 18, TOP = 30, BOTTOM = H - 18;

export type RiderForPdf = {
  productionName: string; logoUrl?: string | null; rider: RiderData; version: number; date?: Date;
  contacts: RiderContact[]; needs: Record<string, unknown> | null;
  /** Stage 3: the venue this copy is for, and its own notes by section id */
  venueName?: string | null; venueNotes?: Record<string, string>;
  /** Pictures under the sections (drawings, photos), fetched from their url as the PDF is made */
  pictures?: RiderPictureInfo[];
};

/** A picture ready for the PDF: redrawn as a JPEG at most 2000px across, on white (keeps the PDF small
 *  enough to email, and WebP or see-through PNGs print properly). Null if it won't load. */
async function loadPicture(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const src = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement | null>(resolve => { const i = new window.Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src; });
      if (!img || !img.naturalWidth) return null;
      const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      const g = c.getContext("2d");
      if (!g) return null;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.85);
    } finally { URL.revokeObjectURL(src); }
  } catch { return null; }
}

function bar(doc: jsPDF, showName: string, logo: LogoAsset, prodLogo: LogoAsset) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 18, "F");
  const fit = (a: NonNullable<LogoAsset>, maxW: number, maxH: number) => {
    let h = maxH, w = h * (a.w / a.h);
    if (w > maxW) { w = maxW; h = w / (a.w / a.h); }
    return { w, h };
  };
  let textX = 8;
  if (prodLogo) {
    const { w, h } = fit(prodLogo, 34, 14);
    doc.addImage(prodLogo.dataUrl, "PNG", 4, 2 + (14 - h) / 2, w, h, undefined, "FAST");
    textX = 4 + w + 4;
  }
  let right = W - 4;
  if (logo) {
    const { w, h } = fit(logo, 34, 14);
    right -= w;
    drawPsgLogo(doc, logo, right, 2 + (14 - h) / 2, w, h);
  }
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold");
  let size = 12;
  doc.setFontSize(size);
  while (size > 8 && doc.getTextWidth(showName) > right - 6 - textX) doc.setFontSize(--size);
  doc.text(showName, textX, 11.5);
  doc.setFont("helvetica", "normal"); doc.setTextColor(0, 0, 0);
}

export async function buildRiderPdf(p: RiderForPdf) {
  const [logo, prodLogo, pics] = await Promise.all([
    fetchLogoAsset(), p.logoUrl ? fetchLogoAsset(p.logoUrl) : Promise.resolve(null),
    Promise.all((p.pictures ?? []).filter(x => p.rider.sections.some(s => s.id === x.sectionId && !s.hidden)).map(async x => ({ ...x, dataUrl: await loadPicture(x.url) }))),
  ]);
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })) as WithAutoTable;
  const r = p.rider;
  const drawBar = () => bar(doc, p.productionName, logo, prodLogo);
  const dateText = (p.date ?? new Date()).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });

  // ── Cover ──
  drawBar();
  doc.setFont("helvetica", "bold"); doc.setTextColor(...NAVY);
  doc.setFontSize(30); doc.text(r.title, W / 2, 105, { align: "center" });
  doc.setFontSize(16); doc.setTextColor(20, 20, 40);
  let cy = 120;
  doc.text(doc.splitTextToSize(p.productionName, W - 2 * M), W / 2, cy, { align: "center" }); cy += 10;
  doc.setFont("helvetica", "normal");
  if (r.tourLabel) { doc.text(r.tourLabel, W / 2, cy, { align: "center" }); cy += 9; }
  if (p.venueName) { doc.setFont("helvetica", "bold"); doc.text(p.venueName, W / 2, cy, { align: "center" }); doc.setFont("helvetica", "normal"); cy += 9; }
  doc.setFontSize(13);
  doc.text(`V${p.version}`, W / 2, cy + 4, { align: "center" });
  doc.text(dateText, W / 2, cy + 11, { align: "center" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...NAVY);
  doc.text(doc.splitTextToSize("PLEASE ENSURE THAT THIS DOCUMENT IS DISTRIBUTED TO ALL RELEVANT DEPARTMENTS", W - 2 * M), W / 2, 250, { align: "center" });
  doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");

  // ── The sections, flowing page to page ──
  doc.addPage(); drawBar();
  let y = TOP;
  const room = (need: number) => { if (y + need > BOTTOM) { doc.addPage(); drawBar(); y = TOP; } };
  const heading = (t: string) => {
    room(16);
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY);
    doc.text(t.toUpperCase(), M, y);
    doc.setDrawColor(...NAVY); doc.setLineWidth(0.3); doc.line(M, y + 1.5, W - M, y + 1.5);
    doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");
    y += 7;
  };
  const para = (text: string, opts: { bold?: boolean; size?: number; indent?: number } = {}) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal"); doc.setFontSize(opts.size ?? 9.5);
    const lines = doc.splitTextToSize(text, W - 2 * M - (opts.indent ?? 0)) as string[];
    for (const l of lines) { room(5); doc.text(l, M + (opts.indent ?? 0), y); y += 4.4; }
    doc.setFont("helvetica", "normal");
  };
  const wording = (text: string) => {
    for (const line of text.split("\n")) {
      if (!line.trim()) { y += 2; continue; }
      if (isSubHeading(line)) { y += 1; para(line.trim(), { bold: true }); } else para(line);
    }
  };
  const table = (head: string[][] | undefined, body: string[][], widths?: Record<number, number>) => {
    room(12);
    autoTable(doc, {
      startY: y, head, body,
      styles: { fontSize: 9, cellPadding: 1.4, lineColor: [210, 210, 220], lineWidth: 0.1 },
      headStyles: { fillColor: NAVY, fontSize: 8.5 },
      columnStyles: Object.fromEntries(Object.entries(widths ?? {}).map(([k, w]) => [k, { cellWidth: w }])),
      margin: { left: M, right: M, top: TOP },
      didDrawPage: () => drawBar(), // a table running onto a new page gets the bar too (redrawing it is harmless)
    });
    y = doc.lastAutoTable.finalY + 5;
  };

  let first = true;
  for (const s of r.sections) {
    if (s.hidden) continue;
    // Like PSG's own riders: the crew call, haulage, each department and the contacts start a fresh page
    if (!first && startsPage(s) && y > TOP) { doc.addPage(); drawBar(); y = TOP; }
    first = false;
    heading(s.title);
    if (s.kind === "company" && r.company.length) {
      for (const c of r.company) para(`${c.count != null ? `${c.count} x ` : ""}${c.role}`);
      y += 2;
    } else if (s.kind === "running" && r.running.length) {
      table(undefined, r.running.map(x => [x.label, x.text]), { 0: 50 });
    } else if (s.kind === "crew" && r.crewCalls.length) {
      for (const g of callsByPhase(r.crewCalls)) {
        para(g.label.toUpperCase(), { bold: true });
        for (const c of g.calls) {
          if (c.when) para(c.when, { bold: true, indent: 4 });
          for (const l of c.lines) para(`${l.count} ${l.dept.toUpperCase()}`, { indent: 8 });
          if (c.note) para(c.note, { indent: 4, size: 8.5 });
        }
        y += 1.5;
      }
    } else if (s.kind === "power" && r.power.length) {
      table(undefined, r.power.map(x => [x.dept, x.supply]), { 0: 50 });
    } else if (s.kind === "contacts" && p.contacts.length) {
      table([["Role", "Name", "Email", "Phone"]], p.contacts.map(c => [c.printRole, c.name, c.email ?? "", c.phone ?? ""]), { 0: 45, 1: 40 });
    } else if (s.kind === "needs" && p.needs) {
      for (const g of NEED_GROUPS) {
        // Feet and inches marks aren't in the PDF font: plain ' and " instead
        const rows = g.fields.flatMap(f => { const v = showValue(f, p.needs?.[f.key]); return v ? [[f.label, v.replace(/′/g, "'").replace(/″/g, '"')]] : []; });
        if (rows.length) { para(g.title, { bold: true }); table(undefined, rows, { 0: 90 }); }
      }
      if (typeof p.needs.notes === "string" && p.needs.notes.trim()) wording(p.needs.notes);
    }
    if (s.body.trim()) wording(s.body);
    for (const pic of pics) {
      if (pic.sectionId !== s.id || !pic.dataUrl) continue;
      const cap = pic.caption.trim() ? 6 : 0;
      const { w, h } = pictureSize(pic.width, pic.height, W - 2 * M, BOTTOM - TOP - 8);
      room(cap + h + 2);
      y += 1;
      if (cap) para(pic.caption.trim(), { bold: true });
      doc.addImage(pic.dataUrl, "JPEG", M + (W - 2 * M - w) / 2, y, w, h, undefined, "FAST");
      y += h + 4;
    }
    const venueNote = p.venueNotes?.[s.id]?.trim();
    if (venueNote) {
      y += 1;
      para(`For ${p.venueName ?? "this venue"}:`, { bold: true });
      wording(venueNote);
    }
    y += 4;
  }

  if (r.notesPage) {
    doc.addPage(); drawBar();
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(120, 120, 140);
    doc.text("- THIS PAGE IS INTENTIONALLY LEFT BLANK FOR NOTES -", W / 2, TOP + 4, { align: "center" });
    doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");
  }
  addFooters(doc, false);
  return doc;
}


export async function exportRiderPdf(p: RiderForPdf) {
  const doc = await buildRiderPdf(p);
  doc.save(riderFilename(p.productionName, p.version, p.venueName));
}

/** The PDF as base64, for the server to email (stage 4). */
export async function riderPdfBase64(p: RiderForPdf) {
  const doc = await buildRiderPdf(p);
  return (doc.output("datauristring") as string).replace(/^data:application\/pdf;[^,]*,/, "");
}
