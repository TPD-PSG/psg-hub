// A sales invoice or credit note as a portrait A4 PDF, laid out like the Sage 50 invoices PSG
// already sends (6 Dec 2026): our address and VAT number top left, the logo top right, the client
// in a box, the number / date / order no / account ref in a box, the lines with VAT per line, then
// bank details and the due date bottom left and the totals bottom right. Drafts are marked DRAFT.
import jsPDF from "jspdf";
import { drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { lineTotals, sortCodeOf } from "@/lib/salesInvoiceCore";
import type { InvoicePdfData } from "@/lib/salesInvoices";

const num = (n: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "");
const partsOf = (s: string | null | undefined) => (s ?? "").split(/\n|,\s*/).map(x => x.trim()).filter(Boolean);

const W = 210, H = 297;
const L = 10.2, R = 199.6;            // outer edges of the boxes
const TX = 15.3;                      // text left edge
const BOX_X = 123.8, BOX_DIV = 164.7; // the facts and totals boxes
const ROW = 7.9;
const LINES_TOP = 105.5;
const BOTTOM = 266;                   // foot of the totals box

export function buildInvoicePDF(d: InvoicePdfData, logo?: LogoAsset): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  const credit = d.kind === "credit";
  const ink = () => doc.setTextColor(0, 0, 0);
  const font = (bold: boolean, size = 10) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); };
  doc.setLineWidth(0.35); doc.setDrawColor(0, 0, 0);

  // Top of each page: our details, logo, title, client box, facts box, the lines' heading
  function header(page: number) {
    ink(); font(false, 10.5);
    let y = 12.3;
    for (const t of [d.from.name, ...partsOf(d.from.address)]) { doc.text(t, TX, y); y += 4.45; }
    y += 4.45;
    if (d.from.phone) { doc.text(`Tel:  ${d.from.phone}`, TX, y); y += 4.3; }
    if (d.from.email) { doc.text(`Email: ${d.from.email}`, TX, y); y += 4.3; }
    if (d.from.vatNumber) {
      font(true, 10.5); doc.text("VAT Reg No:", TX, y);
      const w = doc.getTextWidth("VAT Reg No:") + 1.8;
      font(false, 10.5); doc.text(d.from.vatNumber, TX + w, y);
    }

    if (logo) {
      const aspect = logo.w / logo.h; let lw = 60.4, lh = lw / aspect;
      if (lh > 37.5) { lh = 37.5; lw = lh * aspect; }
      drawPsgLogo(doc, logo, R - lw, 10.6, lw, lh);
    }

    font(true, 11); doc.text(credit ? "CREDIT NOTE" : "INVOICE", 126.7, 57.2);
    doc.text("Page", 167.6, 57.2); font(false, 11); doc.text(String(page), 167.6 + doc.getTextWidth("Page  ") + 1, 57.2);
    if (!d.number) { doc.setTextColor(200, 40, 40); font(true, 11); doc.text("DRAFT: NOT YET ISSUED", TX, 57.2); ink(); }

    // Client box
    doc.roundedRect(L, 60.3, 104 - L, 31.6, 1.2, 1.2, "S");
    font(false, 10.5);
    const to = [d.to.name, ...partsOf(d.to.address)].slice(0, 6);
    to.forEach((t, i) => doc.text(doc.splitTextToSize(t, 84)[0], TX, 67 + i * 4.3));

    // Facts box
    const facts: [string, string][] = [
      [credit ? "Credit Note No" : "Invoice No", d.number ?? "Draft"],
      [credit ? "Credit Note Date" : "Invoice Date", day(d.issueDate)],
      ...(credit ? [["Against Invoice", d.creditFor ?? ""] as [string, string]] : []),
      ["Order No", d.reference ?? ""],
      ["Account Ref", d.to.accountRef ?? ""],
    ];
    const fh = facts.length * ROW;
    doc.roundedRect(BOX_X, 60.3, R - BOX_X, fh, 1.2, 1.2, "S");
    doc.line(BOX_DIV, 60.3, BOX_DIV, 60.3 + fh);
    facts.forEach(([k, v], i) => {
      const y0 = 60.3 + i * ROW;
      if (i) doc.line(BOX_X, y0, R, y0);
      font(true, 10.5); doc.text(k, 126.7, y0 + 5.4);
      font(false, 10.5); doc.text(doc.splitTextToSize(v, R - BOX_DIV - 5)[0] ?? "", 168.5, y0 + 5.4);
    });

    // Lines heading
    const top = Math.max(LINES_TOP, 60.3 + fh + 8);
    doc.roundedRect(L, top, R - L, 7.7, 1.2, 1.2, "S");
    font(true, 10.5);
    const hy = top + 5.2;
    doc.text("Quantity", 13.6, hy);
    doc.text("Description", 31.7, hy);
    doc.text("Unit Price", 127, hy, { align: "right" });
    doc.text("Disc Amt", 146, hy, { align: "right" });
    doc.text("Net Amt", 167, hy, { align: "right" });
    doc.text("VAT %", 170, hy);
    doc.text("VAT", 198, hy, { align: "right" });
    return top + 7.7 + 4.5;
  }

  // The lines (an invoice typed in as one figure prints as one line)
  const lines = d.lines.length ? d.lines : [{
    description: d.description, quantity: 1, unitPrice: d.netAmount,
    vatRate: d.netAmount > 0 ? Math.round((d.vatAmount / d.netAmount) * 100) : 0,
  }];
  // The totals box sits bottom right and grows upwards when something's been paid; the note
  // Finance sets goes just above it, and the lines stop above that
  const t = d.lines.length ? lineTotals(d.lines) : { net: d.netAmount, vat: d.vatAmount, gross: d.netAmount + d.vatAmount };
  const rows: [string, string][] = [
    ["Total Net Amount", num(t.net)],
    ["Total Tax Amount", num(t.vat)],
    [credit ? "Credit Note Total" : "Invoice Total", num(t.gross)],
  ];
  if (!credit && d.paidAmount > 0) {
    rows.push(["Paid / Credited", num(d.paidAmount)]);
    rows.push(["Left to Pay", num(Math.max(0, t.gross - d.paidAmount))]);
  }
  const tt = BOTTOM - rows.length * ROW;
  font(false, 8.5);
  const note = d.footer ? (doc.splitTextToSize(d.footer, R - L - 4) as string[]).slice(0, 3) : [];
  const noteTop = tt - 5 - note.length * 3.6;
  const linesBottom = noteTop - 3;

  let page = 1;
  let y = header(page);
  for (const l of lines) {
    font(false, 10.5);
    const desc = doc.splitTextToSize(l.description || "", 92) as string[];
    const need = desc.length * 4.3 + 4.6 + 3.4;
    if (y + need > linesBottom) { doc.addPage(); page += 1; y = header(page); }
    ink(); font(false, 10.5);
    doc.text(num(l.quantity), 28.7, y, { align: "right" });
    doc.text(desc, 31.7, y, { lineHeightFactor: 1.18 });
    const vy = y + desc.length * 4.3 + 0.3;
    const net = Math.round(l.quantity * l.unitPrice * 100) / 100;
    const vat = l.vatRate > 0 ? Math.round(net * l.vatRate) / 100 : 0;
    doc.text(num(l.unitPrice), 127, vy, { align: "right" });
    doc.text(num(0), 146, vy, { align: "right" });
    doc.text(num(net), 167, vy, { align: "right" });
    doc.text(l.vatRate < 0 ? "Exempt" : num(l.vatRate), 170, vy);
    doc.text(num(vat), 198, vy, { align: "right" });
    y = vy + 4.6 + 3.4;
  }

  // Note above the bottom block, if Finance has set one
  if (note.length) {
    font(false, 8.5); doc.setTextColor(60, 60, 70);
    doc.text(note, 12.8, noteTop + 3, { lineHeightFactor: 1.2 });
    ink();
  }

  // Totals box, bottom right
  doc.roundedRect(BOX_X, tt, R - BOX_X, BOTTOM - tt, 1.2, 1.2, "S");
  doc.line(BOX_DIV, tt, BOX_DIV, BOTTOM);
  rows.forEach(([k, v], i) => {
    const y0 = tt + i * ROW;
    if (i) doc.line(BOX_X, y0, R, y0);
    font(true, 10.5); doc.text(k, 126, y0 + 5.4);
    font(false, 10.5); doc.text("£", 168.9, y0 + 5.4); doc.text(v, 197.7, y0 + 5.4, { align: "right" });
  });

  // Bank details and due date, bottom left
  const lab = (k: string, v: string, yy: number) => { font(true, 10.5); doc.text(k, 12.8, yy); font(false, 10.5); doc.text(v, 40.9, yy); };
  let by = tt + 2.6;
  if (!credit && d.bank) {
    lab("Account Name:", d.bank.name, by); by += 4;
    if (d.bank.accountNumber) { lab("Account No:", d.bank.accountNumber, by); by += 4; }
    if (d.bank.sortCode) { lab("Sort Code:", sortCodeOf(d.bank.sortCode), by); by += 4; }
    if (d.bank.iban) { lab("IBAN:", d.bank.iban, by); by += 4; }
    by += 4;
  }
  if (!credit && d.dueDate) lab("Due Date:", day(d.dueDate), by);

  // Company number at the very foot, small
  if (d.from.companyNumber) {
    const pages = (doc.internal as typeof doc.internal & { getNumberOfPages(): number }).getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i); font(false, 7.5); doc.setTextColor(120, 120, 130);
      doc.text(`${d.from.name} · Registered in England and Wales no. ${d.from.companyNumber}`, W / 2, H - 8, { align: "center" });
    }
    ink();
  }
  return doc;
}

// Named like the Sage ones: "PSG INV3145 - Hackney Empire Trading Limited.pdf"
const fileName = (d: InvoicePdfData) =>
  `${d.from.shortName ? `${d.from.shortName} ` : ""}${d.kind === "credit" ? "CN" : "INV"}${d.number ?? " DRAFT"} - ${d.to.name}.pdf`.replace(/[\\/:*?"<>|]/g, "-");

async function build(id: number) {
  const r = await fetch(`/api/invoices/${id}/pdf`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't load the invoice");
  const d = (await r.json()) as InvoicePdfData;
  const logo = await fetchLogoAsset(d.from.logoUrl ?? undefined);
  return { d, doc: buildInvoicePDF(d, logo) };
}

export async function downloadInvoicePDF(id: number) {
  const { d, doc } = await build(id);
  doc.save(fileName(d));
}

/** The PDF as base64, to attach to the email, with the file name to give it. */
export async function invoicePdfBase64(id: number) {
  const { doc } = await build(id);
  const s = doc.output("datauristring");
  return s.slice(s.indexOf(",") + 1);
}
