// Storage, stage 5 (10 Dec 2026): the billing run, worked out. Pure, so the run page, the send and the
// tests agree. A booking's weeks run from its start date; the deposit pays the first ones; the run bills
// every week that starts by the end of the month and hasn't been billed yet (monthly in advance), never
// past the end date, but always to the end of the minimum term. Loading staff come from finished moves
// (the first check-in's unloading went on the deposit invoice when it was quoted there).
import { csvCell } from "./csv.ts";
import { addDays, dayOf, minTermEnds, money, needsDeposit, staffCost } from "./storageBookingCore.ts";
import { isKind, KINDS } from "./storageCore.ts";

const DAY = 86400000;
const pence = (n: number) => Math.round(n * 100) / 100;

/** Statuses the run looks at: booked or on, or ended with something perhaps still to bill. */
export const RUN_STATUSES = ["confirmed", "live", "ending", "ended"];

export type RunBooking = {
  id: number; number: string; status: string; billTo: string; startDate: Date | string; endDate: Date | string | null;
  minWeeks: number; depositWeeks: number; discountPct: number; staffRate: number; unloadStaff: number;
  depositClearedAt: Date | string | null; contactName: string | null;
  client: { id: number; name: string } | null; production: { id: number; name: string } | null;
  spaces: { weeklyRate: number; space: { code: string; kind: string } }[];
  /** The last day already billed by a run whose invoice still stands (null: none) */
  billedTo: Date | string | null;
  /** Finished or not; billed = on a standing charge already */
  moves: { id: number; direction: string; date: Date | string; staff: number; hours: number; finishedAt: Date | string | null; billed: boolean }[];
};
export type RunRates = { minCallHours: number; twsPct: number };

export type PlanLine = {
  bookingId: number; kind: "weeks" | "staff"; description: string; periodFrom: string | null; periodTo: string | null;
  quantity: number; unitPrice: number; amount: number; moveId: number | null;
};
export type Check = "deposit" | "part" | "early" | "noParty" | "overdue";
export const CHECK_LABEL: Record<Check, string> = {
  deposit: "Deposit not cleared", part: "Part week", early: "Left early: billed to the end of the minimum term",
  noParty: "No one to invoice", overdue: "Overdue storage invoice",
};
export type BookingPlan = {
  bookingId: number; number: string; billTo: string; party: string; clientId: number | null; spaces: string;
  weekly: number; weeks: number; weeksAmount: number; staffAmount: number; staffText: string | null;
  coveredTo: string | null; lines: PlanLine[]; checks: Check[];
};

/** "2027-01" → its first and last days (UTC). Throws on anything else. */
export function monthBounds(month: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || +m[2] < 1 || +m[2] > 12) throw new Error("Choose a month");
  const first = new Date(Date.UTC(+m[1], +m[2] - 1, 1));
  const last = new Date(Date.UTC(+m[1], +m[2], 0));
  return { first, last };
}
export const monthLabel = (month: string) => monthBounds(month).first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
/** The month to run by default: billed in advance, so from the 15th it's next month. */
export function defaultMonth(today = new Date()) {
  const t = dayOf(today);
  return monthOf(t.getUTCDate() >= 15 ? new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1)) : t);
}

const short = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const spacesText = (b: RunBooking) => b.spaces.map(s => `${s.space.code} ${isKind(s.space.kind) ? KINDS[s.space.kind].short : s.space.kind}`).join(", ");
export const partyOf = (b: Pick<RunBooking, "billTo" | "client" | "contactName">) =>
  b.billTo === "tws" ? "TWS" : b.billTo === "rentals" ? "PSG Rentals" : b.client?.name ?? b.contactName ?? "";
const MOVE_WORD: Record<string, string> = { in: "Unloading in", out: "Loading out", back: "Back in" };

/** The weekly fee for a booking in the run: after discount; TWS at the internal %; Rentals nothing. */
export function runWeekly(b: Pick<RunBooking, "billTo" | "discountPct" | "spaces">, r: RunRates) {
  if (b.billTo === "rentals") return 0;
  const w = money({ rates: b.spaces.map(s => s.weeklyRate), discountPct: b.discountPct, minWeeks: 1, depositWeeks: 0, staffRate: 0, minCallHours: 0, unloadStaff: 0, unloadHours: 0, loadOutStaff: 0, loadOutHours: 0 }).weekly;
  return b.billTo === "tws" ? pence(w * r.twsPct / 100) : w;
}

