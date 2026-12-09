// Replacing TeamTrack, stage 5a (7 Dec 2026): clocking in and out, the rules. Toby's answers: record
// where they are (refusing location still clocks them in, flagged); clock in from 30 minutes before
// the booked call; pay from the call, so an early arrival doesn't add time. Clocking out turns the clock
// times into their worked times for the PM to confirm (a split shift is left for them to check, as the
// clock can't see the break). No database here, so the tests use it directly.
import type { Worked } from "./crewTimesCore.ts";

export const EARLY_MINUTES = 30;
const UK = "Europe/London";

/** The date and time in the UK for a moment: { date: "2026-12-07", time: "07:52" }. */
export function ukNow(at: Date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: UK, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
/** To the nearest 5 minutes. */
export const round5 = (t: string) => hhmm(Math.round(mins(t) / 5) * 5);
const addDay = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The earliest they can clock in for a booked call ("07:30" for an 08:00 call); null with no call. */
export const earliestIn = (call: string | null | undefined) => (call ? hhmm(mins(call) - EARLY_MINUTES) : null);

/**
 * Can they clock in now for a day? Only on that day (UK time), and not more than 30 minutes before the
 * booked call. With no booked times, any time that day.
 */
export function clockInCheck(date: string, booked: Worked | null, now: { date: string; time: string }): { ok: true } | { error: string } {
  const early = earliestIn(booked?.call);
  // A call just after midnight: 30 minutes before is the evening before
  if (early && booked && mins(booked.call) < EARLY_MINUTES && now.date === addDay(date, -1) && mins(now.time) >= mins(early)) return { ok: true };
  if (now.date < date) return { error: `You can clock in on the day${early ? `, from ${early}` : ""}` };
  if (now.date > date) return { error: "That day has gone: check your times instead" };
  if (early && mins(booked!.call) >= EARLY_MINUTES && mins(now.time) < mins(early)) return { error: `You can clock in from ${early}, 30 minutes before your call` };
  return { ok: true };
}

/**
 * Their worked times from the clock: from the booked call if they clocked in before it (paid from the
 * call), else when they clocked in; to when they clocked out; both to the nearest 5 minutes. Null for a
 * split shift (the clock can't see the break), or when they haven't clocked out.
 */
export function workedFromClock(booked: Worked | null, inTime: string, outTime: string | null): Worked | null {
  if (!outTime || booked?.split) return null;
  let start = round5(inTime);
  if (booked) {
    // Earlier than the call (within the clock-in window, allowing for a call just after midnight): the call
    const before = (mins(booked.call) - mins(start) + 1440) % 1440;
    if (before > 0 && before <= EARLY_MINUTES) start = booked.call;
  }
  const end = round5(outTime);
  return { call: start, end: end === start ? hhmm(mins(start) + 5) : end, split: null };
}

/** Where they were, from the phone: a real position, or "no location" when they refused or it failed. */
export function readWhere(b: { lat?: unknown; lng?: unknown; accuracy?: unknown; noLocation?: unknown }) {
  const lat = Number(b.lat), lng = Number(b.lng), acc = Number(b.accuracy);
  const ok = b.lat != null && b.lng != null && b.lat !== "" && b.lng !== "" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  if (!ok) return { lat: null, lng: null, accuracy: null, noLocation: true };
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, accuracy: Number.isFinite(acc) && acc >= 0 && acc <= 100_000 ? Math.round(acc) : null, noLocation: false };
}

/**
 * When they pressed Clock in or out (phone apps, 9 Dec 2026): a phone with no signal keeps the time
 * and sends it later. Nothing given, or within 2 minutes of now: now, sent straight away. Up to 12
 * hours back is accepted and flagged for the PM; older, or in the future, is refused.
 */
export function readPressedAt(raw: unknown, now: Date): { at: Date; sentLater: boolean } | { error: string } {
  if (raw == null || raw === "") return { at: now, sentLater: false };
  const t = typeof raw === "string" ? Date.parse(raw) : NaN;
  if (!Number.isFinite(t)) return { error: "That time didn't come through right" };
  const diff = now.getTime() - t;
  if (diff < -2 * 60_000) return { error: "Your phone's clock is ahead of the Hub's. Check its time and try again." };
  if (diff <= 2 * 60_000) return { at: now, sentLater: false };
  if (diff > 12 * 3600_000) return { error: "That was saved over 12 hours ago, too long to send. Tell the PM your times instead." };
  return { at: new Date(t), sentLater: true };
}

/** A map link for a clocked position. */
export const mapLink = (lat: number | null, lng: number | null) => (lat == null || lng == null ? null : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);

export type ClockRow = { date: string; inTime: string; outTime: string | null; inNoLocation: boolean; outNoLocation: boolean; inLat: number | null; inLng: number | null; outLat: number | null; outLng: number | null; briefingName?: string | null; briefingAt?: Date | null; briefingText?: string | null; inSentAt?: Date | null; outSentAt?: Date | null };

/**
 * The job page's clock for today: the day of theirs it applies to (today, or a night shift from
 * yesterday still open), and what they can do. Null when they've no day to clock.
 */
export function clockState(days: { dayId: string; date: string; booked: Worked | null }[], clocks: ClockRow[], now: { date: string; time: string }) {
  // A clock still open from yesterday (a night shift) comes first
  const open = clocks.find(c => !c.outTime && (c.date === now.date || c.date === addDay(now.date, -1)));
  const day = (open && days.find(d => d.date === open.date)) ?? days.find(d => d.date === now.date) ?? days.find(d => d.date === addDay(now.date, 1) && d.booked && mins(d.booked.call) < EARLY_MINUTES) ?? null;
  if (!day) return null;
  const c = clocks.find(x => x.date === day.date) ?? null;
  const check = clockInCheck(day.date, day.booked, now);
  return {
    date: day.date, dayId: day.dayId, call: day.booked?.call ?? null, earliest: earliestIn(day.booked?.call),
    inTime: c?.inTime ?? null, outTime: c?.outTime ?? null, noLocation: !!(c?.inNoLocation || c?.outNoLocation),
    canIn: !c && "ok" in check, canOut: !!c && !c.outTime, wait: !c && "error" in check ? check.error : null,
  };
}
