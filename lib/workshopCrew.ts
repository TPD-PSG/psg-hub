// Replacing TeamTrack, TWS stage part b (7 Dec 2026): who's in the workshop, week by week. TWS people
// down the side, weeks across: their build bookings (booked or pencilled), "Busy (PSG)" when someone
// linked to the crew directory is on PSG work (only the word: TWS never sees PSG's jobs or rates),
// "Not available" from the crew app, and the dates they've said they're free. Bank holidays are
// marked in the week headings and left out of the day counts. Also the workshop day settings.
import { prisma } from "@/lib/prisma";
import { crewItems } from "@/lib/plannerServer";
import { readWorkshopDay, workshopDays, workshopWeeks, inWeek, mondayOf, type WorkshopDay } from "@/lib/workshopDayCore";

const key = (entityId: number) => `workshopDay:${entityId}`;
const d10 = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function workshopDay(entityId: number): Promise<WorkshopDay> {
  return readWorkshopDay((await prisma.setting.findUnique({ where: { key: key(entityId) } }))?.value);
}

export async function saveWorkshopDay(entityId: number, day: WorkshopDay) {
  const value = JSON.stringify(day);
  await prisma.setting.upsert({ where: { key: key(entityId) }, update: { value }, create: { key: key(entityId), value } });
}

export type WeekCell = { kind: "booked" | "pencil" | "psg" | "off" | "free"; label: string; days?: number; jobId?: number };

/** The grid: weeks from the Monday of `from`, every active profile in the workshop. */
export async function workshopCrewGrid(entityId: number, from: string, weeks: number) {
  const ws = workshopWeeks(mondayOf(from), weeks);
  const start = ws[0].monday, end = ws[ws.length - 1].sunday;
  const at = (s: string) => new Date(`${s}T00:00:00Z`);
  const profiles = await prisma.staffProfile.findMany({
    where: { entityId, archived: false },
    select: {
      id: true, name: true, primaryDiscipline: true, crewId: true,
      availability: { where: { fromDate: { lte: at(end) }, toDate: { gte: at(start) } }, select: { fromDate: true, toDate: true } },
      bookings: {
        where: { status: { in: ["booked", "pencil"] }, startDate: { not: null, lte: at(end) }, endDate: { not: null, gte: at(start) } },
        select: { jobId: true, status: true, startDate: true, endDate: true, job: { select: { number: true, title: true, status: true } }, weeks: { select: { monday: true, status: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
  const crewIds = profiles.map(p => p.crewId).filter((x): x is number => !!x);
  const [psg, off] = crewIds.length ? await Promise.all([
    crewItems(crewIds, start, end, null),
    prisma.crewUnavailable.findMany({ where: { crewId: { in: crewIds }, startDate: { lte: at(end) }, endDate: { gte: at(start) } }, select: { crewId: true, startDate: true, endDate: true } }),
  ]) : [new Map(), []];

  const rows = profiles.map(p => {
    const cells = ws.map(w => {
      const out: WeekCell[] = [];
      for (const b of p.bookings) {
        if (b.job.status === "cancelled") continue;
        const f = d10(b.startDate)!, t = d10(b.endDate)!;
        if (!inWeek(f, t, w)) continue;
        // An offer answered week by week (TWS stage part c): declined weeks drop off, waiting weeks are pencils
        const ans = b.weeks.length ? b.weeks.find(x => d10(x.monday) === w.monday)?.status : null;
        if (ans === "declined" || (b.weeks.length && !ans)) continue;
        const days = workshopDays(f > w.monday ? f : w.monday, t < w.sunday ? t : w.sunday).length;
        const kind = ans ? (ans === "accepted" ? "booked" : "pencil") : b.status === "booked" ? "booked" : "pencil";
        out.push({ kind, label: `${b.job.number} ${b.job.title}`, days, jobId: b.jobId });
      }
      if (p.crewId) {
        const busy = (psg.get(p.crewId) ?? []).filter((it: { from: string; to: string; days?: string[] | null }) =>
          it.days ? it.days.some(d => d >= w.monday && d <= w.sunday) : inWeek(it.from, it.to, w));
        if (busy.length) out.push({ kind: "psg", label: "Busy (PSG)" });
        if (off.some(o => o.crewId === p.crewId && inWeek(d10(o.startDate)!, d10(o.endDate)!, w))) out.push({ kind: "off", label: "Not available" });
      }
      if (!out.length && p.availability.some(a => inWeek(d10(a.fromDate)!, d10(a.toDate)!, w))) out.push({ kind: "free", label: "Said they're free" });
      return out;
    });
    return { id: p.id, name: p.name, department: p.primaryDiscipline, linked: !!p.crewId, cells };
  });
  return { weeks: ws, rows };
}
