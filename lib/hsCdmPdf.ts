// CDM appointment letters (13 Dec 2026): a letter as an A4 PDF: the navy H&S band with PSG's logo, the
// title, date and parties, the letter, then both signatures (or empty boxes until signed). Works in the
// browser (logo fetched) and on the server (logo read from disk) for the copy emailed once it's signed.
import jsPDF from "jspdf";
import { addFooters, drawPsgLogo, pdfSafe, type LogoAsset } from "@/lib/exports";
import { PARTY_SIGNS, PSG_SIGNS, cdmTitle, letterDate, type CdmKind } from "@/lib/hsCdmCore";

export type CdmPdfLetter = {
  id: number; kind: CdmKind; company: string; production: string; partyName: string; partyContact: string | null; body: string;
  date: string | Date; status: string;
  partySignedName: string | null; partyPosition: string | null; partySignature: string | null; partySignedAt: string | Date | null;
  psgName: string | null; psgSignature: string | null; psgAt: string | Date | null;
};

const W = 210, M = 18, NAVY: [number, number, number] = [0, 12, 59];
const when = (d: string | Date) => new Date(d).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function buildCdmPdf(l: CdmPdfLetter, logo: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ unit: "mm", format: "a4" }));
  const maxW = W - M * 2, bottom = 278;
  const band = () => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 16, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.text("CDM 2015 – APPOINTMENT", M, 10);
    if (logo) { const h = 10, w = Math.min(34, (logo.w / logo.h) * h); drawPsgLogo(doc, logo, W - M - w, 3, w, h); }
    doc.setTextColor(0, 0, 0);
  };
  band();
  let y = 26;
  const room = (h: number) => { if (y + h > bottom) { doc.addPage(); band(); y = 26; } };

  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  for (const line of doc.splitTextToSize(cdmTitle(l.kind), maxW) as string[]) { doc.text(line, M, y); y += 6; }
  y += 1;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(80, 80, 80);
  doc.text(`${letterDate(new Date(l.date))} · ${l.production} · ${l.kind === "pc" || l.kind === "pd" ? `${l.partyName} appoints ${l.company}` : `${l.company} appoints ${l.partyName}`}`, M, y);
  doc.setTextColor(0, 0, 0);
  y += 8;

  doc.setFontSize(10);
  for (const para of l.body.replace(/\r/g, "").split("\n")) {
    const bullet = /^\s*[-•]\s+/.test(para);
    const text = bullet ? para.replace(/^\s*[-•]\s+/, "") : para;
    if (!text.trim()) { y += 2.5; continue; }
    const lines = doc.splitTextToSize(text, maxW - (bullet ? 5 : 0)) as string[];
    lines.forEach((line, i) => {
      room(5);
      if (bullet && i === 0) doc.text("•", M + 1, y);
      doc.text(line, M + (bullet ? 5 : 0), y);
      y += 4.8;
    });
  }

  // Signatures: theirs, then ours
  const box = (label: string, name: string | null, extra: string | null, png: string | null, at: string | Date | null) => {
    room(44);
    y += 4;
    doc.setDrawColor(190, 190, 200); doc.roundedRect(M, y, maxW, 38, 1.5, 1.5, "S");
    doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text(label, M + 4, y + 6);
    doc.setFont("helvetica", "normal");
    if (png && png.startsWith("data:image/png;base64,")) {
      try { doc.addImage(png, "PNG", M + 4, y + 9, 60, 19); } catch { /* a bad image: the name and time still show */ }
    }
    doc.text(name ? `${name}${extra ? `, ${extra}` : ""}` : "Name:", M + 4, y + 33);
    doc.text(at ? `Signed ${when(at)} (UK time)` : "Date:", M + maxW / 2, y + 33);
    y += 40;
  };
  box(PARTY_SIGNS[l.kind], l.partySignedName, l.partyPosition, l.partySignature, l.partySignedAt);
  box(PSG_SIGNS[l.kind].replace("{{company}}", l.company), l.psgName, null, l.psgSignature, l.psgAt);
  if (l.partySignedAt) {
    room(8);
    doc.setFontSize(8); doc.setTextColor(110, 110, 110);
    doc.text(`${l.partyName} signed online on the Hub's signing link. Letter ref CDM-${l.id}.`, M, y + 3);
    doc.setTextColor(0, 0, 0);
  }
  addFooters(doc, false);
  return doc;
}
