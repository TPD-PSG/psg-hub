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
const weekday = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/London" });
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The remittance email (18 Dec 2026: Finance's signature is added as it's sent, and the PDF remittance attached). */
export function remittanceEmail(g: SupplierGroup, payOn: Date | string, company: string) {
  const subject = `Remittance advice from ${company}: ${money(g.total)} paid ${short(payOn)}`;
  const rows = g.lines.map(l => `${l.reference ? `Invoice ${l.reference}` : "Invoice (no number)"}${l.issueDate ? ` dated ${short(l.issueDate)}` : ""}: ${money(l.amount)}`);
  const body = [
    `Dear ${g.party},`,
    `Please find attached our remittance advice. We have paid ${money(g.total)} by bank transfer on ${weekday(payOn)} ${day(payOn)}, for:`,
    rows.join("\n"),
    `Thank you.`,
  ].join("\n\n");
  return { subject, body };
}

// ── Weekly runs (18 Dec 2026, Toby: "if an invoice is in by lunchtime on a Wednesday it'll be paid the
// following Friday") ── A run for each bank account every Friday. Invoices in by Wednesday 12:00 (London)
// go on the NEXT week's Friday run (18 Dec 2026, Toby: an invoice from Sat 13 Dec is paid Fri 25 Dec, not 18 Dec);
// later ones the week after. Approval is asked on the Wednesday of the pay week, so the Wise file can be
// scheduled that afternoon. A bank holiday Friday pays the working day before.
export const CUTOFF = { daysBeforeFriday: 9, hour: 12 }; // the Wednesday of the week before, midday
export const ASK = { daysBeforeFriday: 2, hour: 12 }; // the Wednesday of the pay week, midday
const DAY_MS = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** London's offset from UTC at a moment, in ms (0 in winter, 1 hour in summer). */
function londonOffset(t: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(t)).filter(x => x.type !== "literal").map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
/** The London date of a moment, as YYYY-MM-DD. */
export const londonDate = (d: Date) => isoDay(d.getTime() + londonOffset(d.getTime()));
/** A London wall-clock time on a day, as a moment. */
export function londonAt(iso: string, hour: number) {
  const guess = dayMs(iso) + hour * 3_600_000;
  return new Date(guess - londonOffset(guess - londonOffset(guess)));
}
/** The Friday of the week (Monday to Sunday) a day is in. */
export const fridayOf = (iso: string) => { const t = dayMs(iso); const dow = (new Date(t).getUTCDay() + 6) % 7; return isoDay(t + (4 - dow) * DAY_MS); };
/** The cut-off for a Friday's run: Wednesday 12:00 London the week before. */
export const cutoffFor = (friday: string) => londonAt(isoDay(dayMs(friday) - CUTOFF.daysBeforeFriday * DAY_MS), CUTOFF.hour);
/** When approval of a Friday's run is asked for: Wednesday 12:00 London that week. */
export const askFor = (friday: string) => londonAt(isoDay(dayMs(friday) - ASK.daysBeforeFriday * DAY_MS), ASK.hour);
/** The same, from a run's cut-off (always 7 days later). */
export const askFromCutoff = (cutoff: Date) => new Date(cutoff.getTime() + 7 * DAY_MS);
/** The day a Friday's run pays: the Friday, or the working day before if it's a bank holiday. */
export function payDayFor(friday: string, holidays: Set<string>) {
  let t = dayMs(friday);
  for (let i = 0; i < 7; i++) { const iso = isoDay(t); const dow = new Date(t).getUTCDay(); if (dow !== 0 && dow !== 6 && !holidays.has(iso)) return iso; t -= DAY_MS; }
  return friday;
}
/** Which Friday's run an invoice that came in at this moment goes on. */
export function runFridayFor(receivedAt: Date) {
  const next = isoDay(dayMs(fridayOf(londonDate(receivedAt))) + 7 * DAY_MS);
  return receivedAt.getTime() <= cutoffFor(next).getTime() ? next : isoDay(dayMs(next) + 7 * DAY_MS);
}
/** The Fridays that should have a run now: this week's (until its pay day has passed), next week's (filling
 * until this Wednesday 12:00) and the week after's (for what comes in after that). */
export function weeklyFridays(now: Date, holidays: Set<string>) {
  const f = fridayOf(londonDate(now)), first = payDayFor(f, holidays) >= londonDate(now) ? f : isoDay(dayMs(f) + 7 * DAY_MS);
  return [0, 7, 14].map(d => isoDay(dayMs(first) + d * DAY_MS));
}
/** Invoice ids Finance took off a weekly run (stored as JSON). */
export const leftOutOf = (json: string | null | undefined): number[] => { try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : []; } catch { return []; } };
