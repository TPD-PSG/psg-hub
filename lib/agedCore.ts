// Aged debtors and creditors, and client statements (6 Dec 2026): the plain rules, no database, so
// tests call them directly. Uses the same age bands as Money owed.
import { BUCKETS, bucketOf, daysOver, type BucketKey } from "./moneyOwed.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86400e3;

export type AgedItem = {
  partyKey: string; party: string; partyId: number | null; accountRef: string | null; email: string | null;
  id: number; reference: string | null; description: string; issueDate: Date | null; due: Date | null; left: number;
};
export type AgedParty = {
  key: string; party: string; partyId: number | null; accountRef: string | null; email: string | null;
  bands: Record<BucketKey, number>; total: number; oldestDays: number; count: number;
};

/** When a supplier invoice is due: its due date, else their terms (blank = 30 days) after it's dated. */
export function dueWithTerms(i: { dueDate?: Date | null; issueDate?: Date | null; createdAt?: Date | null }, termsDays?: number | null): Date | null {
  if (i.dueDate) return i.dueDate;
  const from = i.issueDate ?? i.createdAt ?? null;
  return from ? new Date(from.getTime() + (termsDays ?? 30) * DAY) : null;
}

/** One line per client or supplier, with what's in each age band, most overdue first. */
export function agedByParty(items: AgedItem[], today = new Date()): AgedParty[] {
  const by = new Map<string, AgedParty>();
  for (const i of items) {
    if (i.left <= 0.004) continue;
    const p = by.get(i.partyKey) ?? {
      key: i.partyKey, party: i.party, partyId: i.partyId, accountRef: i.accountRef, email: i.email,
      bands: Object.fromEntries(BUCKETS.map(b => [b.key, 0])) as Record<BucketKey, number>, total: 0, oldestDays: -Infinity, count: 0,
    };
    const d = daysOver(i.due, today);
    p.bands[bucketOf(d)] = r2(p.bands[bucketOf(d)] + i.left);
    p.total = r2(p.total + i.left);
    p.oldestDays = Math.max(p.oldestDays, d);
    p.count++;
    p.email ??= i.email;
    by.set(i.partyKey, p);
  }
  return [...by.values()].sort((a, b) => {
    const over = (x: AgedParty) => x.total - x.bands.not_due;
    return over(b) - over(a) || b.total - a.total || a.party.localeCompare(b.party);
  });
}

/** Totals across everyone, per band. */
export function agedTotals(parties: AgedParty[]) {
  const t = Object.fromEntries(BUCKETS.map(b => [b.key, 0])) as Record<BucketKey, number>;
  let all = 0;
  for (const p of parties) { for (const b of BUCKETS) t[b.key] = r2(t[b.key] + p.bands[b.key]); all = r2(all + p.total); }
  return { ...t, all };
}

// ── Statements ──────────────────────────────────────────────────────────────

export type StatementInvoice = {
  kind: "invoice" | "credit"; number: string | null; reference: string | null; description: string;
  issueDate: Date | null; createdAt: Date; dueDate: Date | null; gross: number; paidAmount: number; creditForNumber?: string | null;
  payments: { amount: number; paidOn: Date; method: string | null; kind?: string }[];
};
export type OpenLine = { date: Date; number: string; details: string; due: Date | null; amount: number; paid: number; left: number; daysOver: number };
export type ActivityLine = { date: Date; type: "invoice" | "credit" | "payment"; number: string; details: string; debit: number; credit: number; balance: number };

