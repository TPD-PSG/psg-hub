// Events stage 4.1 (19 Dec 2026, mock-up "Client funds"): the client's money, held by PSG as their agent and paid to
// suppliers at cost. Received, paid out, held, committed, available; the statement; funds calls; supplier invoices
// (the client approves any over the event's limit; nothing is paid until the funds are held); after the event, the
// refund or final call. Pure rules, shared with the tests.

export const DEFAULT_FUND_LIMIT = 1000;
export const CALL_STATUS = { draft: { label: "Draft", tone: "plain" }, sent: { label: "Sent", tone: "warn" }, received: { label: "Received", tone: "good" } } as const;
export const PAY_STATUS = { client: { label: "Client to approve", tone: "warn" }, approved: { label: "To pay", tone: "plain" }, paid: { label: "Paid", tone: "good" }, rejected: { label: "Rejected", tone: "bad" } } as const;
export type CallStatus = keyof typeof CALL_STATUS;
export type PayStatus = keyof typeof PAY_STATUS;
export type Tone = "good" | "warn" | "bad" | "plain";

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const money = (v: unknown): number | null => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(/[£,\s]/g, "")) : NaN; return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
const day = (v: unknown): Date | null | undefined => { if (v === null || v === "") return null; if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return undefined; const d = new Date(`${v.slice(0, 10)}T12:00:00Z`); return isNaN(d.getTime()) ? undefined : d; };
export const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dm = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

export type CallIn = { label?: string; amount?: number; dueKind?: "on_booking" | "date"; dueDate?: Date | null; reference?: string | null };
export function readCall(b: Record<string, unknown>, creating: boolean): { error: string } | CallIn {
  const out: CallIn = {};
  if (creating || b.label !== undefined) { const l = txt(b.label, 80); if (!l) return { error: "Name the funds call (e.g. Call 2)" }; out.label = l; }
  if (creating || b.amount !== undefined) { const a = money(b.amount); if (a == null || a <= 0 || a > 10_000_000) return { error: "The amount must be more than £0" }; out.amount = a; }
  if (b.dueKind !== undefined) { if (b.dueKind !== "on_booking" && b.dueKind !== "date") return { error: "When is it due?" }; out.dueKind = b.dueKind; }
  if (b.dueDate !== undefined) { const d = day(b.dueDate); if (d === undefined) return { error: "That due date isn't valid" }; out.dueDate = d; }
  if (b.reference !== undefined) out.reference = txt(b.reference, 80) || null;
  return out;
}

export type PayIn = { kind?: "supplier" | "refund"; supplierId?: number | null; payee?: string; what?: string | null; reference?: string | null; amount?: number; dueDate?: Date | null; notes?: string | null };
export function readPayment(b: Record<string, unknown>, creating: boolean): { error: string } | PayIn {
  const out: PayIn = {};
  if (b.kind !== undefined) { if (b.kind !== "supplier" && b.kind !== "refund") return { error: "A supplier invoice or a refund?" }; out.kind = b.kind; }
  if (b.supplierId !== undefined) out.supplierId = b.supplierId === null || b.supplierId === "" ? null : Number(b.supplierId) || null;
  if (creating || b.payee !== undefined) { const p = txt(b.payee, 120) || (out.kind === "refund" ? "Refund to the client" : ""); if (!p) return { error: "Who is it paid to?" }; out.payee = p; }
  if (b.what !== undefined) out.what = txt(b.what, 160) || null;
  if (b.reference !== undefined) out.reference = txt(b.reference, 80) || null;
  if (creating || b.amount !== undefined) { const a = money(b.amount); if (a == null || a <= 0 || a > 10_000_000) return { error: "The amount must be more than £0" }; out.amount = a; }
  if (b.dueDate !== undefined) { const d = day(b.dueDate); if (d === undefined) return { error: "That due date isn't valid" }; out.dueDate = d; }
  if (b.notes !== undefined) out.notes = txt(b.notes, 1000) || null;
  return out;
}

/** Over the event's limit, the client approves first. Refunds go back to the client, so they don't. */
export const needsClient = (amount: number, limit: number | null, kind = "supplier") => kind === "supplier" && amount > (limit ?? DEFAULT_FUND_LIMIT);

type C = { status: string; amount: number; receivedAmount: number | null; receivedAt: Date | string | null; label: string; dueKind: string; dueDate: Date | string | null };
type P = { id?: number; status: string; amount: number; kind: string; payee: string; what: string | null; reference: string | null; paidAt: Date | string | null; dueDate: Date | string | null };

