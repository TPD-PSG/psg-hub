// A client's statement of account as a portrait A4 PDF (6 Dec 2026), in the same Sage 50 style as
// the invoices: our details top left, logo top right, the client in a box, account ref / date in a
// box, then the lines, the age bands and what's owed, and our bank details. Set in DejaVu Sans.
import jsPDF from "jspdf";
import { drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { loadInvoiceFonts, type InvoiceFonts } from "@/lib/salesInvoicePdf";
import { sortCodeOf } from "@/lib/salesInvoiceCore";

type Bands = { not_due: number; d1_30: number; d31_60: number; d61_90: number; d90: number };
export type StatementPdfData = {
  mode: "open" | "activity"; date: string;
  client: { name: string; address: string | null; accountRef: string | null };
  from: { name: string; shortName: string | null; address: string | null; companyNumber: string | null; vatNumber: string | null; email: string | null; phone: string | null; logoUrl: string | null };
  bank: { name: string; sortCode: string | null; accountNumber: string | null; iban: string | null } | null;
  open: { total: number; overdue: number; bands: Bands; lines: { date: string | null; number: string; details: string; due: string | null; amount: number; paid: number; left: number; daysOver: number }[] };
  activity: { start: string | null; end: string | null; opening: number; closing: number; lines: { date: string | null; type: string; number: string; details: string; debit: number; credit: number; balance: number }[] } | null;
};

const num = (n: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "");
const partsOf = (s: string | null | undefined) => (s ?? "").split(/\n|,\s*/).map(x => x.trim()).filter(Boolean);

const W = 210, H = 297, L = 12, R = 198, TX = 16;
const BOX_X = 124, BOX_DIV = 162, ROW = 7.6, SIZE = 9, LH = 4.2;

export function buildStatementPDF(d: StatementPdfData, logo?: LogoAsset, fonts?: InvoiceFonts): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  let FACE = "helvetica";
  if (fonts) {
    doc.addFileToVFS("DejaVuSans.ttf", fonts.regular); doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
    doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");
    FACE = "DejaVu";
  }
  const act = d.mode === "activity" && d.activity ? d.activity : null;
  const ink = () => doc.setTextColor(20, 20, 25);
  const font = (bold: boolean, size = SIZE) => { doc.setFont(FACE, bold ? "bold" : "normal"); doc.setFontSize(size); };
  const rule = () => { doc.setLineWidth(0.3); doc.setDrawColor(60, 60, 70); };
  const box = (x: number, y: number, w: number, h: number) => { rule(); doc.roundedRect(x, y, w, h, 1.5, 1.5, "S"); };
  const right = (t: string, x: number, y: number) => doc.text(t, x, y, { align: "right" });

  // Columns: open items, or full activity
  const cols = act
    ? [{ k: "Date", x: TX, a: "l" }, { k: "Ref", x: 38, a: "l" }, { k: "Details", x: 60, a: "l" }, { k: "Debit", x: 145, a: "r" }, { k: "Credit", x: 170, a: "r" }, { k: "Balance", x: 195, a: "r" }]
    : [{ k: "Date", x: TX, a: "l" }, { k: "Invoice", x: 37, a: "l" }, { k: "Details", x: 55, a: "l" }, { k: "Due", x: 115, a: "l" }, { k: "Amount", x: 154, a: "r" }, { k: "Paid", x: 175, a: "r" }, { k: "To Pay", x: 195, a: "r" }];
  const detailsWidth = act ? 145 - 22 - 60 : 115 - 3 - 55;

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
      drawPsgLogo(doc, logo, R - lw, 12, lw, lh);
    }
    const ty = 58;
    font(true, 12); doc.text("STATEMENT", BOX_X + 3, ty);
    font(false); right(`Page ${page}`, R - 3, ty);

    const facts: [string, string][] = [
      ["Account Ref", d.client.accountRef ?? ""],
      ["Statement Date", day(act?.end ?? d.date)],
      ...(act ? [["Period From", day(act.start)] as [string, string]] : []),
      [act ? "Balance" : "Amount Due", `£${num(act ? act.closing : d.open.total)}`],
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
    const to = [d.client.name, ...partsOf(d.client.address)].slice(0, Math.floor((h - 5) / LH));
    to.forEach((t, i) => { font(i === 0); doc.text((doc.splitTextToSize(t, 104 - TX - 3) as string[])[0], TX, top + 6.5 + i * LH); });

    const hTop = top + h + 10;
    box(L, hTop, R - L, 8);
    font(true); ink();
    for (const c of cols) { if (c.a === "r") right(c.k, c.x, hTop + 5.4); else doc.text(c.k, c.x, hTop + 5.4); }
    return hTop + 8 + 6;
  }

  // The foot: age bands across, then bank details left and what's owed right
  const FOOT = 236;
  let page = 1;
  let y = header(page);
  const row = (cells: string[], desc: string, bold = false) => {
    font(bold);
    const lines = doc.splitTextToSize(desc, detailsWidth) as string[];
    const need = lines.length * LH + 2;
    if (y + need > FOOT - 4) { doc.addPage(); page += 1; y = header(page); font(bold); }
    ink();
    cols.forEach((c, i) => {
      if (c.k === "Details") doc.text(lines, c.x, y, { lineHeightFactor: 1.3 });
      else if (cells[i]) { if (c.a === "r") right(cells[i], c.x, y); else doc.text(cells[i], c.x, y); }
    });
    y += need;
  };

  if (act) {
    row([day(act.start), "", "", "", "", num(act.opening)], "Balance brought forward", true);
    for (const l of act.lines) row([day(l.date), l.number, "", l.debit ? num(l.debit) : "", l.credit ? num(l.credit) : "", num(l.balance)], l.details);
    if (!act.lines.length) { font(false); doc.setTextColor(110, 110, 120); doc.text("Nothing in this period.", 60, y); y += LH + 2; }
    row([day(act.end), "", "", "", "", num(act.closing)], "Balance carried forward", true);
  } else {
    for (const l of d.open.lines) row([day(l.date), l.number, "", day(l.due), num(l.amount), l.paid ? num(l.paid) : "", num(l.left)], l.details);
    if (!d.open.lines.length) { font(false); doc.setTextColor(110, 110, 120); doc.text("Nothing owed. Thank you.", 60, y); y += LH + 2; }
  }

  // Age bands (what's still unpaid, whichever kind of statement)
  const bands: [string, number][] = [["Current", d.open.bands.not_due], ["1–30 days", d.open.bands.d1_30], ["31–60 days", d.open.bands.d31_60], ["61–90 days", d.open.bands.d61_90], ["Over 90", d.open.bands.d90]];
  const bw = (R - L) / bands.length;
  box(L, FOOT, R - L, 14);
  bands.forEach(([k, v], i) => {
    const x = L + i * bw;
    if (i) doc.line(x, FOOT, x, FOOT + 14);
    doc.line(L, FOOT + 6.5, R, FOOT + 6.5);
    ink(); font(true, 8.5); doc.text(k, x + bw / 2, FOOT + 4.6, { align: "center" });
    font(false); doc.text(`£${num(v)}`, x + bw / 2, FOOT + 11.4, { align: "center" });
  });

  // Owed, bottom right
  const owed: [string, string][] = act
    ? [["Balance", num(act.closing)], ["Now Overdue", num(d.open.overdue)]]
    : [["Total Due", num(d.open.total)], ["Now Overdue", num(d.open.overdue)]];
  const ot = FOOT + 20;
  box(BOX_X, ot, R - BOX_X, owed.length * ROW);
  doc.line(BOX_DIV, ot, BOX_DIV, ot + owed.length * ROW);
  owed.forEach(([k, v], i) => {
    const y0 = ot + i * ROW, yy = y0 + ROW / 2 + 1.3;
    if (i) doc.line(BOX_X, y0, R, y0);
    ink(); font(true); doc.text(k, BOX_X + 3, yy); font(false); doc.text("£", BOX_DIV + 3, yy); right(v, R - 3, yy);
  });

  // Bank details, bottom left
  const VX = TX + 30;
  let by = ot + 5;
  const lab = (k: string, v: string) => { ink(); font(true); doc.text(k, TX, by); font(false); doc.text(v, VX, by); by += LH; };
  if (d.bank) {
    lab("Account Name:", d.bank.name);
    if (d.bank.accountNumber) lab("Account No:", d.bank.accountNumber);
    if (d.bank.sortCode) lab("Sort Code:", sortCodeOf(d.bank.sortCode));
    if (d.bank.iban) lab("IBAN:", d.bank.iban);
  }

  if (d.from.companyNumber) {
    const pages = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); font(false, 7.5); doc.setTextColor(120, 120, 130);
      doc.text(`${d.from.name} · Registered in England and Wales no. ${d.from.companyNumber}`, W / 2, H - 10, { align: "center" });
    }
    ink();
  }
  return doc;
}

export const statementFileName = (d: StatementPdfData) =>
  `${d.from.shortName ? `${d.from.shortName} ` : ""}Statement ${(d.activity?.end ?? d.date).slice(0, 10)} - ${d.client.name}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

export async function makeStatementPDF(d: StatementPdfData) {
  const [logo, fonts] = await Promise.all([fetchLogoAsset(d.from.logoUrl ?? undefined), loadInvoiceFonts()]);
  return buildStatementPDF(d, logo, fonts);
}

/** The PDF as base64, to attach to the email. */
export async function statementPdfBase64(d: StatementPdfData) {
  const s = (await makeStatementPDF(d)).output("datauristring");
  return s.slice(s.indexOf(",") + 1);
}
