// Replacing TeamTrack, stage 1d (7 Dec 2026): each PSG staff login's weekly hours and opt-out, for the
// Working hours page. Admins see everyone; anyone else sees only themselves.
import { prisma } from "@/lib/prisma";
import { averageHours, optOutState, weeklyHours, wtdFlag, WTD_WEEKS } from "@/lib/workingTimeCore";

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function workingHours(userIds: number[] | null, today = new Date()) {
  const since = new Date(today.getTime() - (WTD_WEEKS * 7 + 7) * 86_400_000);
  const people = await prisma.user.findMany({
    where: { role: { in: ["admin", "member"] }, deactivatedAt: null, ...(userIds ? { id: { in: userIds } } : {}) },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  });
  const ids = people.map(p => p.id);
  const [clocks, entries, optOuts] = await Promise.all([
    prisma.clockEntry.findMany({ where: { userId: { in: ids }, startAt: { gte: since } }, select: { userId: true, startAt: true, endAt: true } }),
    prisma.timeEntry.findMany({ where: { userId: { in: ids }, date: { gte: since } }, select: { userId: true, date: true, days: true } }),
    prisma.workingTimeOptOut.findMany({ where: { userId: { in: ids } }, orderBy: { signedAt: "desc" }, include: { recordedBy: { select: { name: true } } } }),
  ]);
  return people.map(p => {
    const weeks = weeklyHours(clocks.filter(c => c.userId === p.id), entries.filter(e => e.userId === p.id), today);
    const o = optOuts.find(x => x.userId === p.id) ?? null;
    const state = optOutState(o, today);
    const avg = averageHours(weeks);
    return {
      id: p.id, name: p.name,
      thisWeek: weeks[weeks.length - 1]?.hours ?? 0, lastWeek: weeks[weeks.length - 2]?.hours ?? 0, average: avg,
      estimated: weeks.some(w => w.estimated), weeks, flag: wtdFlag(avg, state),
      optOut: o && { id: o.id, state, signedAt: day(o.signedAt)!, noticeAt: day(o.noticeAt), endsAt: day(o.endsAt), note: o.note, recordedBy: o.recordedBy?.name ?? null },
    };
  });
}
