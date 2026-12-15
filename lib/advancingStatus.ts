// Advancing board columns and the automatic moves (15 Dec 2026, Toby). Pure, so the test runs it.
// A tour stop moves itself into In venue from its first get-in day, into Closed the day after it closes,
// and into Settled when "Contra settled" is ticked on its checklist (or the contra actual is entered).
// Automatic moves only go forward: a stop already further along stays where it is.
export const ADVANCING_ORDER = [
  "triage", "rider_released", "contra_in", "plans_drawn", "plans_released", "email_released", "in_venue", "closed", "settled",
] as const;

const rank = (s: string | null | undefined) => { const i = ADVANCING_ORDER.indexOf((s || "triage") as (typeof ADVANCING_ORDER)[number]); return i < 0 ? 0 : i; };
const later = (a: string, b: string) => (rank(b) > rank(a) ? b : a);
const ymd = (d: Date | string | null | undefined) => (d ? (typeof d === "string" ? d : d.toISOString()).slice(0, 10) : null);

/** Where a stop should sit today, given its dates; today is YYYY-MM-DD in the UK. */
export function datedStatus(current: string | null | undefined, stop: { loadInDate?: Date | string | null; startDate?: Date | string | null; endDate?: Date | string | null }, today: string): string {
  let s = current || "triage";
  const getIn = ymd(stop.loadInDate ?? stop.startDate), closes = ymd(stop.endDate);
  if (getIn && today >= getIn) s = later(s, "in_venue");
  if (closes && today > closes) s = later(s, "closed");
  return s;
}

/** After "Contra settled" is ticked (true) or unticked (false). */
export function settledStatus(current: string | null | undefined, settled: boolean): string {
  if (settled) return "settled";
  return current === "settled" ? "closed" : current || "triage";
}