/** What one booking adds to the run for a month. */
export function planBooking(b: RunBooking, month: string, r: RunRates): BookingPlan {
  const { last } = monthBounds(month);
  const party = partyOf(b);
  const plan: BookingPlan = {
    bookingId: b.id, number: b.number, billTo: b.billTo, party, clientId: b.client?.id ?? null, spaces: spacesText(b),
    weekly: runWeekly(b, r), weeks: 0, weeksAmount: 0, staffAmount: 0, staffText: null, coveredTo: null, lines: [], checks: [],
  };
  if (!RUN_STATUSES.includes(b.status)) return plan;
  const start = dayOf(b.startDate);
  const client = b.billTo === "client";
  if (client && needsDeposit(b) && !b.depositClearedAt && b.status !== "ended") plan.checks.push("deposit");
  if (client && !party) plan.checks.push("noParty");
  if (b.billTo === "rentals") return plan;

  // Weeks: from the day after the last billed (never inside the deposit) to the end of the last week
  // that starts this month, cut at the end date, but never before the minimum term is up
  const depositWeeks = client ? b.depositWeeks : 0;
  if (depositWeeks > 0) plan.coveredTo = addDays(start, depositWeeks * 7 - 1).toISOString();
  const firstBillable = addDays(start, depositWeeks * 7);
  const after = b.billedTo ? addDays(dayOf(b.billedTo), 1) : firstBillable;
  const from = after > firstBillable ? after : firstBillable;
  const termEnd = minTermEnds(start, b.minWeeks);
  const end = b.endDate ? dayOf(b.endDate) : null;
  if (end && end < termEnd) plan.checks.push("early");
  const chargeEnd = end ? (end > termEnd ? end : termEnd) : null;
  let to: Date | null = null;
  if (last >= start) {
    const lastWeek = Math.floor((last.getTime() - start.getTime()) / (7 * DAY));
    to = addDays(start, lastWeek * 7 + 6);
    if (chargeEnd && chargeEnd < to) to = chargeEnd;
  }
  if (to && from <= to && plan.weekly > 0) {
    const days = Math.round((to.getTime() - from.getTime()) / DAY) + 1;
    const whole = Math.floor(days / 7), rest = days % 7;
    const what = `${b.number} ${plan.spaces}${b.discountPct && b.billTo === "client" ? `, ${b.discountPct}% long-term discount` : ""}`;
    if (whole > 0) {
      const wTo = addDays(from, whole * 7 - 1);
      plan.lines.push({ bookingId: b.id, kind: "weeks", description: `Storage ${what}: ${whole} week${whole === 1 ? "" : "s"}, ${short(from)} to ${short(wTo)}`,
        periodFrom: from.toISOString(), periodTo: wTo.toISOString(), quantity: whole, unitPrice: plan.weekly, amount: pence(whole * plan.weekly), moveId: null });
    }
    if (rest > 0) {
      const pFrom = addDays(from, whole * 7);
      const daily = pence(plan.weekly / 7);
      plan.lines.push({ bookingId: b.id, kind: "weeks", description: `Storage ${what}: ${rest} day${rest === 1 ? "" : "s"}, ${short(pFrom)} to ${short(to)} (part week at £${daily.toFixed(2)} a day)`,
        periodFrom: pFrom.toISOString(), periodTo: to.toISOString(), quantity: rest, unitPrice: daily, amount: pence(rest * daily), moveId: null });
      plan.checks.push("part");
    }
    plan.weeks = pence(whole + rest / 7);
  }

  // Loading staff: finished moves with people and hours, not billed, by the end of the month. The
  // first check-in was invoiced with the deposit when unloading staff were quoted on it.
  const firstIn = b.moves.filter(m => m.direction === "in").sort((x, y) => +new Date(x.date) - +new Date(y.date) || x.id - y.id)[0];
  const staffBits: string[] = [];
  for (const m of [...b.moves].sort((x, y) => +new Date(x.date) - +new Date(y.date) || x.id - y.id)) {
    if (m.billed || !m.finishedAt || m.staff <= 0 || m.hours <= 0 || dayOf(m.date) > last) continue;
    if (client && firstIn && m.id === firstIn.id && b.unloadStaff > 0) continue;
    const hours = Math.max(m.hours, r.minCallHours);
    const amount = staffCost(m.staff, m.hours, b.staffRate, r.minCallHours);
    plan.lines.push({ bookingId: b.id, kind: "staff", description: `${MOVE_WORD[m.direction] ?? "Loading"} ${short(dayOf(m.date))} (${b.number}): ${m.staff} staff × ${hours} hours${m.hours < r.minCallHours ? " (minimum call)" : ""} at £${b.staffRate.toFixed(2)} an hour`,
      periodFrom: null, periodTo: null, quantity: 1, unitPrice: amount, amount, moveId: m.id });
    staffBits.push(`${m.direction === "out" ? "Out" : "In"}: ${m.staff} × ${hours} h${m.hours < r.minCallHours ? " (min)" : ""}`);
  }
  plan.staffText = staffBits.length ? staffBits.join("; ") : null;
  plan.weeksAmount = pence(plan.lines.filter(l => l.kind === "weeks").reduce((t, l) => t + l.amount, 0));
  plan.staffAmount = pence(plan.lines.filter(l => l.kind === "staff").reduce((t, l) => t + l.amount, 0));
  return plan;
}

