// Replacing TeamTrack, stage 4a (7 Dec 2026): the PSG crew rate card grows from a day rate per position
// into day, half-day and hourly rates, overtime and a minimum paid call, with each person's own rate
// overriding the role's; and IR35 status for each freelancer, reviewed every 12 months. What PSG pays,
// never shown to clients, producers or crew. No database here, so the tests use it directly.
import { positionKey } from "./crewBooking.ts";

const money = (v: unknown) => (typeof v === "string" ? v.replace(/[£,\s]/g, "") : v);
const blank = (v: unknown) => v === "" || v == null;

/** An optional number in range, rounded to `dp` places: undefined when blank, null when not valid. */
function optNum(v: unknown, min: number, max: number, dp = 2): number | null | undefined {
  const raw = money(v);
  if (blank(raw)) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export type CardRate = {
  position: string; dayRate: number; halfDayRate: number | null; hourRate: number | null;
  overtimeAfter: number | null; overtimeRate: number | null; minHours: number | null; notes: string | null;
};

/** The rate card as saved: every position once, a day rate of £0 to £10,000, the rest optional. */
export function cleanRateCard(raw: unknown): { data: CardRate[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Send the list of rates" };
  if (raw.length > 300) return { error: "Up to 300 rates" };
  const out: CardRate[] = [];
  const seen = new Set<string>();
  for (const r of raw as Record<string, unknown>[]) {
    const position = typeof r?.position === "string" ? r.position.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    const rest = ["dayRate", "halfDayRate", "hourRate", "overtimeAfter", "overtimeRate", "minHours"].map(k => money(r?.[k]));
    if (!position && rest.every(blank)) continue; // a blank line
    if (!position) return { error: "Give every rate a position" };
    const day = optNum(r.dayRate, 0, 10000);
    if (day == null) return { error: `${position}: the day rate must be a number from 0 to 10,000` };
    const half = optNum(r.halfDayRate, 0, 10000), hour = optNum(r.hourRate, 0, 1000);
    if (half === null) return { error: `${position}: the half-day rate must be a number from 0 to 10,000` };
    if (hour === null) return { error: `${position}: the hourly rate must be a number from 0 to 1,000` };
    const otAfter = optNum(r.overtimeAfter, 1, 24, 1), otRate = optNum(r.overtimeRate, 0, 1000), min = optNum(r.minHours, 0.5, 24, 1);
    if (otAfter === null) return { error: `${position}: overtime starts after 1 to 24 hours` };
    if (otRate === null) return { error: `${position}: the overtime rate must be a number from 0 to 1,000 an hour` };
    if ((otAfter === undefined) !== (otRate === undefined)) return { error: `${position}: give overtime both when it starts and its hourly rate, or neither` };
    if (min === null) return { error: `${position}: the minimum call is 0.5 to 24 hours` };
    const key = positionKey(position);
    if (seen.has(key)) return { error: `${position} is on the list twice` };
    seen.add(key);
    const notes = typeof r.notes === "string" && r.notes.trim() ? r.notes.trim().slice(0, 300) : null;
    out.push({ position, dayRate: day, halfDayRate: half ?? null, hourRate: hour ?? null, overtimeAfter: otAfter ?? null, overtimeRate: otRate ?? null, minHours: min ?? null, notes });
  }
  return { data: out };
}

export type PersonRate = { position: string | null; dayRate: number; halfDayRate: number | null; hourRate: number | null; notes: string | null };

/** One person's own rates: at most one for "any role" (no position), and each position once. */
export function cleanPersonRates(raw: unknown): { data: PersonRate[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Send their list of rates" };
  if (raw.length > 30) return { error: "Up to 30 rates for one person" };
  const out: PersonRate[] = [];
  const seen = new Set<string>();
  for (const r of raw as Record<string, unknown>[]) {
    const position = typeof r?.position === "string" ? r.position.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    if (!position && ["dayRate", "halfDayRate", "hourRate"].every(k => blank(money(r?.[k])))) continue;
    const label = position || "Any role";
    const day = optNum(r.dayRate, 0, 10000);
    if (day == null) return { error: `${label}: the day rate must be a number from 0 to 10,000` };
    const half = optNum(r.halfDayRate, 0, 10000), hour = optNum(r.hourRate, 0, 1000);
    if (half === null) return { error: `${label}: the half-day rate must be a number from 0 to 10,000` };
    if (hour === null) return { error: `${label}: the hourly rate must be a number from 0 to 1,000` };
    const key = positionKey(position);
    if (seen.has(key)) return { error: `${label} is on their list twice` };
    seen.add(key);
    const notes = typeof r.notes === "string" && r.notes.trim() ? r.notes.trim().slice(0, 300) : null;
    out.push({ position: position || null, dayRate: day, halfDayRate: half ?? null, hourRate: hour ?? null, notes });
  }
  return { data: out };
}

export type Resolved = {
  source: "person" | "role"; dayRate: number; halfDayRate: number; halfDayIsHalf: boolean; hourRate: number | null;
  overtimeAfter: number | null; overtimeRate: number | null; minHours: number | null;
};

/**
 * What someone is paid for a position: their own rate for that position, else their own "any role"
 * rate, else the role's rate on the card. A blank half day is half the day rate. Overtime and the
 * minimum call always come from the role. Null when nothing applies.
 */
export function rateFor(position: string | null | undefined, person: PersonRate[], card: CardRate[]): Resolved | null {
  const k = positionKey(position);
  const role = k ? card.find(c => positionKey(c.position) === k) ?? null : null;
  const own = (k ? person.find(p => p.position && positionKey(p.position) === k) : undefined) ?? person.find(p => !p.position) ?? null;
  const base = own ?? role;
  if (!base) return null;
  const half = base.halfDayRate ?? Math.round(base.dayRate * 50) / 100;
  return {
    source: own ? "person" : "role", dayRate: base.dayRate, halfDayRate: half, halfDayIsHalf: base.halfDayRate == null,
    hourRate: base.hourRate ?? role?.hourRate ?? null,
    overtimeAfter: role?.overtimeAfter ?? null, overtimeRate: role?.overtimeRate ?? null, minHours: role?.minHours ?? null,
  };
}

/** A short line for the card: "Overtime after 10 hrs at £25/hr · minimum 4 paid hours". */
export function rulesLine(r: Pick<CardRate, "overtimeAfter" | "overtimeRate" | "minHours">) {
  const gbp = (n: number) => `£${n % 1 ? n.toFixed(2) : n}`;
  return [
    r.overtimeAfter != null && r.overtimeRate != null ? `Overtime after ${r.overtimeAfter} hrs at ${gbp(r.overtimeRate)}/hr` : null,
    r.minHours != null ? `minimum ${r.minHours} paid hours` : null,
  ].filter(Boolean).join(" · ");
}

// ── IR35 ────────────────────────────────────────────────────────────────────

export const IR35_STATUS = { outside: "Outside IR35", inside: "Inside IR35" } as const;
export type Ir35Status = keyof typeof IR35_STATUS;
export const isIr35Status = (v: unknown): v is Ir35Status => typeof v === "string" && Object.prototype.hasOwnProperty.call(IR35_STATUS, v);
export const IR35_REVIEW_MONTHS = 12;
/** "Review due" shows this many days before the 12 months are up. */
export const IR35_WARN_DAYS = 30;

/** The questions recorded for the accountant. Each is answered yes, no or left blank. */
export const IR35_FACTORS = [
  { key: "substitution", label: "They can send someone suitable in their place" },
  { key: "control", label: "They decide how the work is done (we only set what and when)" },
  { key: "equipment", label: "They bring their own tools and kit" },
  { key: "risk", label: "They carry financial risk (put right mistakes at their own cost)" },
  { key: "otherClients", label: "They work for other clients too" },
  { key: "notStaff", label: "They aren't treated like staff (no staff benefits, don't manage our staff)" },
] as const;
export type Ir35FactorKey = (typeof IR35_FACTORS)[number]["key"];
export type Ir35Answers = Partial<Record<Ir35FactorKey, "yes" | "no">>;

export function readIr35Factors(raw: string | null | undefined): Ir35Answers {
  try {
    const o = JSON.parse(raw || "{}") as Record<string, unknown>;
    const out: Ir35Answers = {};
    for (const f of IR35_FACTORS) if (o[f.key] === "yes" || o[f.key] === "no") out[f.key] = o[f.key] as "yes" | "no";
    return out;
  } catch { return {}; }
}

/** When the next review is due: 12 months after the last (the month's last day if shorter). */
export function ir35ReviewDue(reviewedAt: Date): Date {
  const d = new Date(Date.UTC(reviewedAt.getUTCFullYear(), reviewedAt.getUTCMonth() + IR35_REVIEW_MONTHS, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(reviewedAt.getUTCDate(), last));
  return d;
}

export type Ir35State = "needs" | "due" | "current";
export const IR35_STATE_LABEL: Record<Ir35State, string> = { needs: "Needs doing", due: "Review due", current: "Current" };

export function ir35State(status: string | null | undefined, reviewedAt: Date | null | undefined, today = new Date()): Ir35State {
  if (!isIr35Status(status) || !reviewedAt) return "needs";
  return ir35ReviewDue(reviewedAt).getTime() - today.getTime() <= IR35_WARN_DAYS * 86_400_000 ? "due" : "current";
}

/** Check a status update from the form. */
export function cleanIr35(b: Record<string, unknown>, today = new Date()): { data: { status: Ir35Status | null; reviewedAt: Date | null; factors: Ir35Answers; notes: string | null } } | { error: string } {
  const status = b.status == null || b.status === "" ? null : b.status;
  if (status !== null && !isIr35Status(status)) return { error: "It's outside IR35, inside IR35 or not assessed" };
  const iso = typeof b.reviewedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.reviewedAt) && !isNaN(Date.parse(b.reviewedAt)) ? b.reviewedAt : null;
  if (status && !iso) return { error: "Give the date it was assessed" };
  if (iso && iso > today.toISOString().slice(0, 10)) return { error: "The assessment date can't be in the future" };
  const f = (b.factors && typeof b.factors === "object" ? b.factors : {}) as Record<string, unknown>;
  const factors: Ir35Answers = {};
  for (const x of IR35_FACTORS) if (f[x.key] === "yes" || f[x.key] === "no") factors[x.key] = f[x.key] as "yes" | "no";
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 1000) : null;
  return { data: { status: status as Ir35Status | null, reviewedAt: status && iso ? new Date(`${iso}T00:00:00Z`) : null, factors, notes } };
}
