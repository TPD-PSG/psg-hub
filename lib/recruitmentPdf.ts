// Recruitment stage 5 (10 Dec 2026): plain A4 PDFs for the staff file: the signed offer and contract
// summary (with their signature), references, and the new starter record (no bank or NI numbers).
import jsPDF from "jspdf";
import { addFooters, pdfSafe } from "@/lib/exports";

export type PdfPart = { heading?: string; text: string };

/** A simple A4 document: a navy band with the title, then each part as wrapped text. */
export function textPdf(title: string, subtitle: string, parts: PdfPart[], sign?: { png: string | null; lines: string[] }): Buffer {
  const doc = pdfSafe(new jsPDF({ unit: "mm", format: "a4" }));
  const W = 210, M = 18, maxW = W - M * 2, bottom = 280;
  doc.setFillColor(0, 12, 59);
  doc.rect(0, 0, W, 26, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold"); doc.setFontSize(15);
  doc.text(title, M, 13);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text(subtitle, M, 20);
  doc.setTextColor(20, 24, 50);
  let y = 36;
  const room = (h: number) => {
    if (y + h > bottom) { doc.addPage(); y = 20; }
  };
  for (const p of parts) {
    if (p.heading) {
      room(10);
      doc.setFont("helvetica", "bold"); doc.setFontSize(11);
      doc.text(p.heading, M, y);
      y += 6;
    }
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    for (const line of doc.splitTextToSize(p.text || " ", maxW) as string[]) {
      room(5);
      doc.text(line, M, y);
      y += 4.8;
    }
    y += 4;
  }
  if (sign) {
    room(46);
    doc.setDrawColor(200, 205, 225);
    doc.line(M, y, W - M, y);
    y += 6;
    if (sign.png && sign.png.startsWith("data:image/png;base64,")) {
      try {
        doc.addImage(sign.png, "PNG", M, y, 70, 22);
        y += 25;
      } catch {
        // a damaged signature image: the typed name and the record below still stand
      }
    }
    doc.setFontSize(9);
    for (const l of sign.lines) {
      doc.text(l, M, y);
      y += 4.6;
    }
  }
  addFooters(doc, false);
  return Buffer.from(doc.output("arraybuffer"));
}
