// Venue pack per tour stop (14 Dec 2026): the PDF, made in the browser. Same navy bar as the rider and the
// production schedules (show's logo left, PSG's right), then the stop's blocks as tables.
import jsPDF from "jspdf";
import { addFooters, autoTable, drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { packFilename, type VenuePack } from "@/lib/venuePackCore";

type WithAutoTable = jsPDF & { lastAutoTable: { finalY: number } };
const NAVY: [number, number, number] = [10, 25, 65];
const W = 210, M = 14;

function bar(doc: jsPDF, title: string, logo: LogoAsset, prodLogo: LogoAsset) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 18, "F");
  const fit = (a: NonNullable<LogoAsset>) => { let h = 14, w = h * (a.w / a.h); if (w > 34) { w = 34; h = w / (a.w / a.h); } return { w, h }; };
  let x = 8, right = W - 4;
  if (prodLogo) { const { w, h } = fit(prodLogo); doc.addImage(prodLogo.dataUrl, "PNG", 4, 2 + (14 - h) / 2, w, h, undefined, "FAST"); x = 8 + w; }
  if (logo) { const { w, h } = fit(logo); right -= w; drawPsgLogo(doc, logo, right, 2 + (14 - h) / 2, w, h); }
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold");
  let size = 12; doc.setFontSize(size);
  while (size > 8 && doc.getTextWidth(title) > right - 6 - x) doc.setFontSize(--size);
  doc.text(title, x, 11.5);
  doc.setFont("helvetica", "normal"); doc.setTextColor(0, 0, 0);
}

export async function buildVenuePackPdf(p: VenuePack) {
  const [logo, prodLogo, venueLogo] = await Promise.all([fetchLogoAsset(), p.logoUrl ? fetchLogoAsset(p.logoUrl) : Promise.resolve(null), p.venueLogoUrl ? fetchLogoAsset(p.venueLogoUrl) : Promise.resolve(null)]);
  const doc = pdfSafe(new jsPDF({ unit: "mm", format: "a4" })) as WithAutoTable;
  const head = () => bar(doc, p.show, logo, prodLogo);
  head();
  // The venue's own logo, top right under the bar (14 Dec 2026), at most 30 × 14 mm
  let titleRight = W - M;
  if (venueLogo) {
    const k = Math.min(30 / venueLogo.w, 14 / venueLogo.h), w = venueLogo.w * k, h = venueLogo.h * k;
    try { doc.addImage(venueLogo.dataUrl, W - M - w, 24, w, h); titleRight = W - M - w - 4; } catch { /* a logo it can't draw is left off */ }
  }
  doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.text(`Stop ${p.stop}: ${p.venue}`, M, 30, { maxWidth: titleRight - M });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90, 90, 90);
  doc.text(`Venue pack${p.subtitle ? ` · ${p.subtitle}` : ""}`, M, 37);
  doc.setTextColor(0, 0, 0);
  let y = 43;
  const common = { margin: { left: M, right: M, top: 24 }, styles: { fontSize: 9, cellPadding: 1.8, overflow: "linebreak" as const }, didDrawPage: () => head() };
  if (!p.blocks.length) { doc.text("Nothing has been filled in for this stop or venue yet.", M, y); }
  for (const b of p.blocks) {
    if (y > 260) { doc.addPage(); head(); y = 26; }
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY);
    doc.text(b.title.toUpperCase(), M, y);
    doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");
    if (b.kind === "text") {
      autoTable(doc, { ...common, startY: y + 2, body: [[b.text]], theme: "plain" });
    } else if (b.kind === "rows") {
      autoTable(doc, { ...common, startY: y + 2, body: b.rows, theme: "grid", columnStyles: { 0: { cellWidth: 55, fontStyle: "bold", fillColor: [240, 243, 248] } } });
    } else {
      autoTable(doc, { ...common, startY: y + 2, head: [b.head], body: b.body, theme: "grid", headStyles: { fillColor: NAVY, textColor: 255 } });
    }
    y = doc.lastAutoTable.finalY + 9;
  }
  addFooters(doc, false);
  doc.save(packFilename(p.show, p.stop, p.venue));
}
