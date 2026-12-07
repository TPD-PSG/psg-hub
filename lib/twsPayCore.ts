// Replacing TeamTrack, TWS stage part d (7 Dec 2026): paying TWS freelancers. Toby's answers: pay is
// EITHER the day rate × days worked OR the week rate per full week, set per booking by the workshop
// manager; the days worked are confirmed weekly by the build lead or a workshop manager before they
// can invoice; TWS freelancers invoice TWS against a TWS PO. A part week on a week rate is paid at
// their day rate, or a share of the week rate if they have no day rate. No database here.
import { weekLabel } from "./twsOfferCore.ts";

export type PayBasis = "day" | "week";
export type Rates = { dayRate: number | null; weekRate: number | null };
export type PayWeek = { monday: string; days: number; workDays: number };
export type Line = { description: string; quantity: number; unitCost: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
export const readBasis = (v: unknown): PayBasis | null => (v === "day" || v === "week" ? v : null);
export const basisLabel = (b: PayBasis) => (b === "week" ? "Week rate per full week" : "Day rate × days worked");

/** Can this booking be paid on this basis with these rates? Null when it can, or why not. */
export function rateProblem(basis: PayBasis, r: Rates): string | null {
  if (basis === "week" && !(r.weekRate && r.weekRate > 0)) return "They have no week rate: add it on their Staff profile";
  if (basis === "day" && !(r.dayRate && r.dayRate > 0)) return "They have no day rate: add it on their Staff profile";
  return null;
}

/** Lines for a set of weeks (the PO from accepted weeks, or an invoice from confirmed ones). */
export function payLines(weeks: PayWeek[], basis: PayBasis, r: Rates): { lines: Line[]; total: number; problem: string | null } {
  const problem = rateProblem(basis, r);
  if (problem) return { lines: [], total: 0, problem };
  const lines: Line[] = [];
  for (const w of weeks.filter(x => x.days > 0)) {
    const full = w.workDays > 0 && w.days >= w.workDays;
    if (basis === "week" && full) lines.push({ description: `${weekLabel(w.monday)}: full week`, quantity: 1, unitCost: r.weekRate! });
    else if (basis === "week") {
      const each = r.dayRate && r.dayRate > 0 ? r.dayRate : r2(r.weekRate! / Math.max(1, w.workDays));
      lines.push({ description: `${weekLabel(w.monday)}: ${w.days} day${w.days === 1 ? "" : "s"} (part week)`, quantity: w.days, unitCost: each });
    } else lines.push({ description: `${weekLabel(w.monday)}: ${w.days} day${w.days === 1 ? "" : "s"}`, quantity: w.days, unitCost: r.dayRate! });
  }
  return { lines, total: r2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0)), problem: null };
}

/** Days worked in a week, as the build lead or a workshop manager confirms them: 0 to 7, in half days. */
export function readConfirmedDays(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 7) return null;
  return Math.round(n * 2) / 2;
}

/** The freelancer's own invoice from the app: their reference, and VAT if they charge it. */
export function readInvoiceAsk(b: Record<string, unknown> | null): { data: { reference: string; vat: boolean } } | { error: string } {
  const reference = typeof b?.reference === "string" ? b.reference.trim().slice(0, 40) : "";
  if (!reference) return { error: "Give the invoice your own number" };
  return { data: { reference, vat: b?.vat === true } };
}
export const VAT_RATE = 0.2;
