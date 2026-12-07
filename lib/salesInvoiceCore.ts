// Proper sales invoices (6 Dec 2026): the sums, with no database, so tests and the browser can use
// them. VAT is worked out per rate on the line totals, then rounded to the penny.

export const VAT_RATES = [
  { rate: 20, label: "20%" },
  { rate: 5, label: "5%" },
  { rate: 0, label: "0%" },
  { rate: -1, label: "Exempt" },
] as const;
export const vatLabel = (rate: number) => VAT_RATES.find(v => v.rate === rate)?.label ?? `${rate}%`;

export type LineIn = { description: string; quantity: number; unitPrice: number; vatRate: number; nominalCode?: string | null };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const lineNet = (l: { quantity: number; unitPrice: number }) => r2((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0));

/** Net, VAT and the VAT split by rate for a set of lines. */
export function lineTotals(lines: LineIn[]) {
  const byRate = new Map<number, { net: number; vat: number }>();
  for (const l of lines) {
    const rate = VAT_RATES.some(v => v.rate === l.vatRate) ? l.vatRate : 20;
    const g = byRate.get(rate) ?? { net: 0, vat: 0 };
    g.net = r2(g.net + lineNet(l));
    byRate.set(rate, g);
  }
  let net = 0, vat = 0;
  const split = [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([rate, g]) => {
    g.vat = rate > 0 ? r2(g.net * rate / 100) : 0;
    net = r2(net + g.net); vat = r2(vat + g.vat);
    return { rate, label: vatLabel(rate), net: g.net, vat: g.vat };
  });
  return { net, vat, gross: r2(net + vat), split };
}

/** Clean lines from a form: a description, numbers, and a known VAT rate; blank lines dropped. */
export function cleanLines(raw: unknown): LineIn[] | { error: string } {
  if (!Array.isArray(raw)) return [];
  const out: LineIn[] = [];
  for (const x of raw.slice(0, 200)) {
    const o = (x ?? {}) as Record<string, unknown>;
    const description = typeof o.description === "string" ? o.description.trim().slice(0, 500) : "";
    const quantity = Number(o.quantity ?? 1), unitPrice = Number(o.unitPrice ?? 0), vatRate = Number(o.vatRate ?? 20);
    if (!description && !unitPrice) continue;
    if (!description) return { error: "Each line needs a description" };
    if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice) || Math.abs(quantity) > 1e6 || Math.abs(unitPrice) > 1e8) return { error: `Check the numbers on "${description}"` };
    if (!VAT_RATES.some(v => v.rate === vatRate)) return { error: `Pick a VAT rate for "${description}"` };
    // Sage nominal code for the line (7 Dec 2026): checked against the list by the route
    const code = o.nominalCode === undefined || o.nominalCode === null ? "" : String(o.nominalCode).trim();
    if (code && !/^\d{4,8}$/.test(code)) return { error: `"${code}" on "${description}" isn't a nominal code` };
    out.push({ description, quantity, unitPrice, vatRate, nominalCode: code || null });
  }
  return out;
}

/** The invoice number: the prefix, then the number. */
export const formatNumber = (prefix: string, n: number) => `${prefix}${n}`;

/** What's still to pay on an invoice. */
export const balanceOf = (inv: { netAmount: number; vatAmount: number; paidAmount?: number | null; status?: string }) =>
  inv.status === "paid" ? 0 : Math.max(0, r2(inv.netAmount + inv.vatAmount - (inv.paidAmount ?? 0)));

/** Sort code as 12-34-56 when it's six digits. */
export function sortCodeOf(s: string | null | undefined) {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length === 6 ? `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}` : (s ?? "").trim();
}
