// Storage, stage 2 (9 Dec 2026): bookings and quotes. The money and the dates, worked out the same way
// for the booking form, the quote PDF, the quote link and the routes. Browser-safe and pure.
import { isKind, KINDS } from "./storageCore.ts";

// ── Rates (Storage › Rates) ───────────────────────────────────────────────────────────────────────
export type DiscountTier = { minWeeks: number; pct: number };
export type Rates = {
  container20: number; container40: number; staffRate: number; minCallHours: number;
  depositWeeks: number; minWeeks: number; noticeWeeks: number; tiers: DiscountTier[]; terms: string;
  /** Stage 5: TWS is recharged this % of the booking's weekly rate (the internal rate) */
  twsPct: number;
};
export const RATES_KEY = "storage.rates";
export const DEFAULT_TERMS = [
  "Storage is charged by the week. The deposit is the stated number of weeks paid upfront; it is used against the weekly fee and must have cleared before the start date. Items can't go in until it has.",
  "After the deposit has been used, the weekly fee is invoiced monthly in advance.",
  "The minimum term is paid in full, even if items leave early; deposit weeks unused within the minimum term are not refunded.",
  "After the minimum term, either side can end the booking with the stated notice.",
  "Loading and unloading staff are charged per hour per person with a 4-hour minimum call. Unloading in is invoiced with the deposit; loading out is charged at the actual hours.",
  "You insure your own items while they are in our storage.",
].join("\n\n");
export const DEFAULT_RATES: Rates = {
  container20: 50, container40: 90, staffRate: 27.5, minCallHours: 4, depositWeeks: 12, minWeeks: 12, noticeWeeks: 2, tiers: [], terms: DEFAULT_TERMS, twsPct: 100,
};

export class BookingInputError extends Error {}

const num = (v: unknown, label: string, lo: number, hi: number, whole = false) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < lo || n > hi || (whole && !Number.isInteger(n))) {
    throw new BookingInputError(`${label} should be ${whole ? "a whole number" : "a number"} from ${lo} to ${hi}`);
  }
  return Math.round(n * 100) / 100;
};

export function parseRates(body: Record<string, unknown>): Rates {
  const tiers = Array.isArray(body.tiers) ? body.tiers : [];
  if (tiers.length > 10) throw new BookingInputError("Ten discount tiers at most");
  const parsed = tiers.map((t: Record<string, unknown>) => ({ minWeeks: num(t?.minWeeks, "Weeks booked", 1, 520, true), pct: num(t?.pct, "Discount", 0, 90) }))
    .sort((a, b) => a.minWeeks - b.minWeeks);
  if (new Set(parsed.map(t => t.minWeeks)).size !== parsed.length) throw new BookingInputError("Each tier needs its own number of weeks");
  const terms = typeof body.terms === "string" ? body.terms.trim() : DEFAULT_TERMS;
  if (terms.length > 8000) throw new BookingInputError("Keep the storage terms under 8,000 characters");
  return {
    container20: num(body.container20, "20ft rate", 0, 10000), container40: num(body.container40, "40ft rate", 0, 10000),
    staffRate: num(body.staffRate, "Staff rate", 0, 1000), minCallHours: num(body.minCallHours, "Minimum call", 0, 24),
    depositWeeks: num(body.depositWeeks, "Deposit weeks", 0, 104, true), minWeeks: num(body.minWeeks, "Minimum term", 1, 520, true),
    noticeWeeks: num(body.noticeWeeks, "Notice", 0, 52, true), tiers: parsed, terms: terms || DEFAULT_TERMS,
    twsPct: body.twsPct === undefined || body.twsPct === "" ? 100 : num(body.twsPct, "TWS recharge", 0, 200),
  };
}

/** The rate card's weekly rate for a space; inside spaces are priced by hand (null). */
export function cardRate(kind: string, r: Rates): number | null {
  if (kind === "container20") return r.container20;
  if (kind === "container40") return r.container40;
  return null;
}

/** The default long-term discount for a minimum term: the highest tier reached. */
export function tierDiscount(weeks: number, tiers: DiscountTier[]) {
  return tiers.filter(t => weeks >= t.minWeeks).reduce((p, t) => Math.max(p, t.pct), 0);
}

