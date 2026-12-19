// Events stage 4.3 (19 Dec 2026): an event management fee payment still unpaid at the build. A warning only (Toby):
// shown from two weeks before the build until the event is over, and sent to the events lead and Finance a week
// before and on the build day. Pure rules, shared with the tests.

export const SHOW_FROM_DAYS = 14;
export const WARN_WEEK_DAYS = 7;
const WATCH = new Set(["pencilled", "confirmed", "live"]);

type Inv = { status: string; voidedAt?: Date | string | null; paidAt?: Date | string | null } | null | undefined;
export type FeeStageIn = { amount: number; dueDate: Date | string | null; paidAt: Date | string | null; invoice?: Inv };
const iso = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dm = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
export const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function stagePaid(s: FeeStageIn): boolean {
  const live = !!s.invoice && s.invoice.status !== "void" && !s.invoice.voidedAt;
  return !!s.paidAt || (live && (!!s.invoice!.paidAt || s.invoice!.status === "paid"));
}

/** Payments due by the build (or with no date) and not paid. */
export function dueByBuild(stages: FeeStageIn[], build: string) {
  return stages.filter(s => !stagePaid(s) && (!s.dueDate || iso(s.dueDate) <= build));
}

/**
 * The warning for an event, or null. `stage`: "soon" (within two weeks of the build), "week" (a week or less),
 * "build" (the build has started, the event isn't over). `send`: which alert is due now, if any.
 */
export function feeWarning(e: { status: string; build: Date | string | null; end: Date | string | null }, stages: FeeStageIn[], today: string) {
  if (!WATCH.has(e.status) || !e.build) return null;
  const build = iso(e.build), end = e.end ? iso(e.end) : build;
  if (today < addDays(build, -SHOW_FROM_DAYS) || today > end) return null;
  const due = dueByBuild(stages, build);
  if (!due.length) return null;
  const amount = Math.round(due.reduce((t, s) => t + s.amount, 0) * 100) / 100;
  const stage = today >= build ? "build" : today >= addDays(build, -WARN_WEEK_DAYS) ? "week" : "soon";
  const text = stage === "build"
    ? `${gbp(amount)} of the event management fee is still unpaid and the build has started (${dm(build)})`
    : `${gbp(amount)} of the event management fee is still to be paid before the build on ${dm(build)}`;
  return { amount, count: due.length, build, stage, text, send: stage === "soon" ? null : (stage as "week" | "build") };
}