export type PlannedCharge = { key: string; kind: "invoice" | "recharge"; party: string; clientId: number | null; net: number; lines: PlanLine[]; bookings: string[] };

/** One charge per client (by client record, else by name); TWS as one recharge; Rentals nothing. */
export function groupCharges(plans: BookingPlan[]): PlannedCharge[] {
  const out = new Map<string, PlannedCharge>();
  for (const p of plans) {
    if (!p.lines.length || p.billTo === "rentals" || (p.billTo === "client" && !p.party)) continue;
    const key = p.billTo === "tws" ? "tws" : p.clientId ? `c${p.clientId}` : `n${p.party.trim().toLowerCase()}`;
    const c = out.get(key) ?? { key, kind: p.billTo === "tws" ? "recharge" as const : "invoice" as const, party: p.party, clientId: p.clientId, net: 0, lines: [], bookings: [] };
    c.lines.push(...p.lines);
    c.bookings.push(p.number);
    c.net = pence(c.net + p.lines.reduce((t, l) => t + l.amount, 0));
    out.set(key, c);
  }
  return [...out.values()].filter(c => c.net > 0).sort((a, b) => (a.kind === b.kind ? a.party.localeCompare(b.party) : a.kind === "invoice" ? -1 : 1));
}

/** Where a run's charge is now, from its invoice (a recharge is done once sent). */
export type ChargeState = "finance" | "invoiced" | "paid" | "overdue" | "void" | "recharged";
export const CHARGE_LABEL: Record<ChargeState, string> = { finance: "With Finance", invoiced: "Invoiced", paid: "Paid", overdue: "Overdue", void: "Voided", recharged: "Recharged" };
type Inv = { status: string; number?: string | null; sentAt?: Date | string | null; dueDate: Date | string | null; netAmount: number; vatAmount: number; paidAmount: number; voidedAt: Date | string | null } | null;
export function chargeState(kind: string, inv: Inv, today = new Date()): ChargeState {
  if (kind === "recharge") return "recharged";
  if (!inv || inv.voidedAt || inv.status === "void") return "void";
  if (inv.status === "paid" || inv.paidAmount >= inv.netAmount + inv.vatAmount - 0.01) return "paid";
  if (inv.status === "draft" && !inv.number && !inv.sentAt) return "finance";
  if (inv.status === "overdue" || (inv.dueDate && dayOf(inv.dueDate) < dayOf(today))) return "overdue";
  return "invoiced";
}
/** Does a charge still stand (its weeks and moves count as billed)? */
export const chargeStands = (kind: string, inv: Inv) => kind === "recharge" || (!!inv && !inv.voidedAt && inv.status !== "void");

/** Billed in advance: due on the 1st of the month, or in 14 days if that's already gone. */
export function runDueDate(month: string, today = new Date()) {
  const { first } = monthBounds(month);
  const soon = addDays(dayOf(today), 14);
  return first > dayOf(today) ? first : soon;
}

/** The run as a CSV (one row per line), for Finance or a spreadsheet. */
export function runCsv(charges: PlannedCharge[]) {
  const esc = csvCell; // the shared helper (round 5 audit): a customer named =HYPERLINK(...) stays text in Excel
  const rows = [["Who", "Kind", "Booking line", "Quantity", "Unit price", "Net", "VAT", "Gross"]];
  for (const c of charges) for (const l of c.lines) {
    const vat = c.kind === "invoice" ? pence(l.amount * 0.2) : 0;
    rows.push([c.party, c.kind === "invoice" ? "Invoice" : "Recharge to TWS", l.description, String(l.quantity), l.unitPrice.toFixed(2), l.amount.toFixed(2), vat.toFixed(2), pence(l.amount + vat).toFixed(2)]);
  }
  return rows.map(r => r.map(esc).join(",")).join("\n");
}
