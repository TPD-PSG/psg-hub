// The Clients list's figures (13 Dec 2026): the plain rules, no database, so tests call them directly.

/** The start of the financial year (1 April) that a date falls in. */
export function fyStart(d: Date): Date {
  const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return new Date(Date.UTC(y, 3, 1));
}
/** "2026/27" for the year starting 1 April 2026. */
export const fyLabel = (start: Date) => `${start.getUTCFullYear()}/${String((start.getUTCFullYear() + 1) % 100).padStart(2, "0")}`;

export type WorkItem = { kind: "production" | "job"; id: number; name: string; start: Date | null; end: Date | null };
export type WorkRef = { kind: "production" | "job"; id: number; name: string; date: string };

/** Their latest work (started on or before today, latest first) and their next (starting after today, soonest first). */
export function workAround(items: WorkItem[], today = new Date()): { last: WorkRef | null; next: WorkRef | null } {
  const t = today.getTime();
  let last: WorkItem | null = null, next: WorkItem | null = null;
  for (const i of items) {
    const s = i.start ?? i.end;
    if (!s) continue;
    if (s.getTime() > t) { if (!next || s < (next.start ?? next.end)!) next = i; }
    else if (!last || s > (last.start ?? last.end)!) last = i;
  }
  const ref = (i: WorkItem | null): WorkRef | null => i && { kind: i.kind, id: i.id, name: i.name, date: (i.start ?? i.end)!.toISOString() };
  return { last: ref(last), next: ref(next) };
}

/** What's missing for invoicing: billing email, an address, a Sage code, a company number. */
export function missingOf(c: { billingEmail?: string | null; billingAddress?: string | null; address?: string | null; accountRef?: string | null; companyNumber?: string | null }): string[] {
  const out: string[] = [];
  if (!c.billingEmail?.trim()) out.push("billing email");
  if (!c.billingAddress?.trim() && !c.address?.trim()) out.push("address");
  if (!c.accountRef?.trim()) out.push("Sage code");
  if (!c.companyNumber?.trim()) out.push("company number");
  return out;
}

/** An invoice's net in a year's sales: credit notes take away. */
export const salesNet = (i: { kind: string; netAmount: number }) => (i.kind === "credit" ? -Math.abs(i.netAmount) : i.netAmount);

// ── A client's page (stage 2, 13 Dec 2026) ─────────────────────────────────────────────────────────────

type MoneyItem = { kind: "invoice" | "credit"; number: string | null; issueDate: Date | null; createdAt: Date; dueDate?: Date | null; gross: number; paidAmount: number; payments: { amount: number; paidOn: Date; kind?: string }[] };

/**
 * Money received this financial year (payments only: not write-offs, less refunds), and the average days
 * from invoice to paid in full over the last 12 months (invoices paid in full by a payment, not a write-off).
 */
export function paidSummary(items: MoneyItem[], today = new Date()) {
  const fy = fyStart(today), yearAgo = new Date(today.getTime() - 365 * 86400000);
  let paid = 0;
  const days: number[] = [];
  const late: number[] = []; // days after the due date it was paid (0 when on time), 14 Dec 2026
  for (const i of items) {
    for (const p of i.payments) {
      if (p.paidOn < fy || p.paidOn > today) continue;
      if (!p.kind || p.kind === "payment") paid += p.amount;
      else if (p.kind === "refund") paid -= p.amount;
    }
    if (i.kind !== "invoice" || i.gross <= 0 || i.paidAmount < i.gross - 0.004 || !i.payments.length) continue;
    if (i.payments.some(p => p.kind === "write_off")) continue;
    const last = i.payments.reduce((m, p) => (p.paidOn > m ? p.paidOn : m), i.payments[0].paidOn);
    if (last < yearAgo) continue;
    const from = i.issueDate ?? i.createdAt;
    days.push(Math.max(0, Math.round((last.getTime() - from.getTime()) / 86400000)));
    if (i.dueDate) late.push(Math.max(0, Math.round((last.getTime() - i.dueDate.getTime()) / 86400000)));
  }
  return {
    paidThisYear: Math.round(paid * 100) / 100,
    avgDaysToPay: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    paidCount: days.length,
    avgDaysLate: late.length ? Math.round(late.reduce((a, b) => a + b, 0) / late.length) : null,
  };
}

