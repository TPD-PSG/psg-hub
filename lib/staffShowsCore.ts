// Phone apps stage 6 (9 Dec 2026): PMs and their shows. Plain rules (no database), so tests and the app agree.
import { alertLevel, type AlertLevel } from "./budgetAlertsCore.ts";

export type BudgetStatus = { allocation: number; net: number; left: number; pct: number | null; level: AlertLevel; words: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;

/** How a budget (or one line) stands: net cost against the allocation, the same measure as the Budget tab's alerts. */
export function budgetStatus(allocation: number, net: number): BudgetStatus {
  const level = alertLevel(allocation, net);
  const pct = allocation > 0 ? Math.round((net / allocation) * 100) : null;
  const left = r2(allocation - net);
  const words = allocation <= 0 && net <= 0 ? "No budget yet"
    : level === 100 ? `${gbp(net - allocation)} over`
    : level === 90 ? `Nearly spent: ${gbp(left)} left`
    : `${gbp(left)} left`;
  return { allocation: r2(allocation), net: r2(net), left, pct, level, words };
}

/** Shows in the order a PM wants them: in production, then planning by start date, closed last. */
export function showOrder(a: { status: string; start: string | null; name: string }, b: { status: string; start: string | null; name: string }) {
  const rank = (s: string) => (s === "in-production" ? 0 : s === "closed" ? 2 : 1);
  return rank(a.status) - rank(b.status) || (a.start ?? "9").localeCompare(b.start ?? "9") || a.name.localeCompare(b.name);
}

/** Reminding someone to sign again within this long is held back, so a double tap doesn't send twice. */
export const REMIND_GAP_HOURS = 12;
export const remindTitle = (doc: string, show: string) => `Please read and sign: ${doc} (${show})`;

/** A PO line's total, and the net figure it adds to a budget line. */
export const linesTotal = (lines: { quantity: number; unitCost: number }[]) => r2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
