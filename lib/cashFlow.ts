// Cash flow (5 Dec 2026): the forecast rules, free of the database so tests can check them.
//   Starts from the bank balance Finance typed in, adds what's due in and takes off what's due out,
//   by week (13 weeks from this Monday) or by month (12 months from this one). Anything already
//   past its date and still unpaid lands in the first column: it's still to come.

export type Period = { key: string; label: string; start: string; end: string }; // dates yyyy-mm-dd, end inclusive
export type FlowLine = { date: string; amount: number; dir: "in" | "out"; group: string; label: string; entityId: number | null; link?: string | null };
export const IN_GROUPS = ["Sales invoices", "Repeating invoices", "PM fees", "Hires to invoice", "Regular money in"] as const;
export const OUT_GROUPS = ["Purchase invoices", "Crew pay and sub-hires", "Purchase orders", "Show costs we pay", "Regular money out"] as const;

const DAY = 86400e3;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayOf = (d: Date | string) => { const x = typeof d === "string" ? new Date(d.slice(0, 10) + "T00:00:00Z") : d; return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); };
const r2 = (n: number) => Math.round(n * 100) / 100;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 13 weeks from this week's Monday, or 12 months from this month's 1st. */
export function periods(kind: "week" | "month", today = new Date(), n = kind === "week" ? 13 : 12): Period[] {
  const t = dayOf(today);
  if (kind === "week") {
    const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
    const mon = t - dow * DAY;
    return Array.from({ length: n }, (_, i) => {
      const s = mon + i * 7 * DAY, e = s + 6 * DAY, d = new Date(s);
      return { key: iso(s), label: `w/c ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, start: iso(s), end: iso(e) };
    });
  }
  const d0 = new Date(t);
  return Array.from({ length: n }, (_, i) => {
    const y = d0.getUTCFullYear(), m = d0.getUTCMonth() + i;
    const s = Date.UTC(y, m, 1), e = Date.UTC(y, m + 1, 0);
    const sd = new Date(s);
    return { key: iso(s).slice(0, 7), label: `${MONTHS[sd.getUTCMonth()]} ${String(sd.getUTCFullYear()).slice(2)}`, start: iso(s), end: iso(e) };
  });
}

/** The days a regular item falls on between two dates (inclusive). Monthly ones keep their day of the
 *  month (the 31st becomes the month's last day). */
export function occurrences(item: { every: string; startDate: Date | string; endDate?: Date | string | null }, from: string, to: string): string[] {
  const start = dayOf(item.startDate), end = item.endDate ? dayOf(item.endDate) : Infinity;
  const lo = dayOf(from), hi = Math.min(dayOf(to), end);
  if (item.every === "once") return start >= lo && start <= hi ? [iso(start)] : [];
  const out: string[] = [];
  if (item.every === "week") {
    let t = start;
    if (t < lo) t += Math.ceil((lo - t) / (7 * DAY)) * 7 * DAY;
    for (; t <= hi; t += 7 * DAY) out.push(iso(t));
    return out;
  }
  const step = item.every === "quarter" ? 3 : 1;
  const s = new Date(start), dom = s.getUTCDate();
  for (let i = 0; i < 1000; i += step) {
    const y = s.getUTCFullYear(), m = s.getUTCMonth() + i;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const t = Date.UTC(y, m, Math.min(dom, last));
    if (t > hi) break;
    if (t >= lo) out.push(iso(t));
  }
  return out;
}

export type Forecast = {
  periods: (Period & { in: Record<string, number>; out: Record<string, number>; totalIn: number; totalOut: number; net: number; closing: number | null })[];
  opening: number | null;
  lowest: { key: string; label: string; closing: number } | null;
};

/** The forecast: per period, money in and out by group, the net, and the expected bank balance at its end
 *  (when there's an opening balance). Lines dated before the first period go in the first. */
export function forecast(ps: Period[], lines: FlowLine[], opening: number | null): Forecast {
  let bal = opening;
  const first = ps[0]?.start ?? "";
  const rows = ps.map((p, i) => {
    const mine = lines.filter(l => (i === 0 && l.date < first) || (l.date >= p.start && l.date <= p.end));
    const sum = (dir: "in" | "out", groups: readonly string[]) => Object.fromEntries(groups.map(g => [g, r2(mine.filter(l => l.dir === dir && l.group === g).reduce((a, l) => a + l.amount, 0))]));
    const inn = sum("in", IN_GROUPS), out = sum("out", OUT_GROUPS);
    const totalIn = r2(Object.values(inn).reduce((a, b) => a + b, 0)), totalOut = r2(Object.values(out).reduce((a, b) => a + b, 0));
    const net = r2(totalIn - totalOut);
    if (bal != null) bal = r2(bal + net);
    return { ...p, in: inn, out, totalIn, totalOut, net, closing: bal };
  });
  const withBal = rows.filter(r => r.closing != null);
  const low = withBal.length ? withBal.reduce((a, b) => (b.closing! < a.closing! ? b : a)) : null;
  return { periods: rows, opening, lowest: low ? { key: low.key, label: low.label, closing: low.closing! } : null };
}

/** When a bill or invoice is expected to be paid: its due date, else a number of days after a date. */
export function expectedOn(due: Date | null | undefined, from: Date | null | undefined, days = 30): string | null {
  if (due) return iso(dayOf(due));
  if (from) return iso(dayOf(from) + days * DAY);
  return null;
}

// Shared bank accounts (6 Dec 2026): some companies use another's bank account (Rental/Crew and PSG
// Apps use Production Solutions Group's), so the forecast runs per bank account, not per company.
export type BankEntity = { id: number; name: string; shortName: string | null; bankWithId: number | null };
export type Bank = { id: number; name: string; label: string; memberIds: number[]; members: string[] };

/** The company whose bank account this one uses (itself when it has its own, or the one it points at is gone). */
export function bankOf(entities: BankEntity[], id: number): number {
  const e = entities.find(x => x.id === id);
  return e?.bankWithId && entities.some(x => x.id === e.bankWithId) ? e.bankWithId : id;
}

/** Each bank account, named after the company that holds it, with the companies that use it. */
export function bankAccounts(entities: BankEntity[]): Bank[] {
  const holders = entities.filter(e => bankOf(entities, e.id) === e.id);
  return holders.map(h => {
    const ms = [h, ...entities.filter(e => e.id !== h.id && bankOf(entities, e.id) === h.id)]; // the holder first
    return { id: h.id, name: h.name, label: ms.map(m => m.shortName || m.name).join(" + "), memberIds: ms.map(m => m.id), members: ms.map(m => m.name) };
  });
}
