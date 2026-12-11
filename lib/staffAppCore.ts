// Phone apps stage 5 (9 Dec 2026): PMs and the office, every day. Pure rules for the staff side of the
// PSG Hub app: the week, what counts as "my" crew booking, and the order things that need you show in.

export const DAY = 86_400_000;
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const msOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const isIsoDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(`${v}T00:00:00Z`));

/** The Monday on or before a day. */
export function mondayOf(iso: string) {
  const ms = msOf(iso);
  const dow = new Date(ms).getUTCDay(); // 0 Sunday
  return isoOf(ms - ((dow + 6) % 7) * DAY);
}
/** Seven days from a Monday. */
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => isoOf(msOf(monday) + i * DAY));
export const addDays = (iso: string, n: number) => isoOf(msOf(iso) + n * DAY);

/** A crew booking is mine when I'm its PM, or I made it and nobody's named as PM. */
export const isMyPlan = (p: { pmId: number | null; createdById: number | null }, me: number) => p.pmId === me || (p.pmId == null && p.createdById === me);

/** What needs you, in the order it shows on Today. */
export const NEED_ORDER = ["times", "answers", "places", "invoices", "pos", "crewExpenses", "expenses", "leave", "recruitment", "costers", "hs", "tasks", "signoff"] as const;
export type NeedKind = (typeof NEED_ORDER)[number];
export type Need = { kind: NeedKind; count: number; title: string; sub: string | null; to: string };

/** The line on Today for each kind of thing waiting on you (null when there's none). */
export function needLine(kind: NeedKind, count: number, sub: string | null = null): Need | null {
  if (!count) return null;
  const n = (one: string, many: string) => (count === 1 ? one : many.replace("#", String(count)));
  const t: Record<NeedKind, [string, string]> = {
    times: [n("1 day of worked times to confirm", "# days of worked times to confirm"), "/approve?tab=times"],
    answers: [n("1 new answer from crew", "# new answers from crew"), "/crew"],
    places: [n("1 place to fill", "# places to fill"), "/crew"],
    invoices: [n("1 supplier invoice to approve", "# supplier invoices to approve"), "/approve?tab=invoices"],
    pos: [n("1 purchase order to approve", "# purchase orders to approve"), "/approve?tab=pos"],
    crewExpenses: [n("1 crew expense to check", "# crew expenses to check"), "/approve?tab=expenses"],
    expenses: [n("1 staff expense to approve", "# staff expenses to approve"), "/approve?tab=expenses"],
    leave: [n("1 holiday request to answer", "# holiday requests to answer"), "/approve?tab=leave"],
    recruitment: [n("1 job or offer to approve", "# jobs and offers to approve"), "/approve?tab=recruitment"],
    costers: [n("1 staffing coster to sign off", "# staffing costers to sign off"), "/approve?tab=costers"],
    hs: [n("1 H&S sign-off waiting on you", "# H&S sign-offs waiting on you"), "/approve?tab=hs"],
    tasks: [n("1 task due today or late", "# tasks due today or late"), "/tasks"],
    signoff: [n("1 task to sign off", "# tasks to sign off"), "/tasks"],
  };
  return { kind, count, title: t[kind][0], sub, to: t[kind][1] };
}

/** A task's due line: late, today, or the day. */
export function dueWords(due: string | null, today: string) {
  if (!due) return null;
  if (due < today) return "Late";
  if (due === today) return "Due today";
  return null;
}