// ── Dates (UTC days) ─────────────────────────────────────────────────────────────────────────────
const DAY = 86400000;
export const dayOf = (d: Date | string) => { const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };
export const addDays = (d: Date, n: number) => new Date(dayOf(d).getTime() + n * DAY);
/** The working day before the start date: when the deposit must have cleared. */
export function mustClearBy(start: Date) {
  let d = addDays(start, -1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = addDays(d, -1);
  return d;
}
/** The last day the minimum term covers. */
export const minTermEnds = (start: Date, minWeeks: number) => addDays(start, minWeeks * 7 - 1);
/** The last day the deposit covers. */
export const depositCoversTo = (start: Date, weeks: number) => (weeks > 0 ? addDays(start, weeks * 7 - 1) : null);
/** Notice given on a day: the booking ends after the notice, but never inside the minimum term. */
export function endAfterNotice(given: Date, start: Date, minWeeks: number, noticeWeeks: number) {
  const byNotice = addDays(given, noticeWeeks * 7 - 1);
  const byTerm = minTermEnds(start, minWeeks);
  return byNotice > byTerm ? byNotice : byTerm;
}

// ── Money ────────────────────────────────────────────────────────────────────────────────────────
const pence = (n: number) => Math.round(n * 100) / 100;
export type MoneyIn = { rates: number[]; discountPct: number; minWeeks: number; depositWeeks: number; staffRate: number; minCallHours: number; unloadStaff: number; unloadHours: number; loadOutStaff: number; loadOutHours: number };
/** Staff cost: people × hours (never under the minimum call) × rate. */
export const staffCost = (people: number, hours: number, rate: number, minCall: number) => (people > 0 && hours > 0 ? pence(people * Math.max(hours, minCall) * rate) : 0);
export function money(b: MoneyIn) {
  const weeklyGross = pence(b.rates.reduce((s, r) => s + r, 0));
  const discount = pence(weeklyGross * (b.discountPct / 100));
  const weekly = pence(weeklyGross - discount);
  return {
    weeklyGross, discount, weekly,
    minTerm: pence(weekly * b.minWeeks),
    deposit: pence(weekly * b.depositWeeks),
    unloading: staffCost(b.unloadStaff, b.unloadHours, b.staffRate, b.minCallHours),
    loadOut: staffCost(b.loadOutStaff, b.loadOutHours, b.staffRate, b.minCallHours),
  };
}
export const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// ── Status ───────────────────────────────────────────────────────────────────────────────────────
export const STATUS_LABEL: Record<string, string> = {
  pencil: "Pencil", quote: "Quote sent", confirmed: "Confirmed", live: "Live", ending: "Notice given", ended: "Ended", cancelled: "Cancelled",
};
/** Bookings that hold their spaces firmly (no other firm booking may overlap them). */
export const FIRM = ["confirmed", "live", "ending"];
/** Bookings that pencil their spaces (shown, warned about, but not blocking). */
export const SOFT = ["pencil", "quote"];

export type BookingLite = { id: number; status: string; startDate: Date | string; endDate: Date | string | null };
/** Do two bookings' dates overlap? A booking with no end date rolls on. */
export function overlaps(a: BookingLite, b: BookingLite) {
  const aEnd = a.endDate ? dayOf(a.endDate).getTime() : Infinity;
  const bEnd = b.endDate ? dayOf(b.endDate).getTime() : Infinity;
  return dayOf(a.startDate).getTime() <= bEnd && dayOf(b.startDate).getTime() <= aEnd;
}

/** What the map shows for a space today: Full (live), Reserved (confirmed, or live from a later date), Pencilled, or Free. */
export function spaceBookingState(bookings: BookingLite[], today = new Date()) {
  const t = dayOf(today).getTime();
  const current = bookings.filter(b => !b.endDate || dayOf(b.endDate).getTime() >= t);
  if (current.some(b => (b.status === "live" || b.status === "ending") && dayOf(b.startDate).getTime() <= t)) return "Full";
  if (current.some(b => FIRM.includes(b.status))) return "Reserved";
  if (current.some(b => SOFT.includes(b.status))) return "Pencilled";
  return null;
}

/** Which actions a booking can take now. */
export function actionsFor(status: string): string[] {
  switch (status) {
    case "pencil": return ["send", "confirm", "cancel"];
    case "quote": return ["send", "confirm", "pencil", "cancel"];
    case "confirmed": return ["live", "depositCleared", "extend", "cancel"];
    case "live": return ["notice", "extend", "end"];
    case "ending": return ["withdrawNotice", "extend", "end"];
    default: return [];
  }
}
export const ACTION_LABEL: Record<string, string> = {
  send: "Send quote", confirm: "Confirm", pencil: "Back to pencil", cancel: "Cancel booking", live: "Items in: make live",
  extend: "Extend the minimum term", depositCleared: "Mark the deposit cleared", notice: "Client gives notice", withdrawNotice: "Withdraw notice", end: "End now",
};

// ── The booking form ─────────────────────────────────────────────────────────────────────────────
const optText = (v: unknown, label: string, max: number) => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw new BookingInputError(`${label} should be text`);
  const t = v.trim();
  if (t.length > max) throw new BookingInputError(`${label}: keep it under ${max} characters`);
  return t || null;
};
const optId = (v: unknown) => (v === undefined ? undefined : v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : (() => { throw new BookingInputError("Choose from the list"); })());
/** Stage 5: who pays. A client is invoiced; TWS is recharged between the companies; PSG Rentals is own use, free. */
export const BILL_TO = { client: "The client (invoiced)", tws: "TWS (recharged)", rentals: "PSG Rentals (own use, no charge)" } as const;
export type BillTo = keyof typeof BILL_TO;
export const isBillTo = (v: unknown): v is BillTo => typeof v === "string" && v in BILL_TO;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type BookingFields = {
  clientId?: number | null; opportunityId?: number | null; productionId?: number | null; contactName?: string | null; contactEmail?: string | null;
  forWhat?: string | null; startDate?: Date; minWeeks?: number; discountPct?: number; depositWeeks?: number; noticeWeeks?: number; staffRate?: number;
  unloadStaff?: number; unloadHours?: number; loadOutStaff?: number; loadOutHours?: number; notes?: string | null;
  billTo?: BillTo;
  spaces?: { spaceId: number; weeklyRate: number }[];
};

