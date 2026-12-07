// Replacing TeamTrack, TWS stage part c (7 Dec 2026): workshop offers, accepted week by week. A TWS
// booking's dates are split into weeks of workshop days (Monday to Friday, never a bank holiday);
// the freelancer answers each week in the crew app. Toby's answers: they keep the weeks they accept,
// their days go down to match, and the build lead and workshop managers hear which weeks are unfilled.
// No database here, so the tests use it directly.
import { workshopDays, mondayOf } from "./workshopDayCore.ts";

export type WeekAnswer = "offered" | "accepted" | "declined";
export type OfferWeek = { monday: string; days: string[] };

/** The weeks a booking covers, each with its workshop days inside the booking's dates. Weeks with none are left out. */
export function offerWeeks(start: string, end: string): OfferWeek[] {
  const out = new Map<string, string[]>();
  for (const d of workshopDays(start, end)) { const m = mondayOf(d); out.set(m, [...(out.get(m) ?? []), d]); }
  return [...out].map(([monday, days]) => ({ monday, days }));
}

/** Where a booking stands from its weeks: the booking status, its days, and the weeks nobody's doing. */
export function offerState(weeks: { monday: string; days: number; status: WeekAnswer }[]) {
  const accepted = weeks.filter(w => w.status === "accepted"), declined = weeks.filter(w => w.status === "declined");
  const waiting = weeks.filter(w => w.status === "offered");
  const status: "contacted" | "pencil" | "booked" = waiting.length ? "pencil" : accepted.length ? "booked" : "contacted";
  return {
    status,
    days: accepted.reduce((s, w) => s + w.days, 0),
    waiting: waiting.length,
    unfilled: declined.map(w => w.monday),
    answered: !waiting.length && weeks.length > 0,
  };
}

/** The crew app's answer: { weeks: { "2026-12-07": "accept" | "decline" } }. Every week answered must be on the offer. */
export function readWeekAnswers(b: unknown, onOffer: string[]): { data: Record<string, "accepted" | "declined"> } | { error: string } {
  const w = (b as { weeks?: unknown } | null)?.weeks;
  if (!w || typeof w !== "object" || Array.isArray(w)) return { error: "Say which weeks you can do" };
  const out: Record<string, "accepted" | "declined"> = {};
  for (const [k, v] of Object.entries(w as Record<string, unknown>)) {
    if (!onOffer.includes(k)) return { error: "That week isn't on the offer" };
    if (v !== "accept" && v !== "decline") return { error: "Each week is accept or decline" };
    out[k] = v === "accept" ? "accepted" : "declined";
  }
  if (!Object.keys(out).length) return { error: "Say which weeks you can do" };
  return { data: out };
}

/** "w/c 7 Dec" */
export const weekLabel = (monday: string) => `w/c ${new Date(`${monday}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
