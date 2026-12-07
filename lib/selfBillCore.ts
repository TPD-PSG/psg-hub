// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): the self-bill run's sums. For each crew member
// with a current self-billing agreement: every confirmed worked day up to the pay day's cut-off not
// yet billed, paid at their rate for the role (half day if 5 hours or less, overtime past the role's
// limit, as the coster works it out), plus their approved expenses not yet paid. VAT at 20% on the
// work only when they're VAT-registered (expenses are paid back as they were). No database here.
import { shiftCost, type RoleRate } from "./crewPlanCore.ts";
import { workedHours, type Worked } from "./crewTimesCore.ts";

export type BillDay = { timeId: number; pickId: number; date: string; job: string; role: string; worked: Worked; rate: RoleRate | null };
export type BillExpense = { id: number; date: string | null; kind: string; description: string; amount: number };
export type BillLine = { description: string; quantity: number; unitPrice: number; vatRate: number; timeId?: number; expenseId?: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const cellOf = (w: Worked) => ({ count: 1, call: w.call, end: w.end, split: w.split, notes: null, kit: null });

/** One person's self-bill: a line a day, then expenses. Days with no rate are held back (and listed). */
export function selfBill(days: BillDay[], expenses: BillExpense[], vatRegistered: boolean) {
  const vatRate = vatRegistered ? 20 : 0;
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date) || a.job.localeCompare(b.job));
  const noRate = sorted.filter(d => !d.rate);
  const lines: BillLine[] = sorted.filter(d => d.rate).map(d => {
    const h = workedHours(d.worked);
    const w = d.worked;
    return {
      description: `${dayWords(d.date)} · ${d.job} · ${d.role} · ${w.call}–${w.end}${w.split ? `, ${w.split.call}–${w.split.end}` : ""} (${r2(h)} hrs)`,
      quantity: 1, unitPrice: shiftCost(cellOf(w), d.rate!), vatRate, timeId: d.timeId,
    };
  });
  for (const e of [...expenses].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))) {
    lines.push({ description: `Expense${e.date ? ` ${dayWords(e.date)}` : ""} · ${e.description}`, quantity: 1, unitPrice: r2(e.amount), vatRate: 0, expenseId: e.id });
  }
  const net = r2(lines.reduce((a, l) => a + l.quantity * l.unitPrice, 0));
  const vat = r2(lines.reduce((a, l) => a + (l.quantity * l.unitPrice * l.vatRate) / 100, 0));
  return { lines, net, vat, total: r2(net + vat), days: lines.filter(l => l.timeId).length, expenses: lines.filter(l => l.expenseId).length, noRate: noRate.map(d => ({ date: d.date, job: d.job, role: d.role })) };
}

/** The self-bill's reference: SB-YY-NNNN (the year it's paid in). */
export const selfBillRef = (payDay: string, n: number) => `SB-${payDay.slice(2, 4)}-${String(n).padStart(4, "0")}`;

/** What the self-billed invoice PDF prints. "From" is the crew member (the supplier); "to" is us. */
export type SelfBillDoc = {
  reference: string; payDay: string | null; company: string | null;
  from: { name: string; email: string | null; vatNumber: string | null };
  to: { name: string; address: string; vatNumber: string };
  lines: { description: string; quantity: number; unitPrice: number; vatRate: number }[];
  net: number; vat: number; total: number; paid: boolean;
};
export const selfBillFileName = (d: { reference: string; from: { name: string } }) =>
  `${d.reference} ${d.from.name}`.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim() + ".pdf";
