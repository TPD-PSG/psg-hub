// Crew app (stage 3d, 7 Dec 2026): Me. Their own tickets (with expiry, and a photo of each) and the
// days they can't work. They can add both; they can remove what they added themselves (anything the
// office added stays, so they ask the office). A can't-work block over a day they're booked or
// pencilled on is allowed, but they're told, and so is the PM of each booking.
import { prisma } from "@/lib/prisma";
import { readPlan } from "@/lib/crewPlanCore";
import { BUSY, datesOf, readIds } from "@/lib/crewPickCore";
import { QUAL_KINDS, qualState, type QualKind } from "@/lib/crewCore";
import { notify } from "@/lib/clientPortal";
import { londonToday } from "@/lib/today";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function myTickets(crewId: number, userId: number) {
  const rows = await prisma.crewQualification.findMany({ where: { crewId }, orderBy: [{ expiresAt: "asc" }, { id: "asc" }], select: { id: true, kind: true, title: true, number: true, issuedAt: true, expiresAt: true, fileName: true, addedById: true } });
  return {
    tickets: rows.map(q => ({
      id: q.id, kind: q.kind, kindLabel: QUAL_KINDS[q.kind as QualKind] ?? q.kind, title: q.title, number: q.number,
      issuedAt: day(q.issuedAt), expiresAt: day(q.expiresAt), state: qualState(q.expiresAt), hasCopy: !!q.fileName, canRemove: q.addedById === userId,
    })),
    kinds: Object.entries(QUAL_KINDS).map(([value, label]) => ({ value, label })),
  };
}

export async function myDaysOff(crewId: number, userId: number, today = londonToday()) {
  const rows = await prisma.crewUnavailable.findMany({ where: { crewId, endDate: { gte: new Date(`${today}T00:00:00Z`) } }, orderBy: { startDate: "asc" }, select: { id: true, startDate: true, endDate: true, reason: true, addedById: true } });
  return { daysOff: rows.map(r => ({ id: r.id, startDate: day(r.startDate)!, endDate: day(r.endDate)!, reason: r.reason, canRemove: r.addedById === userId })) };
}

/** Bookings (pencilled onwards) they're on between two days, with the days that clash. */
export async function bookedBetween(crewId: number, from: string, to: string) {
  const picks = await prisma.crewPlanPick.findMany({ where: { crewId, status: { in: BUSY }, plan: { isTemplate: false, status: { not: "cancelled" } } }, select: { id: true, dayIds: true, plan: { select: { id: true, name: true, content: true, pmId: true, createdById: true } } } });
  return picks.map(k => ({ k, days: datesOf(readPlan(k.plan.content), readIds(k.dayIds)).filter(d => d >= from && d <= to).sort() })).filter(x => x.days.length);
}

/** Tell each clashing booking's PM. */
export async function tellPmsOfDaysOff(name: string, clashes: Awaited<ReturnType<typeof bookedBetween>>, reason: string | null) {
  for (const { k, days } of clashes) {
    const to = k.plan.pmId ?? k.plan.createdById;
    if (!to) continue;
    await notify([to], {
      kind: "crew_booking_answered", title: `${name} says they can't work ${days.length === 1 ? days[0] : `${days[0]} to ${days[days.length - 1]}`}, while booked on ${k.plan.name}`,
      body: reason, link: `/crew/bookings/${k.plan.id}#people`,
    }).catch(() => null);
  }
}
