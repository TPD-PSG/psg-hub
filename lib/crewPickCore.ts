// Replacing TeamTrack, stage 2b (7 Dec 2026): picking people for a crew booking and sending it. The
// rules shared by the server, the pages and the tests (no server imports).
import { CREW_CHIEF, cellKey, type PlanContent, type RoleType } from "./crewPlanCore.ts";

export const PICK_STATUS = {
  quote: "Quote", pencil: "Pencil", confirmed: "Confirmed", sheet_sent: "Sheet sent", times_confirmed: "Times confirmed", declined: "Declined", released: "Released",
} as const;
export type PickStatus = keyof typeof PICK_STATUS;
export const isPickStatus = (v: unknown): v is PickStatus => typeof v === "string" && Object.prototype.hasOwnProperty.call(PICK_STATUS, v);
/** What each status means, for the page. */
export const PICK_STATUS_HELP: Record<PickStatus, string> = {
  quote: "Picked, not told yet",
  pencil: "Asked to hold the dates",
  confirmed: "Booked and told",
  sheet_sent: "The crew info pack has gone to them",
  times_confirmed: "Their worked times are confirmed for pay",
  declined: "They can't do it: the place is open again",
  released: "We let them go: the place is open again",
};
/** Statuses that fill a place on the plan. */
export const FILLS: PickStatus[] = ["quote", "pencil", "confirmed", "sheet_sent", "times_confirmed"];
/** Statuses that make someone busy on those days elsewhere in the Hub (clash warnings, the planner). */
export const BUSY: PickStatus[] = ["pencil", "confirmed", "sheet_sent", "times_confirmed"];
/** Statuses the PM can set by hand. Declined only comes from the person (or the PM recording it). */
export const SETTABLE: PickStatus[] = ["quote", "pencil", "confirmed", "sheet_sent", "times_confirmed", "declined", "released"];

export const HOTEL = { booked: "Hotel booked by us", none: "No hotel", own: "Own arrangements" } as const;
export type Hotel = keyof typeof HOTEL;
export const isHotel = (v: unknown): v is Hotel => typeof v === "string" && Object.prototype.hasOwnProperty.call(HOTEL, v);
/** Hotel by worker type: freelancers have one booked, crew have none (unless changed), staff make their own. */
export const hotelDefault = (type: RoleType | string): Hotel => (type === "freelancer" ? "booked" : type === "staff" ? "own" : "none");

export const readIds = (raw: string | null | undefined): string[] => {
  try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
};

/** The days a role needs people on, in plan order. */
export const roleDays = (p: PlanContent, roleId: string) => p.days.filter(d => (p.cells[cellKey(roleId, d.id)]?.count ?? 0) > 0).map(d => d.id);
/** The dates of some of the plan's days (undated days left out). */
export const datesOf = (p: PlanContent, dayIds: string[]) => p.days.filter(d => dayIds.includes(d.id) && d.date).map(d => d.date!);
/** The job's Crew Chief role, if it needs one: the role is on the plan with someone on a day. Null when
 *  the job has no crew chief (optional since 8 Dec 2026), so nobody is told one "will be confirmed". */
export const chiefRole = (p: PlanContent) => {
  const r = p.roles.find(x => x.role.toLowerCase() === CREW_CHIEF.toLowerCase());
  return r && p.days.some(d => (p.cells[cellKey(r.id, d.id)]?.count ?? 0) > 0) ? r : null;
};

export type PickLike = { id: number; roleId: string; dayIds: string[]; status: string };

/** Day by day, how many each role needs, how many are picked, and what's still open. */
export function places(p: PlanContent, picks: PickLike[]) {
  const out: { roleId: string; dayId: string; needed: number; filled: number; open: number; over: number }[] = [];
  for (const r of p.roles) for (const d of p.days) {
    const needed = p.cells[cellKey(r.id, d.id)]?.count ?? 0;
    const filled = picks.filter(k => k.roleId === r.id && k.dayIds.includes(d.id) && FILLS.includes(k.status as PickStatus)).length;
    if (!needed && !filled) continue;
    out.push({ roleId: r.id, dayId: d.id, needed, filled, open: Math.max(0, needed - filled), over: Math.max(0, filled - needed) });
  }
  return out;
}

/** The days a pick may work: only the role's days on the plan, in plan order, at least one. */
export function cleanDays(p: PlanContent, roleId: string, raw: unknown): { data: string[] } | { error: string } {
  const want = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : roleDays(p, roleId);
  const ok = roleDays(p, roleId).filter(id => want.includes(id));
  if (!ok.length) return { error: "Pick at least one of the role's days" };
  return { data: ok };
}

/** Does someone do this role: their main department or one of their other skills, matched loosely. */
export function doesRole(role: string, discipline: string | null | undefined, skills: string[]) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const r = norm(role);
  if (!r) return false;
  return [discipline ?? "", ...skills].map(norm).filter(Boolean).some(s => s === r || s.includes(r) || r.includes(s));
}

/** Tickets (and, for freelancers, public liability insurance) that have run out by the last day. */
export function outOfDate(lastDay: string | null, quals: { title: string; expiresAt: Date | string | null }[], insuranceExpiry: Date | string | null, freelancer: boolean) {
  if (!lastDay) return [];
  const day = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
  const out = quals.filter(q => q.expiresAt && day(q.expiresAt) < lastDay).map(q => q.title);
  if (freelancer && (!insuranceExpiry || day(insuranceExpiry) < lastDay)) out.push(insuranceExpiry ? "Public liability insurance" : "No public liability insurance on file");
  return out;
}

/** Which of the dates fall in someone's can't-work blocks. */
export function blockedDates(dates: string[], blocks: { startDate: Date | string; endDate: Date | string }[]) {
  const day = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);
  return dates.filter(x => blocks.some(b => day(b.startDate) <= x && x <= day(b.endDate)));
}

/** Sending moves people on: quote → pencil or confirmed; pencil → confirmed. Re-sending the same is a reminder. */
export function canSend(from: string, as: "pencil" | "confirmed") {
  if (as === "pencil") return from === "quote" || from === "pencil";
  return from === "quote" || from === "pencil" || from === "confirmed";
}

/** What they see at the top of their link. */
export function pickMessage(status: string, answer: string | null, past: boolean) {
  if (status === "declined") return "You've said you can't do this. Thanks for letting us know.";
  if (status === "released") return "We no longer need you for this one. Sorry for the change.";
  if (past) return "This job has finished. Thank you!";
  if (status === "pencil") return answer === "accepted" ? "You're holding these dates for us. We'll confirm soon." : "We've pencilled you in. Can you hold these dates?";
  if (status === "quote") return "Nothing's been sent to you yet.";
  return answer === "accepted" ? "You're booked and you've accepted. See you there!" : "You're booked. Please accept, or tell us if you can't do it.";
}
