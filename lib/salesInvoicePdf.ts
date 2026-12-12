// A sales invoice or credit note as a portrait A4 PDF, laid out like the Sage 50 invoices PSG
// already sends (6 Dec 2026): our details top left, the logo top right, the client in a box, the
// number / date / order no / account ref in a box, the lines with VAT per line, then bank details and
// the due date bottom left and the totals bottom right. Set in DejaVu Sans (a free near-twin of the
// Verdana Sage uses; public/fonts). Drafts are marked DRAFT.
import jsPDF from "jspdf";
import { drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { lineTotals, sortCodeOf } from "@/lib/salesInvoiceCore";
import type { InvoicePdfData } from "@/lib/salesInvoices";
import { CURRENCIES, fromGbp, isCurrency } from "@/lib/currencyCore";

/** The invoice font's files as base64 (regular and bold). Without them it falls back to Helvetica. */
export type InvoiceFonts = { regular: string; bold: string } | null;

const num = (n: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "");
const partsOf = (s: string | null | undefined) => (s ?? "").split(/\n|,\s*/).map(x => x.trim()).filter(Boolean);

const W = 210, H = 297;
const L = 12, R = 198;          // outer edges of the boxes
const TX = 16;                  // text left edge, inside the boxes
const BOX_X = 124, BOX_DIV = 162; // the facts and totals boxes, and the line between label and value
const ROW = 7.6;                // a row in those boxes
const SIZE = 9.5;               // one text size for everything but the title
const LH = 4.3;                 // line height at that size
const BOTTOM = 268;             // foot of the totals box
// Columns in the lines (right edges for figures)
const COL = { qty: 25, desc: 29, unit: 118, disc: 136, net: 157, vatPc: 174, vat: 195 };

export function buildInvoicePDF(d: InvoicePdfData, logo?: LogoAsset, fonts?: InvoiceFonts): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  let FACE = "helvetica";
  if (fonts) {
    doc.addFileToVFS("DejaVuSans.ttf", fonts.regular); doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
    doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");
    FACE = "DejaVu";
  }
  const credit = d.kind === "credit";
  // Another currency (13 Dec 2026): every figure in it at the invoice's rate, with the VAT in pounds too
  const fx = isCurrency(d.currency) && d.currency !== "GBP" && d.exchangeRate ? { code: d.currency, sym: CURRENCIES[d.currency], rate: d.exchangeRate } : null;
  const cx = (n: number) => fx ? fromGbp(n, fx.rate) : n;
  const symbol = fx ? (fonts ? fx.sym : fx.code) : "£"; // Helvetica has no € glyph
  const ink = () => doc.setTextColor(20, 20, 25);
  const font = (bold: boolean, size = SIZE) => { doc.setFont(FACE, bold ? "bold" : "normal"); doc.setFontSize(size); };
  const rule = () => { doc.setLineWidth(0.3); doc.setDrawColor(60, 60, 70); };
  const box = (x: number, y: number, w: number, h: number) => { rule(); doc.roundedRect(x, y, w, h, 1.5, 1.5, "S"); };
  const right = (t: string, x: number, y: number) => doc.text(t, x, y, { align: "right" });

  // The labelled boxes (facts top right, totals bottom right)
  function table(rows: [string, string][], top: number, money: boolean) {
    const h = rows.length * ROW;
    box(BOX_X, top, R - BOX_X, h);
    doc.line(BOX_DIV, top, BOX_DIV, top + h);
    rows.forEach(([k, v], i) => {
      const y0 = top + i * ROW, ty = y0 + ROW / 2 + 1.3;
      if (i) doc.line(BOX_X, y0, R, y0);
      ink(); font(true); doc.text(k, BOX_X + 3, ty);
      font(false);
      if (money) { doc.text(symbol, BOX_DIV + 3, ty); right(v, R - 3, ty); }
      else doc.text((doc.splitTextToSize(v, R - BOX_DIV - 6) as string[])[0] ?? "", BOX_DIV + 3, ty);
    });
    return top + h;
  }

  // Top of each page: our details, logo, title, client box, facts box, the lines' heading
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

    // Title line
    const ty = 58;
    font(true, 12); doc.text(credit ? "CREDIT NOTE" : "INVOICE", BOX_X + 3, ty);
    font(false); right(`Page ${page}`, R - 3, ty);
    if (!d.number) { doc.setTextColor(190, 30, 30); font(true); doc.text("DRAFT: NOT YET ISSUED", TX, ty); ink(); }

    // Facts box, then the client box the same height
    const facts: [string, string][] = [
      [credit ? "Credit Note No" : "Invoice No", d.number ?? "Draft"],
      [credit ? "Credit Note Date" : "Invoice Date", day(d.issueDate)],
      ...(credit ? [["Against Invoice", d.creditFor ?? ""] as [string, string]] : []),
      ["Order No", d.reference ?? ""],
      ["Account Ref", d.to.accountRef ?? ""],
    ];
    const top = 62;
    const factsEnd = table(facts, top, false);
    box(L, top, 104 - L, factsEnd - top);
    ink(); font(false);
    const to = [d.to.name, ...partsOf(d.to.address)].slice(0, Math.floor((factsEnd - top - 5) / LH));
    to.forEach((t, i) => { font(i === 0); doc.text((doc.splitTextToSize(t, 104 - TX - 3) as string[])[0], TX, top + 6.5 + i * LH); });

    // Lines heading
    const hTop = factsEnd + 10;
    box(L, hTop, R - L, 8);
    font(true); ink();
    const hy = hTop + 5.4;
    right("Qty", COL.qty, hy);
    doc.text("Description", COL.desc, hy);
    right("Unit Price", COL.unit, hy);
    right("Disc", COL.disc, hy);
    right("Net Amt", COL.net, hy);
    right("VAT %", COL.vatPc, hy);
    right("VAT", COL.vat, hy);
    return hTop + 8 + 6;
  }

  // The totals box sits bottom right and grows upwards when something's been paid; the note
  // Finance sets goes just above it, and the lines stop above that
  const fxLines = d.lines.map(l => ({ ...l, unitPrice: fx ? Math.round(l.unitPrice * fx.rate * 10000) / 10000 : l.unitPrice }));
  const t = d.lines.length ? lineTotals(fxLines) : { net: cx(d.netAmount), vat: cx(d.vatAmount), gross: cx(d.netAmount) + cx(d.vatAmount) };
  const rows: [string, string][] = [
    ["Total Net", num(t.net)],
    ["Total VAT", num(t.vat)],
    [credit ? "Credit Total" : "Invoice Total", num(t.gross)],
  ];
  if (!credit && d.paidAmount > 0) {
    rows.push(["Paid", num(cx(d.paidAmount))]);
    rows.push(["Left to Pay", num(Math.max(0, t.gross - cx(d.paidAmount)))]);
  }
  const tt = BOTTOM - rows.length * ROW;
  font(false, 8);
  const fxNote = fx ? `Amounts in ${fx.code} at ${fx.code} ${fx.rate} to £1. VAT in sterling: £${num(d.vatAmount)} (net £${num(d.netAmount)}, total £${num(d.netAmount + d.vatAmount)}).` : null;
  const note = [...(fxNote ? (doc.splitTextToSize(fxNote, R - L - 4) as string[]) : []), ...(d.footer ? (doc.splitTextToSize(d.footer, R - L - 4) as string[]) : [])].slice(0, fx ? 4 : 3);
  const noteTop = tt - 6 - note.length * 3.6;
  const linesBottom = noteTop - 3;

  // The lines (an invoice typed in as one figure prints as one line); figures sit on the first line
  const lines = d.lines.length ? fxLines : [{
    description: d.description, quantity: 1, unitPrice: cx(d.netAmount),
    vatRate: d.netAmount > 0 ? Math.round((d.vatAmount / d.netAmount) * 100) : 0,
  }];
  let page = 1;
  let y = header(page);
  for (const l of lines) {
    font(false);
    const desc = doc.splitTextToSize(l.description || "", COL.unit - COL.desc - 24) as string[];
    const need = desc.length * LH + 2.5;
    if (y + need > linesBottom) { doc.addPage(); page += 1; y = header(page); }
    ink(); font(false);
    const net = Math.round(l.quantity * l.unitPrice * 100) / 100;
    const vat = l.vatRate > 0 ? Math.round(net * l.vatRate) / 100 : 0;
    right(num(l.quantity), COL.qty, y);
    doc.text(desc, COL.desc, y, { lineHeightFactor: 1.3 });
    right(num(l.unitPrice), COL.unit, y);
    right(num(0), COL.disc, y);
    right(num(net), COL.net, y);
    right(l.vatRate < 0 ? "Exempt" : num(l.vatRate), COL.vatPc, y);
    right(num(vat), COL.vat, y);
    y += need;
  }

  // Note above the bottom block, if Finance has set one
  if (note.length) {
    font(false, 8); doc.setTextColor(80, 80, 90);
    doc.text(note, TX, noteTop + 3, { lineHeightFactor: 1.25 });
    ink();
  }

  // Totals, bottom right
  table(rows, tt, true);

  // Bank details and due date, bottom left
  const VX = TX + 30;
  const lab = (k: string, v: string, yy: number) => { ink(); font(true); doc.text(k, TX, yy); font(false); doc.text(v, VX, yy); };
  let by = tt + 5;
  if (!credit && d.bank) {
    lab("Account Name:", d.bank.name, by); by += LH;
    if (d.bank.accountNumber) { lab("Account No:", d.bank.accountNumber, by); by += LH; }
    if (d.bank.sortCode) { lab("Sort Code:", sortCodeOf(d.bank.sortCode), by); by += LH; }
    if (d.bank.iban) { lab("IBAN:", d.bank.iban, by); by += LH; }
    by += LH * 0.7;
  }
  else if (!credit) {
    // Can't be issued without them (see the issue route); a draft says what's missing
    doc.setTextColor(190, 30, 30); font(true); doc.text("Bank details missing:", TX, by);
    font(false); doc.text("add them under Finance › Sales › Invoice settings", TX, by + LH); ink();
    by += LH * 2.7;
  }
  if (!credit && d.dueDate) lab("Due Date:", day(d.dueDate), by);

  // Company number at the very foot, small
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