const dateOf = (i: { issueDate: Date | null; createdAt: Date }) => i.issueDate ?? i.createdAt;
const dayStart = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** What's still owed: each unpaid or part-paid invoice, what's left on it, and the age bands. */
export function openItems(invs: StatementInvoice[], today = new Date()) {
  const lines: OpenLine[] = invs
    .filter(i => i.kind === "invoice" && i.number && r2(i.gross - i.paidAmount) > 0.004)
    .map(i => {
      const left = r2(i.gross - i.paidAmount);
      return { date: dateOf(i), number: i.number!, details: i.reference ? `${i.description} (order ${i.reference})` : i.description, due: i.dueDate, amount: r2(i.gross), paid: r2(i.paidAmount), left, daysOver: daysOver(i.dueDate, today) };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.number.localeCompare(b.number));
  const bands = Object.fromEntries(BUCKETS.map(b => [b.key, 0])) as Record<BucketKey, number>;
  for (const l of lines) bands[bucketOf(l.daysOver)] = r2(bands[bucketOf(l.daysOver)] + l.left);
  return { lines, bands, total: r2(lines.reduce((s, l) => s + l.left, 0)) };
}

/**
 * Everything over a period: the balance brought forward, each invoice, credit note and payment in
 * date order with a running balance, and what's owed at the end. Credit notes count once numbered;
 * payments count on the day they were made.
 */
export function activity(invs: StatementInvoice[], from: Date, to: Date) {
  type Ev = { date: Date; type: ActivityLine["type"]; number: string; details: string; amount: number; order: number };
  const evs: Ev[] = [];
  for (const i of invs) {
    if (!i.number) continue; // drafts aren't on a statement
    const n = i.number;
    if (i.kind === "credit") evs.push({ date: dateOf(i), type: "credit", number: n, details: i.creditForNumber ? `Credit against invoice ${i.creditForNumber}` : i.description, amount: -r2(i.gross), order: 1 });
    else {
      evs.push({ date: dateOf(i), type: "invoice", number: n, details: i.reference ? `${i.description} (order ${i.reference})` : i.description, amount: r2(i.gross), order: 0 });
      for (const p of i.payments) evs.push({ date: p.paidOn, type: "payment", number: n,
      details: p.kind === "write_off" ? "Written off" : p.kind === "refund" ? `Refund paid${p.method ? ` (${p.method})` : ""}` : `Payment received${p.method ? ` (${p.method})` : ""}`,
      amount: p.kind === "refund" ? r2(p.amount) : -r2(p.amount), order: 2 });
    }
  }
  const start = dayStart(from), end = dayStart(to);
  evs.sort((a, b) => dayStart(a.date) - dayStart(b.date) || a.order - b.order || a.number.localeCompare(b.number));
  let opening = 0;
  for (const e of evs) if (dayStart(e.date) < start) opening = r2(opening + e.amount);
  let bal = opening;
  const lines: ActivityLine[] = [];
  for (const e of evs) {
    const d = dayStart(e.date);
    if (d < start || d > end) continue;
    bal = r2(bal + e.amount);
    lines.push({ date: e.date, type: e.type, number: e.number, details: e.details, debit: e.amount > 0 ? e.amount : 0, credit: e.amount < 0 ? -e.amount : 0, balance: bal });
  }
  return { opening, lines, closing: bal, debits: r2(lines.reduce((s, l) => s + l.debit, 0)), credits: r2(lines.reduce((s, l) => s + l.credit, 0)) };
}

/** The statement email Finance checks before it goes. */
export function statementEmail(o: { client: string; company: string; signOff: string; mode: "open" | "activity"; total: number; overdue: number; to?: Date }) {
  const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const when = (o.to ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const subject = `Statement of account from ${o.company}${o.mode === "activity" ? ` to ${when}` : ""}`;
  const owe = o.total > 0.004
    ? `The balance on your account is ${money(o.total)}${o.overdue > 0.004 ? `, of which ${money(o.overdue)} is now overdue` : ""}.`
    : o.total < -0.004 ? `Your account is ${money(-o.total)} in credit.` : "There's nothing to pay on your account.";
  const body = [
    "Hello,",
    `Please find attached your statement of account${o.mode === "activity" ? ` to ${when}` : ""}. ${owe}`,
    o.overdue > 0.004 ? "If any of this has already been paid, thank you, and please let us know the date so we can match it. Our bank details are on the statement." : "Any questions, just reply to this email.",
    // 18 Dec 2026: no sign-off here: Finance's PSG or TWS signature ("Kind regards, Finance") is added as it's sent
  ].join("\n\n");
  return { subject, body };
}

/** Spreadsheet rows for the aged list, one per client or supplier. */
export function agedCsvRows(parties: AgedParty[]) {
  return parties.map(p => [p.accountRef ?? "", p.party, ...BUCKETS.map(b => p.bands[b.key]), p.total]);
}
export const AGED_CSV_HEADER = ["Account ref", "Name", ...BUCKETS.map(b => b.label), "Total"];
