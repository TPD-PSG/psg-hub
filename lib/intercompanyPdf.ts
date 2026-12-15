// Inter-company statement (stage 4, 11 Dec 2026): one month's charges both ways as an A4 PDF, drawn in
// the browser like the other statements. Both companies' details, each way's lines with VAT, the totals,
// the net and who owes whom, and who approved it.
import jsPDF from "jspdf";
import { drawPsgLogo, fetchLogoAsset, pdfSafe, type LogoAsset } from "@/lib/exports";
import { loadInvoiceFonts, type InvoiceFonts } from "@/lib/salesInvoicePdf";
import { CO_SHORT, monthName, other, totals, type Co, type Partner } from "@/lib/intercompanyCore";

type Party = { name: string; shortName: string | null; address: string | null; companyNumber: string | null; vatNumber: string | null; logoUrl: string | null };
export type IcStatementData = {
  month: string; status: string;
  partner?: Partner; // the other company of the pair (Apps stage 7); none = TWS, as before
  parties: Partial<Record<Co, Party>> & { PSG: Party };
  lines: { from: string; name: string; detail: string | null; base: number | null; percent: number | null; net: number; vatRate: number; vat: number; excluded?: boolean; note?: string | null }[];
  approvals: Partial<Record<Co, { by: string | null; at: string } | null>>;
  dueDate: string | null;
  numbers?: { psgSalesNo: string | null; twsPurchaseNo: string | null; twsSalesNo: string | null; psgPurchaseNo: string | null; contraRef: string | null };
};

