// Events stage 4.3: the daily check for event management fees still unpaid at the build. Tells the events lead and
// Finance (anyone whose events role is Finance) once a week before the build and once on the build day.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { eventsRoleOf } from "@/lib/eventsCore";
import { londonToday } from "@/lib/today";
import { feeWarning } from "@/lib/eventFeeWarnCore";

const FEE_INCLUDE = { where: { kind: "event" }, select: { amount: true, dueDate: true, paidAt: true, invoice: { select: { status: true, voidedAt: true, paidAt: true } } } } as const;

/** The warning for one event, for its Fee box and the events list. */
export async function eventFeeWarning(eventId: number) {
  const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { status: true, liveEnd: true, production: { select: { startDate: true, endDate: true, feeStages: FEE_INCLUDE } } } });
  if (!e) return null;
  return feeWarning({ status: e.status, build: e.production.startDate, end: e.production.endDate ?? e.liveEnd }, e.production.feeStages, londonToday());
}

export async function financeUserIds() {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["member", "admin"] }, permissions: { not: null } }, select: { id: true, role: true, permissions: true } });
  return users.filter(u => u.role === "member" && eventsRoleOf(u.role, u.permissions) === "finance").map(u => u.id);
}

export async function runEventFeeWarnings() {
  try {
    const today = londonToday();
    const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 8 * 864e5);
    const events = await prisma.eventRecord.findMany({
      where: { status: { in: ["pencilled", "confirmed", "live"] }, production: { startDate: { lte: soon }, archived: false } },
      select: { id: true, status: true, liveEnd: true, eventsLeadId: true, feeWarnings: { select: { kind: true } }, production: { select: { name: true, startDate: true, endDate: true, feeStages: FEE_INCLUDE } } },
    });
    let finance: number[] | null = null;
    for (const e of events) {
      const w = feeWarning({ status: e.status, build: e.production.startDate, end: e.production.endDate ?? e.liveEnd }, e.production.feeStages, today);
      if (!w?.send || e.feeWarnings.some(x => x.kind === w.send)) continue;
      // On the build day after a missed week warning, only the build one goes
      const made = await prisma.eventFeeWarning.create({ data: { eventRecordId: e.id, kind: w.send, amount: w.amount } }).catch(() => null);
      if (!made) continue;
      finance ??= await financeUserIds();
      const to = [...new Set([...(e.eventsLeadId ? [e.eventsLeadId] : []), ...finance])];
      await notify(to, { kind: "event_fee_due_build", title: `${e.production.name}: fee still due ${w.send === "build" ? "at the build" : "before the build"}`, body: `${w.text}. A warning only: the event goes ahead.`, link: `/events/${e.id}?section=overview` });
    }
  } catch (err) {
    console.error("[event fee warnings]", err instanceof Error ? err.message : err);
  }
}
