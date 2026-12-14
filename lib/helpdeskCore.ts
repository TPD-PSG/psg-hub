// Help desk statuses and response times (14 Dec 2026). Pure, shared with the page and the tests.
export const TICKET_STATUSES = ["open", "in_progress", "waiting", "resolved", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const isTicketStatus = (v: unknown): v is TicketStatus => typeof v === "string" && (TICKET_STATUSES as readonly string[]).includes(v);

/** How soon someone should pick a ticket up, by priority (hours, round the clock). */
export const REPLY_TARGET_HOURS: Record<string, number> = { urgent: 4, high: 24, medium: 48, low: 120 };
const HOUR = 3_600_000;

export function replyDueAt(createdAt: Date, priority: string): Date {
  return new Date(createdAt.getTime() + (REPLY_TARGET_HOURS[priority] ?? REPLY_TARGET_HOURS.medium) * HOUR);
}

/** For an open ticket nobody has picked up: "late", "soon" (within a quarter of the target) or "ok". */
export function replyState(t: { createdAt: Date; priority: string; firstResponseAt: Date | null; status: string }, now: Date): "late" | "soon" | "ok" | "answered" {
  if (t.firstResponseAt || t.status !== "open") return "answered";
  const due = replyDueAt(t.createdAt, t.priority).getTime();
  if (now.getTime() > due) return "late";
  return due - now.getTime() < (REPLY_TARGET_HOURS[t.priority] ?? 48) * HOUR / 4 ? "soon" : "ok";
}

export function fmtHours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h * 10) / 10} h`.replace(".0 h", " h");
  return `${Math.round(h / 24 * 10) / 10} days`.replace(".0 days", " days");
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Tickets raised in the last `days`: typical time to first reply and to resolve, and how many met the target. */
export function responseStats(tickets: { createdAt: Date; priority: string; firstResponseAt: Date | null; resolvedAt: Date | null }[], now: Date, days = 90) {
  const from = now.getTime() - days * 86_400_000;
  const recent = tickets.filter(t => t.createdAt.getTime() >= from);
  const replied = recent.filter(t => t.firstResponseAt);
  const replyHours = replied.map(t => (t.firstResponseAt!.getTime() - t.createdAt.getTime()) / HOUR);
  const onTime = replied.filter(t => t.firstResponseAt!.getTime() <= replyDueAt(t.createdAt, t.priority).getTime()).length;
  const resolveHours = recent.filter(t => t.resolvedAt).map(t => (t.resolvedAt!.getTime() - t.createdAt.getTime()) / HOUR);
  return { raised: recent.length, replied: replied.length, medianReplyHours: median(replyHours), medianResolveHours: median(resolveHours), onTime, onTimePct: replied.length ? Math.round(onTime / replied.length * 100) : null };
}
