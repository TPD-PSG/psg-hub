// Storage, stage 6 (10 Dec 2026): TWS asking PSG Storage for a space. The rules, kept pure so the
// tests can load them: reading a request, the weeks it runs, and what TWS may see of each space
// (free, in use, or theirs: never whose things are in the others).
import { dayOf, overlaps, FIRM, SOFT, type BookingLite } from "./storageBookingCore.ts";

export class TwsInputError extends Error {}

export const TWS_STATUS: Record<string, string> = {
  waiting: "Sent · waiting", offered: "PSG offered another space", approved: "Approved", declined: "Not possible", withdrawn: "Withdrawn",
};
/** Requests still being decided. */
export const TWS_OPEN = ["waiting", "offered"];

export type TwsRequestFields = { spaceId: number | null; wantsInside: boolean; startDate: Date; endDate: Date; jobId: number | null; forWhat: string };

const MAX_DAYS = 2 * 366;
const isoDay = (v: unknown, label: string) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new TwsInputError(`${label}: pick a date`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new TwsInputError(`${label}: pick a date`);
  return d;
};

/** A request from the TWS form: a container (spaceId) or an inside bay, from–until, an optional build job, and what for. */
export function parseTwsRequest(b: Record<string, unknown>, today = new Date()): TwsRequestFields {
  const wantsInside = b.wantsInside === true;
  const spaceId = wantsInside ? null : Number.isInteger(Number(b.spaceId)) && Number(b.spaceId) > 0 ? Number(b.spaceId) : null;
  if (!wantsInside && !spaceId) throw new TwsInputError("Pick a free space, or ask for an inside bay instead");
  const startDate = isoDay(b.startDate, "From"), endDate = isoDay(b.endDate, "Until");
  if (startDate < dayOf(today)) throw new TwsInputError("From can't be in the past");
  if (endDate < startDate) throw new TwsInputError("Until must be on or after From");
  if ((endDate.getTime() - startDate.getTime()) / 86400000 > MAX_DAYS) throw new TwsInputError("Two years at most: ask again nearer the time for longer");
  const jobId = b.jobId === undefined || b.jobId === null || b.jobId === "" ? null : Number.isInteger(Number(b.jobId)) && Number(b.jobId) > 0 ? Number(b.jobId) : (() => { throw new TwsInputError("Pick one of your builds"); })();
  const forWhat = typeof b.forWhat === "string" ? b.forWhat.trim() : "";
  if (!forWhat) throw new TwsInputError("Say what it's for");
  if (forWhat.length > 300) throw new TwsInputError("What for: keep it under 300 characters");
  return { spaceId, wantsInside, startDate, endDate, jobId, forWhat };
}

/** Whole weeks the request runs (part weeks count as a week): the booking's minimum term. */
export const twsWeeks = (start: Date | string, end: Date | string) => Math.max(1, Math.ceil(((dayOf(end).getTime() - dayOf(start).getTime()) / 86400000 + 1) / 7));

export type TwsBooking = BookingLite & { billTo: string };
export type TwsSpaceView = { id: number; code: string; kind: string; top: boolean; state: "free" | "inUse" | "tws"; note: string };
const short = (d: Date | string) => dayOf(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * What TWS sees of a space: Free, In use (someone else's booking, no names), or TWS's own (until when).
 * With dates, "free" means free for the whole of them; without, free today and nothing booked later.
 */
export function twsSpaceView(s: { id: number; code: string; kind: string; stackedOnId: number | null }, bookings: TwsBooking[], when: { start: Date; end: Date } | null, today = new Date()): TwsSpaceView {
  const base = { id: s.id, code: s.code, kind: s.kind, top: !!s.stackedOnId };
  const on = bookings.filter(b => [...FIRM, ...SOFT].includes(b.status) && (!b.endDate || dayOf(b.endDate) >= dayOf(today)));
  const mine = on.find(b => b.billTo === "tws" && FIRM.includes(b.status) && (!when || overlaps(b, { id: 0, status: "", startDate: when.start, endDate: when.end })));
  if (mine) return { ...base, state: "tws", note: mine.endDate ? `Yours until ${short(mine.endDate)}` : "Yours" };
  const hit = when ? on.filter(b => overlaps(b, { id: 0, status: "", startDate: when.start, endDate: when.end })) : on;
  if (!hit.length) return { ...base, state: "free", note: s.stackedOnId ? "Top of a stack" : "Free" };
  const first = hit.reduce((a, b) => (dayOf(a.startDate) <= dayOf(b.startDate) ? a : b));
  return { ...base, state: "inUse", note: dayOf(first.startDate) > dayOf(today) ? `From ${short(first.startDate)}` : "Booked" };
}
