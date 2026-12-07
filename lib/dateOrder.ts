// Date ranges can't run backwards (Toby, 8 Dec 2026: a Fit Up saved as 25 Nov → 3 Nov). The routes that
// save a start and an end check them with this before saving; on an edit, a date not sent counts as the
// one already saved, so changing only the start can't leave the end before it either.
import { NextResponse } from "next/server";
import { toDate } from "@/lib/parse";

type Day = Date | string | null | undefined;

/** The calendar day (UTC date part) of a date, for comparing days not times. null if none. */
const dayOf = (d: Day): string | null => {
  if (!d) return null;
  const t = d instanceof Date ? d : new Date(d);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
};

/** The date to check: the one sent if the field was sent (blank = cleared), else the one saved. */
export function sentOr(body: Record<string, unknown>, key: string, saved?: Day): Day {
  if (body[key] === undefined) return saved ?? null;
  return toDate(body[key] as string) ?? null;
}

/**
 * Checks pairs of [earlier, later, message]. Returns a 400 for the first pair whose later day is
 * before its earlier day, else null. A pair with either date missing is fine.
 */
export function wrongWayRound(pairs: [Day, Day, string][]): NextResponse | null {
  for (const [a, b, msg] of pairs) {
    const x = dayOf(a), y = dayOf(b);
    if (x && y && y < x) return NextResponse.json({ error: msg }, { status: 400 });
  }
  return null;
}

export const END_BEFORE_START = "The end date is before the start date";