export function fundTotals(calls: C[], pays: P[]) {
  const received = calls.filter(c => c.status === "received").reduce((s, c) => s + (c.receivedAmount ?? c.amount), 0);
  const paid = pays.filter(p => p.status === "paid");
  const paidOut = paid.reduce((s, p) => s + p.amount, 0);
  const committed = pays.filter(p => p.status === "client" || p.status === "approved").reduce((s, p) => s + p.amount, 0);
  const r = (n: number) => Math.round(n * 100) / 100;
  const held = r(received - paidOut);
  return { received: r(received), paidOut: r(paidOut), suppliersPaid: new Set(paid.filter(p => p.kind === "supplier").map(p => p.payee.toLowerCase())).size, held, committed: r(committed), available: r(held - committed) };
}

/** Paying it now must leave the held money at or above £0. */
export const canPay = (held: number, amount: number) => Math.round((held - amount) * 100) >= 0;

/** The fund statement: money in (calls received) and out (payments made), oldest first, with the running balance. */
export function fundStatement(calls: C[], pays: P[]) {
  const lines = [
    ...calls.filter(c => c.status === "received" && c.receivedAt).map(c => ({ at: new Date(c.receivedAt!).toISOString(), what: `${c.label} received`, in: c.receivedAmount ?? c.amount, out: 0, paymentId: undefined as number | undefined })),
    ...pays.filter(p => p.status === "paid" && p.paidAt).map(p => ({ at: new Date(p.paidAt!).toISOString(), what: [p.kind === "refund" ? p.payee : `${p.payee}${p.what ? `: ${p.what}` : ""}`, p.reference ? `inv ${p.reference}` : null].filter(Boolean).join(", "), in: 0, out: p.amount, paymentId: p.id })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  let bal = 0;
  return lines.map(l => { bal = Math.round((bal + l.in - l.out) * 100) / 100; return { ...l, balance: bal }; });
}

/** The status column for a funds call and a supplier invoice, like the mock-up: "Received", "Pay 15 Mar", "Due 1 Jun". */
export const callDue = (c: { dueKind: string; dueDate: Date | string | null }) => (c.dueKind === "on_booking" ? "On booking" : c.dueDate ? dm(c.dueDate) : "–");
export function payLabel(p: { status: string; dueDate: Date | string | null; paidAt: Date | string | null }, todayIso: string): { label: string; tone: Tone } {
  if (p.status === "client") return { label: "Client to approve", tone: "warn" };
  if (p.status === "rejected") return { label: "Rejected", tone: "bad" };
  if (p.status === "paid") return { label: p.paidAt ? `Paid ${dm(p.paidAt)}` : "Paid", tone: "good" };
  if (!p.dueDate) return { label: "To pay", tone: "plain" };
  const due = new Date(p.dueDate).toISOString().slice(0, 10);
  return due < todayIso ? { label: `Overdue ${dm(p.dueDate)}`, tone: "bad" } : { label: `${due <= addDays(todayIso, 14) ? "Pay" : "Due"} ${dm(p.dueDate)}`, tone: due <= addDays(todayIso, 14) ? "warn" : "plain" };
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** After the event: everything in and paid, then refund what's left or call for the shortfall. */
export function reconciliation(t: ReturnType<typeof fundTotals>, pays: P[], signedOff: boolean) {
  const open = pays.filter(p => p.status === "client" || p.status === "approved").length;
  const left = Math.round((t.held - t.committed) * 100) / 100;
  return {
    allPaid: open === 0, open, signedOff,
    outcome: left > 0 ? { kind: "refund" as const, amount: left, label: `Unspent ${gbp(left)}: refund to the client` } : left < 0 ? { kind: "shortfall" as const, amount: -left, label: `Shortfall ${gbp(-left)}: final funds call` } : { kind: "even" as const, amount: 0, label: "Balanced: nothing to refund or call" },
  };
}

/** The statement as a spreadsheet (CSV), cells made safe from formulas. */
export function statementCsv(rows: ReturnType<typeof fundStatement>) {
  const cell = (v: string | number) => { const s = String(v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  return ["Date,What,In,Out,Balance", ...rows.map(r => [r.at.slice(0, 10), r.what, r.in ? r.in.toFixed(2) : "", r.out ? r.out.toFixed(2) : "", r.balance.toFixed(2)].map(cell).join(","))].join("\n");
}
