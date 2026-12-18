// A supplier's remittance advice as a portrait A4 PDF (18 Dec 2026, Toby: "attach a PDF remittance"), in the
// same Sage 50 style as our invoices and statements: our details top left, logo top right, the supplier in a
// box, the payment facts in a box, then each invoice paid, the total, and the account it was paid into
// (masked). Set in DejaVu Sans. No database here, so tests and the server can both build it.
import { jsPDF } from "jspdf";
import type { LogoAsset } from "./exports";
import type { InvoiceFonts } from "./salesInvoicePdf";

// The logo on a white tile, as the other PDFs draw it (copied so this file has no app imports)
function drawLogo(doc: jsPDF, logo: NonNullable<LogoAsset>, x: number, y: number, w: number, h: number) {
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x - 1, y - 1, w + 2, h + 2, 1, 1, "F");
  doc.addImage(logo.dataUrl, /^data:image\/jpe?g/i.test(logo.dataUrl) ? "JPEG" : "PNG", x, y, w, h, undefined, "FAST");
}

export type RemittancePdfData = {
  runRef: string; payOn: string;
  /** "RA-PSG-0001": one per supplier per run, numbered per company (18 Dec 2026) */
  number?: string | null;
  /** What the money arrives under in their bank, as the Wise file sends it (18 Dec 2026) */
  bankRefs?: string[];
  supplier: { name: string; address: string | null; accountRef: string | null };
  from: { name: string; shortName: string | null; address: string | null; companyNumber: string | null; vatNumber: string | null; email: string | null; phone: string | null };
  paidTo: { accountName: string; sortCode: string; masked: string } | null;
  lines: { date: string | null; reference: string | null; bankRef?: string | null; details: string | null; invoiceTotal: number; paid: number }[];
};

const num = (n: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "");
const partsOf = (s: string | null | undefined) => (s ?? "").split(/\n|,\s*/).map(x => x.trim()).filter(Boolean);
export const remittanceTotal = (d: RemittancePdfData) => Math.round(d.lines.reduce((s, l) => s + l.paid, 0) * 100) / 100;

const W = 210, H = 297, L = 12, R = 198, TX = 16;
const BOX_X = 124, BOX_DIV = 162, ROW = 7.6, SIZE = 9, LH = 4.2;