/** Fields for a new or changed booking. Throws BookingInputError on anything wrong. */
export function parseBooking(body: Record<string, unknown>, creating: boolean): BookingFields {
  const f: BookingFields = {};
  f.clientId = optId(body.clientId); f.opportunityId = optId(body.opportunityId); f.productionId = optId(body.productionId);
  f.contactName = optText(body.contactName, "Contact name", 120);
  f.contactEmail = optText(body.contactEmail, "Contact email", 200);
  if (f.contactEmail && !EMAIL_RE.test(f.contactEmail)) throw new BookingInputError("That email address doesn't look right");
  f.forWhat = optText(body.forWhat, "What's going in", 300);
  f.notes = optText(body.notes, "Notes", 2000);
  if (body.startDate !== undefined || creating) {
    const d = typeof body.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? new Date(`${body.startDate}T00:00:00Z`) : null;
    if (!d || Number.isNaN(d.getTime())) throw new BookingInputError("Choose the date it goes in");
    f.startDate = d;
  }
  const whole = [["minWeeks", "Minimum term", 1, 520], ["depositWeeks", "Deposit weeks", 0, 104], ["noticeWeeks", "Notice", 0, 52], ["unloadStaff", "Unloading staff", 0, 50], ["loadOutStaff", "Loading-out staff", 0, 50]] as const;
  for (const [k, label, lo, hi] of whole) if (body[k] !== undefined && body[k] !== "") f[k] = num(body[k], label, lo, hi, true);
  const decimal = [["discountPct", "Discount", 0, 90], ["staffRate", "Staff rate", 0, 1000], ["unloadHours", "Unloading hours", 0, 200], ["loadOutHours", "Loading-out hours", 0, 200]] as const;
  for (const [k, label, lo, hi] of decimal) if (body[k] !== undefined && body[k] !== "") f[k] = num(body[k], label, lo, hi);
  if (body.spaces !== undefined || creating) {
    if (!Array.isArray(body.spaces) || !body.spaces.length) throw new BookingInputError("Pick at least one space");
    if (body.spaces.length > 30) throw new BookingInputError("Thirty spaces at most on one booking");
    const seen = new Set<number>();
    f.spaces = body.spaces.map((s: Record<string, unknown>) => {
      const spaceId = optId(s?.spaceId);
      if (!spaceId) throw new BookingInputError("Pick at least one space");
      if (seen.has(spaceId)) throw new BookingInputError("A space is on the booking twice");
      seen.add(spaceId);
      return { spaceId, weeklyRate: num(s.weeklyRate, "Weekly rate", 0, 10000) };
    });
  }
  if (body.billTo !== undefined) {
    if (!isBillTo(body.billTo)) throw new BookingInputError("Choose who pays");
    f.billTo = body.billTo;
    if (f.billTo !== "client") f.depositWeeks = 0; // our own companies don't pay a deposit
  }
  if (creating && !f.clientId && !f.contactName && (f.billTo ?? "client") === "client") throw new BookingInputError("Choose the client, or give a contact name");
  return f;
}