export type ActivityEvent = { at: string; kind: string; text: string; href?: string; by?: string | null; byId?: number | null; noteId?: number; task?: "open" | "done" | null };

/** Notes people added and what happened on the Hub, newest first, at most `limit`. */
export function timeline(events: ActivityEvent[], limit = 60): ActivityEvent[] {
  return events.filter(e => e.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export const NOTE_KINDS = [
  { key: "note", label: "Note" },
  { key: "call", label: "Call" },
  { key: "email", label: "Email" },
  { key: "meeting", label: "Meeting" },
] as const;
export const FILE_KINDS = [
  { key: "contract", label: "Contract" },
  { key: "terms", label: "Terms" },
  { key: "po", label: "PO paperwork" },
  { key: "credit", label: "Credit form" },
  { key: "other", label: "Other" },
] as const;

// ── Tasks from notes (13 Dec 2026) ─────────────────────────────────────────────────────────────────────

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));

/**
 * A due date a note mentions, as YYYY-MM-DD: "today", "tomorrow", "Friday" / "by Fri" (the next one),
 * "next week" (next Monday), "end of the week" (Friday), "end of the month", "in 3 days" / "in 2 weeks",
 * "12 Jan" / "12th January", "12/1". Null when there isn't one.
 */
export function guessDue(text: string, today = new Date()): string | null {
  const t = ` ${text.toLowerCase()} `;
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (/\btoday\b|\bthis afternoon\b|\btonight\b/.test(t)) return ymd(base);
  if (/\btomorrow\b|\btmrw\b/.test(t)) return ymd(addDays(base, 1));
  let m = t.match(/\bin (\d{1,2}|a|one|two|three) (day|days|week|weeks)\b/);
  if (m) {
    const n = ({ a: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[m[1]] ?? Number(m[1]);
    return ymd(addDays(base, m[2].startsWith("week") ? n * 7 : n));
  }
  if (/\bnext week\b/.test(t)) return ymd(addDays(base, ((8 - base.getUTCDay()) % 7) || 7));
  if (/\bend of (the )?week\b|\bthis week\b/.test(t)) return ymd(addDays(base, (5 - base.getUTCDay() + 7) % 7));
  if (/\bend of (the )?month\b/.test(t)) return ymd(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)));
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (m) {
    let d = new Date(Date.UTC(base.getUTCFullYear(), MONTHS.indexOf(m[2]), Number(m[1])));
    if (d < base) d = new Date(Date.UTC(base.getUTCFullYear() + 1, MONTHS.indexOf(m[2]), Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? ymd(d) : null;
  }
  m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : base.getUTCFullYear();
    let d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
    if (!m[3] && d < base) d = new Date(Date.UTC(y + 1, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? ymd(d) : null;
  }
  m = t.match(/\b(?:by |on |next |this )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday)?\b/);
  if (m) {
    const want = DAYS.findIndex(d => d.startsWith(m![1].slice(0, 3)));
    return ymd(addDays(base, ((want - base.getUTCDay() + 7) % 7) || 7));
  }
  return null;
}

/** Whether a note reads like something someone has to do (so the Hub offers to make it a task). */
export function soundsLikeTask(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(send|chase|follow[ -]?up|call (them |him |her )?back|ring (them |him |her )?back|get back to|remind|need(s)? to|to do|todo|action|book|arrange|quote (by|for)|check (in|with)|confirm|email (them|him|her)|due)\b/.test(t) || guessDue(text) !== null;
}

/** A task's title from a note: its first line, trimmed to 120 characters. */
export const taskTitleFrom = (text: string) => {
  const first = text.trim().split(/\n/)[0].trim();
  return first.length > 120 ? `${first.slice(0, 117)}…` : first;
};
