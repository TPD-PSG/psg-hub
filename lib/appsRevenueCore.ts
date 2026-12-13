// App revenue for Finance (13 Dec 2026): each PSG app's billed, paid and owed by month (last 6 months) and its
// monthly recurring, from the same Apps feed (lib/appsFeedCore.ts). Read-only. Plain, browser-safe.
import { isBuildingResult, type AppKey, type AppResult } from "./appsFeedCore.ts";

export type RevenueMonth = { month: string; billedPence: number; paidPence: number; owedPence: number; failedPence: number };
export type AppRevenue = { key: AppKey; name: string; colour: string } & ({ ok: true; recurringPence: number | null; months: RevenueMonth[]; note?: string } | { ok: false; reason: string; building?: true });
export type RevenueReport = { generatedAt: string; months: string[]; apps: AppRevenue[]; totals: RevenueMonth[]; recurringPence: number; recurringPartial: boolean };

// ── Extension point: customer payouts (not built) ────────────────────────────────────────────────────────
// Some apps will later pay money on to customers (e.g. a venue's share of Stage Door bookings). When an app's
// feed adds them, give each app a `payouts` list of this shape, add a "Paid out" column per month, and take it
// off "net to PSG". Nothing here pays anyone: Finance only reports what the apps say.
export type AppPayout = { id: string; app: AppKey; customer: string; month: string; amountPence: number; status: "due" | "paid" | "failed"; paidAt?: string };

/** The last `n` calendar months (UTC) up to and including `now`'s, oldest first, "YYYY-MM". */
export function lastMonths(now: Date, n = 6): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

const zero = (month: string): RevenueMonth => ({ month, billedPence: 0, paidPence: 0, owedPence: 0, failedPence: 0 });

/** Every app's last six months on the same months (missing months are 0), with totals across the apps. An app
 *  being built is listed as such and counts nowhere. */
export function revenueReport(results: AppResult[], now = new Date()): RevenueReport {
  const months = lastMonths(now);
  const apps: AppRevenue[] = results.map(r => {
    const head = { key: r.key, name: r.name, colour: r.colour };
    if (!r.ok) return { ...head, ok: false, reason: r.reason, ...(isBuildingResult(r) ? { building: true as const } : {}) };
    const by = new Map(r.data.money.months.map(m => [m.month, m]));
    return { ...head, ok: true, recurringPence: r.data.money.recurringPence, months: months.map(m => { const x = by.get(m); return x ? { month: m, billedPence: x.billedPence, paidPence: x.paidPence, owedPence: x.owedPence, failedPence: x.failedPence } : zero(m); }), ...(r.data.money.note ? { note: r.data.money.note } : {}) };
  });
  const ok = apps.flatMap(a => (a.ok ? [a] : []));
  const totals = months.map((m, i) => ok.reduce((t, a) => ({ month: m, billedPence: t.billedPence + a.months[i].billedPence, paidPence: t.paidPence + a.months[i].paidPence, owedPence: t.owedPence + a.months[i].owedPence, failedPence: t.failedPence + a.months[i].failedPence }), zero(m)));
  return {
    generatedAt: now.toISOString(), months, apps, totals,
    recurringPence: ok.reduce((s, a) => s + (a.recurringPence ?? 0), 0),
    recurringPartial: ok.length < apps.filter(a => a.ok || !a.building).length || ok.some(a => a.recurringPence === null),
  };
}