/** A short line for a space on a booking, e.g. "C05 · 40ft". */
export const spaceLine = (s: { code: string; kind: string }) => `${s.code} · ${isKind(s.kind) ? KINDS[s.kind].short : s.kind}`;

// ── The quote, as the client sees it ─────────────────────────────────────────────────────────────
export type QuoteData = {
  number: string; status: string; client: string | null; forWhat: string | null; startDate: string; minWeeks: number; discountPct: number;
  depositWeeks: number; noticeWeeks: number; staffRate: number; minCallHours: number; unloadStaff: number; unloadHours: number;
  loadOutStaff: number; loadOutHours: number; terms: string; acceptedAt: string | null; acceptedBy: string | null; quoteSentAt: string | null;
  spaces: { code: string; kind: string; weeklyRate: number; top: boolean }[]; canAccept: boolean;
};
type BookingForQuote = {
  number: string; status: string; client: { name: string } | null; contactName: string | null; forWhat: string | null; startDate: Date | string;
  minWeeks: number; discountPct: number; depositWeeks: number; noticeWeeks: number; staffRate: number; unloadStaff: number; unloadHours: number;
  loadOutStaff: number; loadOutHours: number; acceptedAt: Date | string | null; acceptedBy: string | null; quoteSentAt: Date | string | null;
  spaces: { weeklyRate: number; space: { code: string; kind: string; stackedOnId: number | null } }[];
};
const isoOrNull = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
/** The quote from a booking and the rate card: nothing internal (no notes, no deal, no who-made-it). */
export function quoteData(b: BookingForQuote, rates: Pick<Rates, "minCallHours" | "terms">): QuoteData {
  return {
    number: b.number, status: b.status, client: b.client?.name ?? b.contactName ?? null, forWhat: b.forWhat, startDate: new Date(b.startDate).toISOString(),
    minWeeks: b.minWeeks, discountPct: b.discountPct, depositWeeks: b.depositWeeks, noticeWeeks: b.noticeWeeks, staffRate: b.staffRate,
    minCallHours: rates.minCallHours, unloadStaff: b.unloadStaff, unloadHours: b.unloadHours, loadOutStaff: b.loadOutStaff, loadOutHours: b.loadOutHours,
    terms: rates.terms, acceptedAt: isoOrNull(b.acceptedAt), acceptedBy: b.acceptedBy, quoteSentAt: isoOrNull(b.quoteSentAt),
    spaces: b.spaces.map(s => ({ code: s.space.code, kind: s.space.kind, weeklyRate: s.weeklyRate, top: !!s.space.stackedOnId })),
    canAccept: b.status === "quote" && !b.acceptedAt,
  };
}
export const quoteMoney = (q: QuoteData) => money({ ...q, rates: q.spaces.map(s => s.weeklyRate) });
const fmtDay = (d: Date) => `${d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
/** The summary lines shown on the quote page, the PDF and the booking form. */
export function quoteLines(q: Pick<QuoteData, "startDate" | "minWeeks" | "depositWeeks" | "noticeWeeks" | "discountPct">, m: ReturnType<typeof money>): [string, string][] {
  const start = dayOf(q.startDate);
  const covers = depositCoversTo(start, q.depositWeeks);
  return [
    ["Goes in", fmtDay(start)],
    ["Weekly fee", `${gbp(m.weekly)} + VAT${q.discountPct ? ` (after ${q.discountPct}% long-term discount)` : ""}`],
    ["Minimum term", `${q.minWeeks} week${q.minWeeks === 1 ? "" : "s"}, paid in full (${gbp(m.minTerm)} + VAT), to ${fmtDay(minTermEnds(start, q.minWeeks))}`],
    ["Deposit", q.depositWeeks ? `${q.depositWeeks} weeks × ${gbp(m.weekly)} = ${gbp(m.deposit)} + VAT` : "None"],
    ...(q.depositWeeks ? [["Must clear by", `${fmtDay(mustClearBy(start))}, before the start date`] as [string, string], ["Deposit covers", `Weeks 1 to ${q.depositWeeks} (to ${fmtDay(covers!)})`] as [string, string]] : []),
    ["Unloading in", m.unloading ? `${gbp(m.unloading)} + VAT` : "Not needed"],
    ["Loading out", m.loadOut ? `About ${gbp(m.loadOut)} + VAT, charged at actual hours` : "Not quoted"],
    ["After that", `Billed monthly in advance · ${q.noticeWeeks} week${q.noticeWeeks === 1 ? "" : "s"}' notice`],
  ];
}

