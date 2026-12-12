// Finance › Projections stage 5 (13 Dec 2026): what the Hub already knows, set out on a projection's weeks,
// with no database. Everything Cash flow knows is due in or out (sales and purchase invoices, repeating
// invoices, PM fees, hires to invoice, purchase orders, crew pay, show costs, regular items) and the
// weighted sales pipeline are grouped by source and part of the company. Money is counted in the week of
// the day it's expected; anything overdue lands in this week. Only this week onwards: the past is the
// projection's own (typed) figures. "Use these" puts a source's weeks onto a line from this week on.

const DAY = 86400e3;
const p2 = (n: number) => Math.round(n * 100) / 100;
const utc = (s: string) => new Date(`${s}T00:00:00Z`).getTime();

export type HubFlow = { date: string; amount: number; dir: "in" | "out"; group: string; label: string; entityId: number | null };
export type HubSource = {
  key: string; group: string; dir: "in" | "out"; partId: number; amounts: number[]; total: number;
  items: { date: string; label: string; amount: number; week: number; overdue: boolean }[];
};

/** The week holding a day (-1 before the first, weeks.length after the last). */
export function weekOf(dates: string[], day: string): number {
  if (!dates.length) return -1;
  const i = Math.floor((utc(day) - utc(dates[0])) / (7 * DAY));
  return i < 0 ? -1 : Math.min(i, dates.length);
}

/** The first week the Hub's figures cover: this week, or the first week when the year hasn't started;
 *  null when the year is over. */
export function fromWeek(dates: string[], today: string): number | null {
  const w = weekOf(dates, today);
  if (w === -1) return 0;
  return w >= dates.length ? null : w;
}

export const sourceKey = (group: string, partId: number) => `${group}|${partId}`;

/** Group the Hub's flows into sources on the projection's weeks. `members` are the company and its parts;
 *  flows for other companies, and those with no company (Cash flow lists them as unassigned), are left out. */
export function hubSources(flows: HubFlow[], dates: string[], today: string, members: number[]): { sources: HubSource[]; from: number | null; unassigned: number } {
  const from = fromWeek(dates, today);
  let unassigned = 0;
  if (from == null) return { sources: [], from, unassigned };
  const by = new Map<string, HubSource>();
  for (const f of flows) {
    if (f.entityId == null) { if (f.date <= (dates.at(-1) ?? "")) unassigned++; continue; }
    const part = f.entityId;
    if (!members.includes(part) || !(f.amount > 0)) continue;
    const overdue = f.date < today;
    let w = overdue ? from : weekOf(dates, f.date);
    if (w < from) w = from;
    if (w >= dates.length) continue;
    const key = sourceKey(f.group, part);
    let s = by.get(key);
    if (!s) { s = { key, group: f.group, dir: f.dir, partId: part, amounts: dates.map(() => 0), total: 0, items: [] }; by.set(key, s); }
    s.amounts[w] = p2(s.amounts[w] + f.amount);
    s.total = p2(s.total + f.amount);
    s.items.push({ date: f.date, label: f.label, amount: p2(f.amount), week: w, overdue });
  }
  const sources = [...by.values()].sort((a, b) => (a.dir === b.dir ? a.group.localeCompare(b.group) || a.partId - b.partId : a.dir === "in" ? -1 : 1));
  for (const s of sources) s.items.sort((a, b) => a.date.localeCompare(b.date));
  return { sources, from, unassigned };
}

/** A line's weeks with a source put on from `from` onwards (earlier weeks kept). */
export function applySource(current: number[], source: number[], from: number): number[] {
  return source.map((x, i) => (i < from ? p2(current[i] ?? 0) : p2(x)));
}

/** Weighted pipeline as flows: an open deal with a value and a close date, at its stage's weight, paid 30
 *  days after it closes, with VAT (a deal's value is before VAT). */
export function pipelineFlows(deals: { title: string; value: number | null; weight: number; closeDate: string | null; entityId: number | null }[]): HubFlow[] {
  return deals.flatMap(d => {
    if (!d.value || !d.weight || !d.closeDate) return [];
    const date = new Date(utc(d.closeDate) + 30 * DAY).toISOString().slice(0, 10);
    return [{ date, amount: p2(d.value * (d.weight / 100) * 1.2), dir: "in" as const, group: "Weighted pipeline", label: `${d.title} (${d.weight}% of ${Math.round(d.value).toLocaleString("en-GB")} + VAT)`, entityId: d.entityId }];
  });
}

/** The bank balance against the projection: a balance near the first week can be the cash at the start;
 *  during the year, the latest balance against what the projection expected at the start of that week. */
export function bankCheck(balances: { amount: number; asOf: string }[], dates: string[], opening: number[], today: string) {
  const first = dates[0];
  const near = first ? balances.filter(b => Math.abs(utc(b.asOf) - utc(first)) <= 7 * DAY).sort((a, b) => Math.abs(utc(a.asOf) - utc(first)) - Math.abs(utc(b.asOf) - utc(first)))[0] ?? null : null;
  const latest = [...balances].sort((a, b) => b.asOf.localeCompare(a.asOf))[0] ?? null;
  let now: { amount: number; asOf: string; week: number; projected: number; difference: number } | null = null;
  if (latest && latest.asOf <= today) {
    const w = weekOf(dates, latest.asOf);
    if (w >= 0 && w < dates.length) now = { amount: latest.amount, asOf: latest.asOf, week: w, projected: opening[w], difference: p2(latest.amount - opening[w]) };
  }
  return { nearStart: near, now };
}
