// Expenses read from a freelancer's emailed invoice (11 Dec 2026): the rules, free of the database
// so tests can check them.
//   When a freelancer's invoice comes in, the reader also picks out the expense lines it lists (train
//   fares, mileage, parking and so on: not the work itself). Finance tick the ones to add and they
//   become approved crew expenses on that booking, paid on that invoice. Mileage is paid at the Hub's
//   own rate, not the rate on the invoice, and any difference is shown. Nothing is made up: a line is
//   only what the invoice says.
import { KINDS, type ExpenseKind, mileageAmount } from "./crewExpensesCore.ts";

export type InvoiceExpenseLine = {
  kind: ExpenseKind;
  description: string;
  date: string | null; // YYYY-MM-DD
  fromPlace: string | null;
  toPlace: string | null;
  miles: number | null; // mileage: the miles charged on the line, as written
  amount: number | null; // what the invoice charges for the line
  addedId?: number | null; // the crew expense it became
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const num = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[£,\s]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 && n <= max ? round2(n) : null;
};
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) ? v : null);

/** Tidy what the reader sent: drop anything that isn't a usable expense line. At most 30 lines. */
export function cleanLines(raw: unknown): InvoiceExpenseLine[] {
  if (!Array.isArray(raw)) return [];
  const out: InvoiceExpenseLine[] = [];
  for (const r of raw.slice(0, 30)) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const kind = KINDS.includes(x.kind as ExpenseKind) ? (x.kind as ExpenseKind) : "other";
    const miles = kind === "mileage" ? num(x.miles, 5000) : null;
    const amount = num(x.amount, 5000);
    const fromPlace = text(x.fromPlace, 120), toPlace = text(x.toPlace, 120);
    const description = text(x.description, 200)
      ?? (fromPlace && toPlace ? `${fromPlace} to ${toPlace}` : null)
      ?? (kind === "train" ? "Train" : kind === "mileage" ? "Mileage" : null);
    // A line needs something to pay: an amount, or miles for mileage
    if (!description || (amount == null && miles == null)) continue;
    out.push({ kind: kind === "mileage" && miles == null ? "other" : kind, description, date: day(x.date), fromPlace, toPlace, miles, amount });
  }
  return out;
}

/** The stored lines (JSON on the invoice); null when the invoice hasn't been read for expenses. */
export function parseLines(json: string | null | undefined): InvoiceExpenseLine[] | null {
  if (json == null) return null;
  try {
    const v = JSON.parse(json) as unknown;
    if (!Array.isArray(v)) return [];
    return cleanLines(v).map((l, i) => ({ ...l, addedId: Number.isInteger((v[i] as { addedId?: unknown })?.addedId) ? (v[i] as { addedId: number }).addedId : null }));
  } catch { return []; }
}

/** What PSG pays for a line: mileage at the Hub's rate (the miles as written, one trip), else the
 *  invoice's amount. `differs` is set when the invoice charged something else for mileage. */
/** A line's pay and charge (11 Dec 2026, Toby): they're paid what they invoiced; mileage is charged to
 *  the client at the Hub's rate (`charge`), and `differs` is what they invoiced less that, when it isn't
 *  the same. A mileage line with no amount on it is paid at the Hub's rate. */
export function linePay(l: Pick<InvoiceExpenseLine, "kind" | "miles" | "amount">, rate: number): { pay: number | null; charge: number | null; differs: number | null } {
  if (l.kind === "mileage" && l.miles != null) {
    const charge = mileageAmount(l.miles, false, rate);
    return { pay: l.amount ?? charge, charge, differs: l.amount != null && Math.abs(l.amount - charge) >= 0.01 ? round2(l.amount - charge) : null };
  }
  return { pay: l.amount, charge: l.amount, differs: null };
}

/** A claim they've already sent (or staff added) that looks like this line: same kind of cost and the
 *  same money, not rejected, and not paid on another invoice. */
export function alreadyClaimed<T extends { id: number; kind: string; amount: number; status: string; crewInvoiceId: number | null }>(
  l: Pick<InvoiceExpenseLine, "kind" | "miles" | "amount">, rate: number, claims: T[], invoiceId: number,
): T | null {
  const { pay, charge } = linePay(l, rate);
  const amounts = [pay, charge, l.amount].filter((n): n is number => n != null);
  return claims.find(c => c.status !== "rejected" && (c.crewInvoiceId == null || c.crewInvoiceId === invoiceId)
    && (c.kind === l.kind || (c.kind !== "mileage" && l.kind !== "mileage"))
    && amounts.some(a => Math.abs(a - c.amount) < 0.01)) ?? null;
}