// ── Deposits (stage 3, 9 Dec 2026) ───────────────────────────────────────────────────────────────
export const DEPOSIT_WARN_WEEKS = 4;
type InvoiceLite = { netAmount: number; vatAmount: number; paidAmount: number; paidAt?: Date | string | null; status: string; voidedAt?: Date | string | null } | null;
/** Has this invoice been paid in full? */
export const invoicePaid = (i: InvoiceLite) => !!i && !i.voidedAt && i.status !== "void" && (i.status === "paid" || i.paidAmount >= i.netAmount + i.vatAmount - 0.01);
/** Does the booking hold items back until a deposit clears? (no deposit weeks: nothing to wait for) */
export const needsDeposit = (b: { depositWeeks: number }) => b.depositWeeks > 0;

export type DepositState = {
  needed: boolean; cleared: boolean; clearedAt: string | null; weeksUsed: number; weeksLeft: number; coversTo: string | null;
  runsOutSoon: boolean; runOut: boolean; label: string;
};
/**
 * Where a booking's deposit is: cleared (by hand or the invoice paid), weeks used counted from the start
 * date (a week counts once it starts), and whether it runs out within 4 weeks while the booking carries on.
 */
export function depositState(b: { status: string; startDate: Date | string; depositWeeks: number; endDate: Date | string | null; depositClearedAt: Date | string | null }, today = new Date()): DepositState {
  const needed = needsDeposit(b);
  const cleared = !needed || !!b.depositClearedAt;
  const start = dayOf(b.startDate), t = dayOf(today);
  const started = t >= start ? Math.floor((t.getTime() - start.getTime()) / (7 * DAY)) + 1 : 0;
  const weeksUsed = Math.min(started, b.depositWeeks);
  const weeksLeft = b.depositWeeks - weeksUsed;
  const covers = depositCoversTo(start, b.depositWeeks);
  const on = ["confirmed", "live", "ending"].includes(b.status);
  const carriesOn = !!covers && (!b.endDate || dayOf(b.endDate) > covers);
  const runOut = on && needed && carriesOn && t > covers!;
  const runsOutSoon = on && needed && carriesOn && !runOut && t >= addDays(covers!, -DEPOSIT_WARN_WEEKS * 7 + 1);
  const label = !needed ? "No deposit" : !b.depositClearedAt ? "Not cleared" : runOut ? "Used up" : `${weeksLeft} of ${b.depositWeeks} weeks left`;
  return { needed, cleared, clearedAt: b.depositClearedAt ? new Date(b.depositClearedAt).toISOString() : null, weeksUsed, weeksLeft, coversTo: covers ? covers.toISOString() : null, runsOutSoon, runOut, label };
}