const num = (n: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" }) : "");
const parts = (s: string | null | undefined) => (s ?? "").split(/\n|,\s*/).map(x => x.trim()).filter(Boolean);

const L = 14, R = 196, H = 297;

export function buildIcStatement(d: IcStatementData, logo?: LogoAsset, fonts?: InvoiceFonts | null): jsPDF {
  const doc = pdfSafe(new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }));
  let FACE = "helvetica";
  if (fonts) {
    doc.addFileToVFS("DejaVuSans.ttf", fonts.regular); doc.addFont("DejaVuSans.ttf", "DejaVu", "normal");
    doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold); doc.addFont("DejaVuSans-Bold.ttf", "DejaVu", "bold");
    FACE = "DejaVu";
  }
  const font = (bold: boolean, size = 9) => { doc.setFont(FACE, bold ? "bold" : "normal"); doc.setFontSize(size); };
  const ink = () => doc.setTextColor(20, 20, 25);
  const grey = () => doc.setTextColor(95, 95, 105);
  const rule = (y: number, w = 0.2) => { doc.setLineWidth(w); doc.setDrawColor(60, 60, 70); doc.line(L, y, R, y); };
  const right = (t: string, x: number, y: number) => doc.text(t, x, y, { align: "right" });
  const lines = d.lines.filter(l => !l.excluded);
  const P: Partner = d.partner ?? "TWS";
  const t = totals(lines, P);
  const party = (c: Co): Party => d.parties[c] ?? { name: CO_SHORT[c], shortName: CO_SHORT[c], address: null, companyNumber: null, vatNumber: null, logoUrl: null };
  const sh = (c: Co) => party(c).shortName ?? CO_SHORT[c];

  // Title and logo
  ink(); font(true, 15);
  doc.text("Inter-company statement", L, 20);
  font(false, 10); grey();
  doc.text(`${monthName(d.month)}${d.status === "draft" ? " · DRAFT, not yet approved by both companies" : ""}`, L, 26);
  if (logo) {
    const aspect = logo.w / logo.h; let lw = 40, lh = lw / aspect;
    if (lh > 22) { lh = 22; lw = lh * aspect; }
    drawPsgLogo(doc, logo, R - lw, 10, lw, lh);
  }

  // The two companies
  let y = 36;
  const partyBox = (c: Co, x: number) => {
    const p = party(c);
    let yy = y;
    ink(); font(true, 9); doc.text(p.name, x, yy); yy += 4.2;
    font(false, 8.5);
    for (const a of parts(p.address)) { doc.text(a, x, yy); yy += 3.9; }
    grey();
    if (p.companyNumber) { doc.text(`Company no. ${p.companyNumber}`, x, yy); yy += 3.9; }
    if (p.vatNumber) { doc.text(`VAT reg. ${p.vatNumber}`, x, yy); yy += 3.9; }
    return yy;
  };
  y = Math.max(partyBox("PSG", L), partyBox(P, 108)) + 4;
  rule(y, 0.4);
  y += 7;

  const cols = { charge: L, what: 60, net: 140, vat: 165, gross: R };
  const ensure = (need: number) => { if (y + need > H - 18) { doc.addPage(); y = 18; } };
  const section = (c: Co) => {
    const ls = lines.filter(l => l.from === c);
    ensure(20);
    ink(); font(true, 10.5);
    doc.text(`${sh(c)} charges ${sh(other(c, P))}`, L, y);
    y += 5.5;
    font(true, 8); grey();
    doc.text("Charge", cols.charge, y); doc.text("What", cols.what, y); right("Net", cols.net, y); right("VAT", cols.vat, y); right("Total", cols.gross, y);
    y += 1.6; rule(y); y += 4.2;
    ink();
    if (!ls.length) { font(false, 8.5); grey(); doc.text("Nothing this month.", L, y); y += 5; }
    for (const l of ls) {
      font(false, 8.5);
      const what = [l.percent != null && l.base != null ? `${l.percent}% of £${num(l.base)}` : null, l.detail, l.note].filter(Boolean).join(" · ");
      const nameLines = doc.splitTextToSize(l.name, cols.what - cols.charge - 3) as string[];
      const whatLines = doc.splitTextToSize(what, cols.net - 22 - cols.what) as string[];
      const rows = Math.max(nameLines.length, whatLines.length, 1);
      ensure(rows * 3.9 + 2);
      ink(); doc.text(nameLines, cols.charge, y);
      grey(); doc.text(whatLines, cols.what, y);
      ink(); right(num(l.net), cols.net, y); right(`${num(l.vat)}`, cols.vat, y); right(num(l.net + l.vat), cols.gross, y);
      y += rows * 3.9 + 1.4;
    }
    const s = c === "PSG" ? t.psg : t.tws;
    ensure(8);
    rule(y - 1.8); y += 2.6;
    font(true, 9); ink();
    doc.text("Total", cols.charge, y); right(num(s.net), cols.net, y); right(num(s.vat), cols.vat, y); right(num(s.gross), cols.gross, y);
    y += 9;
  };
  section("PSG");
  section(P);

  // The net
  ensure(40);
  rule(y - 3, 0.4);
  font(false, 9.5); ink();
  const row = (k: string, v: string, bold = false) => { font(bold, bold ? 10.5 : 9.5); doc.text(k, L, y); right(v, R, y); y += 6; };
  row(`${sh("PSG")} charges ${sh(P)} (inc. VAT)`, `£${num(t.psg.gross)}`);
  row(`${sh(P)} charges ${sh("PSG")} (inc. VAT)`, `£${num(t.tws.gross)}`);
  row(t.owes ? `Net: ${sh(t.owes)} pays ${sh(other(t.owes, P))}` : "Net", `£${num(t.netDue)}`, true);
  font(false, 8.5); grey();
  doc.text("One invoice each way in each company's Sage, set against each other, so only the net amount is paid.", L, y); y += 4.5;
  if (d.dueDate) { doc.text(`Due by ${day(d.dueDate)}.`, L, y); y += 4.5; }
  y += 3;
  font(true, 9); ink(); doc.text("Approved", L, y); y += 4.6;
  font(false, 8.5);
  for (const c of ["PSG", P] as Co[]) {
    const a = d.approvals[c];
    doc.text(`${party(c).name}: ${a ? `${a.by ?? "?"}, ${day(a.at)}` : "not yet"}`, L, y); y += 4.2;
  }

  const nums = d.numbers;
  if (nums && Object.values(nums).some(Boolean)) {
    y += 3; ensure(30);
    font(true, 9); ink(); doc.text("Invoiced in Sage", L, y); y += 4.6;
    font(false, 8.5);
    const ps = CO_SHORT[P];
    for (const [k, label] of [["psgSalesNo", `PSG sales invoice to ${ps}`], ["twsPurchaseNo", `${ps} purchase invoice`], ["twsSalesNo", `${ps} sales invoice to PSG`], ["psgPurchaseNo", "PSG purchase invoice"], ["contraRef", "Contra"]] as const) {
      if (nums[k]) { doc.text(`${label}: ${nums[k]}`, L, y); y += 4.2; }
    }
  }

  // Page numbers
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); font(false, 7.5); grey(); right(`Page ${i} of ${n}`, R, H - 8); doc.text(`Inter-company statement · ${monthName(d.month)}`, L, H - 8); }
  return doc;
}

export const icStatementName = (d: IcStatementData) => `Inter-company statement ${d.month} PSG-${d.partner === "TKN" ? "Ticketnest" : "TWS"}${d.status === "draft" ? " DRAFT" : ""}.pdf`;

export async function makeIcStatement(d: IcStatementData) {
  const [logo, fonts] = await Promise.all([fetchLogoAsset(d.parties.PSG.logoUrl ?? undefined), loadInvoiceFonts()]);
  return buildIcStatement(d, logo, fonts);
}