export function buildRemittancePDF(d: RemittancePdfData, logo?: LogoAsset, fonts?: InvoiceFonts): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let FACE = "helvetica";
  if (fonts) {
    doc.addFileToVFS("DejaVuSans.ttf", fonts.regular); doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
    doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");
    FACE = "DejaVu";
  }
  const total = remittanceTotal(d);
  const ink = () => doc.setTextColor(20, 20, 25);
  const font = (bold: boolean, size = SIZE) => { doc.setFont(FACE, bold ? "bold" : "normal"); doc.setFontSize(size); };
  const rule = () => { doc.setLineWidth(0.3); doc.setDrawColor(60, 60, 70); };
  const box = (x: number, y: number, w: number, h: number) => { rule(); doc.roundedRect(x, y, w, h, 1.5, 1.5, "S"); };
  const right = (t: string, x: number, y: number) => doc.text(t, x, y, { align: "right" });
  // "Bank Ref" (18 Dec 2026): what each payment arrives under on their statement, as the Wise file sends it
  const withRef = !!d.bankRefs?.length;
  const cols = withRef
    ? [{ k: "Inv. Date", x: TX, a: "l" }, { k: "Invoice No.", x: 39, a: "l" }, { k: "Bank Ref", x: 69, a: "l" }, { k: "Details", x: 106, a: "l" }, { k: "Invoice Total", x: 172, a: "r" }, { k: "Paid", x: 195, a: "r" }]
    : [{ k: "Inv. Date", x: TX, a: "l" }, { k: "Invoice No.", x: 38, a: "l" }, { k: "Details", x: 66, a: "l" }, { k: "Invoice Total", x: 168, a: "r" }, { k: "Paid", x: 195, a: "r" }];
  const dc = withRef ? 3 : 2, tc = dc + 1, pc = dc + 2;
  const detailsWidth = cols[tc].x - 26 - cols[dc].x;
  const noWidth = cols[2].x - cols[1].x - 2;

  function header(page: number) {
    ink(); font(false);
    let y = 16;
    for (const t of [d.from.name, ...partsOf(d.from.address)]) { doc.text(t, TX, y); y += LH; }
    y += LH * 0.6;
    const pair = (k: string, v: string) => { font(true); doc.text(k, TX, y); const w = doc.getTextWidth(k) + 1.8; font(false); doc.text(v, TX + w, y); y += LH; };
    if (d.from.phone) pair("Tel:", d.from.phone);
    if (d.from.email) pair("Email:", d.from.email);
    if (d.from.vatNumber) pair("VAT Reg No:", d.from.vatNumber);
    if (logo) {
      const aspect = logo.w / logo.h; let lw = 56, lh = lw / aspect;
      if (lh > 36) { lh = 36; lw = lh * aspect; }
      drawLogo(doc, logo, R - lw, 12, lw, lh);
    }
    const ty = 58;
    font(true, 12); doc.text("REMITTANCE ADVICE", BOX_X + 3, ty);
    font(false); right(`Page ${page}`, R - 3, ty);

    const facts: [string, string][] = [
      ...(d.number ? [["Remittance No.", d.number] as [string, string]] : []),
      ["Payment Date", day(d.payOn)],
      // Each payment's bank reference is in the Bank Ref column, so no Payment Ref here (Toby, 18 Dec 2026)
      ["Our Ref", d.runRef],
      ["Paid By", "Bank transfer"],
      // no Amount Paid here: Total Paid is at the bottom (Toby, 18 Dec 2026)
    ];
    const top = 62, h = facts.length * ROW;
    box(BOX_X, top, R - BOX_X, h);
    doc.line(BOX_DIV, top, BOX_DIV, top + h);
    facts.forEach(([k, v], i) => {
      const y0 = top + i * ROW, yy = y0 + ROW / 2 + 1.3;
      if (i) doc.line(BOX_X, y0, R, y0);
      ink(); font(true); doc.text(k, BOX_X + 3, yy); font(false); doc.text(v, BOX_DIV + 3, yy);
    });
    box(L, top, 104 - L, h);
    const to = [d.supplier.name, ...partsOf(d.supplier.address)].slice(0, Math.floor((h - 5) / LH));
    to.forEach((t, i) => { font(i === 0); doc.text((doc.splitTextToSize(t, 104 - TX - 3) as string[])[0], TX, top + 6.5 + i * LH); });

    const hTop = top + h + 10;
    box(L, hTop, R - L, 8);
    font(true); ink();
    for (const c of cols) { if (c.a === "r") right(c.k, c.x, hTop + 5.4); else doc.text(c.k, c.x, hTop + 5.4); }
    return hTop + 8 + 6;
  }

  const FOOT = 250;
  let page = 1;
  let y = header(page);
  for (const l of d.lines) {
    font(false);
    const desc = doc.splitTextToSize(l.details || "", detailsWidth) as string[];
    const no = doc.splitTextToSize(l.reference || "(no number)", noWidth) as string[];
    const need = Math.max(1, desc.length, no.length) * LH + 2;
    if (y + need > FOOT - 4) { doc.addPage(); page += 1; y = header(page); font(false); }
    ink();
    doc.text(day(l.date), cols[0].x, y);
    doc.text(no, cols[1].x, y, { lineHeightFactor: 1.3 });
    if (withRef) doc.text(l.bankRef || "", cols[2].x, y);
    if (desc.length) doc.text(desc, cols[dc].x, y, { lineHeightFactor: 1.3 });
    right(num(l.invoiceTotal), cols[tc].x, y);
    right(num(l.paid), cols[pc].x, y);
    y += need;
  }

  // Total paid, bottom right
  const ot = FOOT;
  box(BOX_X, ot, R - BOX_X, ROW);
  doc.line(BOX_DIV, ot, BOX_DIV, ot + ROW);
  ink(); font(true); doc.text("Total Paid", BOX_X + 3, ot + ROW / 2 + 1.3); doc.text("£", BOX_DIV + 3, ot + ROW / 2 + 1.3); right(num(total), R - 3, ot + ROW / 2 + 1.3);

  // Where it went, bottom left (the account number masked)
  let by = ot + 5;
  const VX = TX + 30;
  const lab = (k: string, v: string) => { ink(); font(true); doc.text(k, TX, by); font(false); doc.text(v, VX, by); by += LH; };
  if (d.paidTo) {
    font(true); doc.text("Paid into", TX, by); by += LH + 0.6;
    lab("Account Name:", d.paidTo.accountName);
    lab("Sort Code:", d.paidTo.sortCode);
    lab("Account No:", d.paidTo.masked);
  }
  font(false, 8); doc.setTextColor(90, 90, 100);
  doc.text("If anything doesn't match your records, please reply to the email this came with.", TX, Math.max(by + 3, ot + ROW + 8));

  const pages = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
  if (d.from.companyNumber) {
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); font(false, 7.5); doc.setTextColor(120, 120, 130);
      doc.text(`${d.from.name} · Registered in England and Wales no. ${d.from.companyNumber}`, W / 2, H - 10, { align: "center" });
    }
  }
  ink();
  return doc;
}

/** "PSG Remittance 2026-12-18 - Timber Co.pdf" */
export const remittanceFileName = (d: RemittancePdfData) =>
  `${d.number ? `${d.number} ` : d.from.shortName ? `${d.from.shortName} ` : ""}Remittance ${d.payOn.slice(0, 10)} - ${d.supplier.name}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
