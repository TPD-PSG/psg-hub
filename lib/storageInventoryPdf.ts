// Storage, stage 4 (9 Dec 2026): a client's inventory as a PDF, in PSG's sales look: every item in
// store with its first photo, code, details, condition and where it is. Built in the browser; photos
// come from `photoUrl` (staff or client route) and are shrunk to thumbnails so the file stays small.
import jsPDF from "jspdf";
import { autoTable, drawPsgLogo, fetchLogoAsset, pdfSafe } from "@/lib/exports";
import { PSG_SALES_BRAND } from "@/lib/quotePdf";
import { showLogoAsset } from "@/lib/hsPdfLogo";
import { CONDITIONS, ITEM_KINDS, isItemKind, sizeText, whereText } from "@/lib/storageItemsCore";

export type InventoryItem = {
  code: string; name: string; kind: string; quantity: number; condition: string; conditionNote: string | null; clientRef: string | null;
  position: string | null; status: string; space: { code: string } | null; photos: { id: number }[];
  lengthMm?: number | null; widthMm?: number | null; heightMm?: number | null; weightKg?: number | null;
};
// showLogoUrl (14 Dec 2026): when the booking is for one of our shows, its logo goes at the right of the header
export type InventoryData = { number: string; client: string | null; production: string | null; showLogoUrl?: string | null; title?: string; items: InventoryItem[] };

const THUMB = 220; // px on the long side

async function thumb(url: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const s = Math.min(1, THUMB / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return { dataUrl: c.toDataURL("image/jpeg", 0.8), w: c.width, h: c.height };
  } catch { return null; }
}

export async function downloadInventoryPDF(d: InventoryData, photoUrl: (id: number) => string) {
  const items = d.items.filter(i => i.status === "in");
  const [logo, showLogo, thumbs] = await Promise.all([
    fetchLogoAsset(PSG_SALES_BRAND.logoUrl ?? undefined),
    showLogoAsset(d.showLogoUrl),
    Promise.all(items.map(i => (i.photos[0] ? thumb(photoUrl(i.photos[0].id)) : Promise.resolve(null)))),
  ]);
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const W = 210, M = 14, brand = PSG_SALES_BRAND;
  doc.setFillColor(...brand.header); doc.rect(0, 0, W, 24, "F");
  if (brand.rule) { doc.setFillColor(...brand.rule); doc.rect(0, 24, W, 1.4, "F"); }
  let x = M;
  if (logo) { const h = 12, w = Math.min(40, (logo.w / logo.h) * h); drawPsgLogo(doc, logo, M, 6, w, h); x = M + w + 6; }
  // The show's own logo on a white tile at the right, so a dark or coloured logo still shows on the band
  if (showLogo) {
    const h = 14, w = Math.min(44, (showLogo.w / showLogo.h) * h), lh = w / (showLogo.w / showLogo.h);
    doc.setFillColor(255, 255, 255); doc.roundedRect(W - M - w - 3, 4, w + 6, 16, 1.5, 1.5, "F");
    try { drawPsgLogo(doc, showLogo, W - M - w, 4 + (16 - lh) / 2, w, lh); } catch { /* a logo that won't draw is left off */ }
  }
  doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(15);
  doc.text("Storage inventory", x, 12);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text([d.number, d.client, d.production].filter(Boolean).join(" · "), x, 18);
  doc.setTextColor(40, 40, 40); doc.setFontSize(9);
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  doc.text(`${items.length} item${items.length === 1 ? "" : "s"} in store on ${today}. Each has a QR label with its code. The client insures their own items.`, M, 32);

  const ROW_H = 24;
  autoTable(doc, {
    startY: 36, margin: { left: M, right: M },
    head: [["Photo", "Code", "Item", "Condition in", "Where"]],
    body: items.map(i => [
      "", i.code,
      [`${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`, isItemKind(i.kind) ? ITEM_KINDS[i.kind] : i.kind, i.clientRef ? `Ref ${i.clientRef}` : "", sizeText({ lengthMm: i.lengthMm ?? null, widthMm: i.widthMm ?? null, heightMm: i.heightMm ?? null, weightKg: i.weightKg ?? null })].filter(Boolean).join("\n"),
      `${CONDITIONS[i.condition as keyof typeof CONDITIONS] ?? i.condition}${i.conditionNote ? `: ${i.conditionNote}` : ""}`,
      whereText(i),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2, valign: "middle", minCellHeight: ROW_H },
    headStyles: { fillColor: brand.header, textColor: [255, 255, 255], fontStyle: "bold", minCellHeight: 0 },
    alternateRowStyles: { fillColor: brand.tint },
    columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 24, font: "courier" }, 3: { cellWidth: 40 }, 4: { cellWidth: 30 } },
    didDrawCell: data => {
      if (data.section !== "body" || data.column.index !== 0) return;
      const t = thumbs[data.row.index];
      if (!t) { doc.setFontSize(7); doc.setTextColor(140, 140, 140); doc.text("No photo", data.cell.x + 4, data.cell.y + data.cell.height / 2); return; }
      const maxW = data.cell.width - 3, maxH = data.cell.height - 3;
      const s = Math.min(maxW / t.w, maxH / t.h);
      doc.addImage(t.dataUrl, "JPEG", data.cell.x + 1.5, data.cell.y + 1.5, t.w * s, t.h * s, undefined, "FAST");
    },
  });
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120, 120, 120);
    doc.text(`Production Solutions Group · ${d.number} · page ${p} of ${pages}`, M, 290);
  }
  doc.save(`${d.number} inventory.pdf`);
}