// Named like the Sage ones: "PSG INV3145 - Hackney Empire Trading Limited.pdf"
const fileName = (d: InvoicePdfData) =>
  `${d.from.shortName ? `${d.from.shortName} ` : ""}${d.kind === "credit" ? "CN" : "INV"}${d.number ?? " DRAFT"} - ${d.to.name}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

// The font files, fetched once per page visit
let fontsLoading: Promise<InvoiceFonts> | null = null;
async function toBase64(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("font");
  const bytes = new Uint8Array(await r.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function loadInvoiceFonts(): Promise<InvoiceFonts> {
  fontsLoading ??= Promise.all([toBase64("/fonts/DejaVuSans.ttf"), toBase64("/fonts/DejaVuSans-Bold.ttf")])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch(() => { fontsLoading = null; return null; });
  return fontsLoading;
}

async function build(id: number, url = `/api/invoices/${id}/pdf`) {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't load the invoice");
  const d = (await r.json()) as InvoicePdfData;
  // PSG's logo, or the company's own (its own template); never PSG's on another company's invoice
  const [logo, fonts] = await Promise.all([d.from.logoUrl || !d.from.own ? fetchLogoAsset(d.from.logoUrl ?? undefined) : Promise.resolve(undefined), loadInvoiceFonts()]);
  return { d, doc: buildInvoicePDF(d, logo, fonts) };
}

/** `url` lets a client login fetch its own invoice (storage, 10 Dec 2026); staff use the Finance route. */
export async function downloadInvoicePDF(id: number, url?: string) {
  const { d, doc } = await build(id, url);
  doc.save(fileName(d));
}

/** The PDF as base64, to attach to the email. */
export async function invoicePdfBase64(id: number) {
  const { doc } = await build(id);
  const s = doc.output("datauristring");
  return s.slice(s.indexOf(",") + 1);
}
