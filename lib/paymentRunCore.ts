// Payment runs (6 Dec 2026): the plain rules, with no database, so tests can call them directly.
// A run is a batch of approved supplier invoices Finance pays together: grouped by supplier, one
// bank payment and one remittance email each.

export type RunLine = {
  invoiceId: number; supplierId: number | null; party: string; reference: string | null;
  issueDate: Date | string | null; dueDate: Date | string | null; amount: number; email: string | null;
};
export type SupplierGroup = { key: string; supplierId: number | null; party: string; email: string | null; total: number; lines: RunLine[] };

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Which supplier a line belongs to: its supplier record, else the name typed on the invoice. */
export const groupKey = (l: { supplierId: number | null; party: string }) =>
  l.supplierId ? `s:${l.supplierId}` : `p:${l.party.trim().toLowerCase().replace(/\s+/g, " ")}`;

/** Lines grouped by supplier, biggest total first; each supplier's invoices oldest first. */
export function bySupplier(lines: RunLine[]): SupplierGroup[] {
  const m = new Map<string, SupplierGroup>();
  for (const l of lines) {
    const k = groupKey(l);
    const g = m.get(k) ?? { key: k, supplierId: l.supplierId, party: l.party, email: null, total: 0, lines: [] };
    g.lines.push(l);
    g.total = r2(g.total + l.amount);
    if (!g.email && l.email) g.email = l.email;
    m.set(k, g);
  }
  const t = (d: Date | string | null) => (d ? new Date(d).getTime() : 0);
  for (const g of m.values()) g.lines.sort((a, b) => t(a.issueDate) - t(b.issueDate) || a.invoiceId - b.invoiceId);
  return [...m.values()].sort((a, b) => b.total - a.total || a.party.localeCompare(b.party));
}

/** Ticked to start with: due on or before the pay date (or with no due date). */
export const dueBy = (dueDate: Date | string | null, payOn: Date | string) =>
  !dueDate || new Date(dueDate).toISOString().slice(0, 10) <= new Date(payOn).toISOString().slice(0, 10);

/** What can go on a run for one invoice: what's left to pay, never more. */
export function amountFor(want: number | null | undefined, left: number) {
  const l = r2(Math.max(0, left));
  if (want == null || !Number.isFinite(want)) return l;
  return r2(Math.min(Math.max(0, want), l));
}

const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
const short = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The remittance email Finance checks before it goes. */
export function remittanceEmail(g: SupplierGroup, payOn: Date | string, company: string) {
  const subject = `Remittance advice from ${company}: ${money(g.total)} paid ${short(payOn)}`;
  const rows = g.lines.map(l => `${l.reference ? `Invoice ${l.reference}` : "Invoice (no number)"}${l.issueDate ? ` dated ${short(l.issueDate)}` : ""}: ${money(l.amount)}`);
  const body = [
    `Dear ${g.party},`,
    `We have paid you ${money(g.total)} by bank transfer on ${day(payOn)}, for:`,
    rows.join("\n"),
    `Total paid: ${money(g.total)}`,
    `If anything doesn't match, please reply to this email.`,
    `Kind regards,\n${company} accounts`,
  ].join("\n\n");
  return { subject, body };
}
