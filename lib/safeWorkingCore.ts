// Replacing TeamTrack, stage 5b part 2 (7 Dec 2026): safe working for one person across all their
// bookings. When someone's picked, their new shifts are checked against everything else they're on:
// a day over the longest day, too little rest before or after another shift, and (for crew) the
// 48-hour week averaged over 17 weeks. Warnings never block: picking anyway is logged with the reason.
// No database here, so the tests use it directly.
import { DEFAULT_SAFE, hoursOf, breakHours, type SafeRules, type Times } from "./crewPayRules.ts";

export const WTD_HOURS = 48, WTD_WEEKS = 17;
export type Shift = Times & { date: string; label: string };

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const DAY = 86_400_000;
const dayNo = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
const words = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const r1 = (n: number) => Math.round(n * 10) / 10;

/** A shift's start and finish as minutes from a fixed day 0 (the finish past midnight runs on). */
function span(s: Shift): [number, number] | null {
  if (!s.call || !s.end) return null;
  const base = dayNo(s.date) * 1440, a = mins(s.call);
  const last = s.split?.call && s.split.end ? s.split.end : s.end;
  let b = mins(last);
  const lastStart = s.split?.call && s.split.end ? mins(s.split.call) : a;
  if (b <= lastStart) b += 1440;
  if (s.split?.call && s.split.end && mins(s.split.call) < a) b += 1440; // a split that starts after midnight
  return [base + a, base + b];
}

/** Hours worked for the 48-hour week: the shift less its unpaid break; no times = the usual day. */
const workHours = (s: Shift, safe: SafeRules) => { const h = hoursOf(s); return h == null ? 10 : h - breakHours(s, safe); };

/**
 * Warnings for someone's new shifts against their other work: each a line to show the PM. `crew`
 * turns on the 48-hour average (the Working Time Regulations; freelancers run their own business).
 */
export function safeWarnings(added: Shift[], others: Shift[], safe: SafeRules = DEFAULT_SAFE, crew = false): string[] {
  const out: string[] = [];
  for (const s of added) {
    const h = hoursOf(s);
    if (h != null && h > safe.maxDay) out.push(`a ${r1(h)}-hour day on ${words(s.date)} (over ${safe.maxDay})`);
  }
  // Rest: between each new shift and their nearest other shift either side
  const all = [...added.map(s => ({ s, mine: true })), ...others.map(s => ({ s, mine: false }))]
    .map(x => ({ ...x, sp: span(x.s) })).filter((x): x is typeof x & { sp: [number, number] } => !!x.sp).sort((a, b) => a.sp[0] - b.sp[0]);
  const seen = new Set<string>();
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i];
    if (!a.mine && !b.mine) continue;
    if (a.mine && b.mine) continue; // within this booking: the booking's own checks show it
    const rest = (b.sp[0] - a.sp[1]) / 60;
    if (rest < 0 || rest >= safe.minRest) continue;
    const other = a.mine ? b.s : a.s;
    const k = `${a.s.date}|${b.s.date}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(`only ${r1(rest)} hours' rest between ${words(a.s.date)} and ${words(b.s.date)}${other.label ? ` (${other.label})` : ""}, under ${safe.minRest}`);
  }
  // 48 hours a week on average over the 17 weeks ending with the last new shift
  if (crew && added.length) {
    const end = Math.max(...added.map(s => dayNo(s.date))), start = end - WTD_WEEKS * 7 + 1;
    const total = [...added, ...others].filter(s => { const d = dayNo(s.date); return d >= start && d <= end; }).reduce((a, s) => a + workHours(s, safe), 0);
    const avg = total / WTD_WEEKS;
    if (avg > WTD_HOURS) out.push(`${r1(avg)} hours a week on average over 17 weeks (over ${WTD_HOURS})`);
  }
  return out;
}

/** Read the reason given for picking anyway. */
export const readOverrideReason = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 300) : "");
