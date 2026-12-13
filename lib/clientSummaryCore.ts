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

type MoneyItem = { kind: "invoice" | "credit"; number: string | null; issueDate: Date | null; createdAt: Date; gross: number; paidAmount: number; payments: { amount: number; paidOn: Date; kind?: string }[] };

/**
 * Money received this financial year (payments only: not write-offs, less refunds), and the average days
 * from invoice to paid in full over the last 12 months (invoices paid in full by a payment, not a write-off).
 */
export function paidSummary(items: MoneyItem[], today = new Date()) {
  const fy = fyStart(today), yearAgo = new Date(today.getTime() - 365 * 86400000);
  let paid = 0;
  const days: number[] = [];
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
  }
  return {
    paidThisYear: Math.round(paid * 100) / 100,
    avgDaysToPay: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    paidCount: days.length,
  };
}

export type ActivityEvent = { at: string; kind: string; text: string; href?: string; by?: string | null; byId?: number | null; noteId?: number };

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
