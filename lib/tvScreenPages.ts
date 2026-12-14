// TV screens, stage 2 (14 Dec 2026): the data behind each page. A screen has no login, so these read
// every company's work, but only what's safe on a wall: names, shows, venues and dates, no money,
// no notes, and leave only as "off" (never its kind).
import { prisma } from "@/lib/prisma";
import { crewItems, staffItems } from "@/lib/plannerServer";
import { buildCrew, buildWeek, londonDay, weekFrom, type TvDate } from "@/lib/tvScreenCore";

const KEY_DATE_LABELS: Record<string, string> = {
  design_presentation: "Design presentation", pre_production: "Pre-production", first_rehearsal: "First rehearsal",
  rehearsal_period: "Rehearsals", load_in: "Get-in", fit_up: "Fit-up", technical_rehearsal: "Tech", dress_rehearsal: "Dress",
  preview: "Preview", press_night: "Press night", performance: "Performances", get_out: "Get-out", other: "Other",
};
export const PRIVATE = "Private show";
const at = (s: string, end = false) => new Date(`${s}T${end ? "23:59:59" : "00:00:00"}Z`);

/** Today & this week: key dates and tour stops of every live production, today and the next six days. */
export async function todayPage(now: Date) {
  const week = weekFrom(now);
  const from = at(week[0]), to = at(week[6], true);
  const span = { OR: [{ startDate: { lte: to }, endDate: { gte: from } }, { startDate: { gte: from, lte: to } }] };
  const prods = await prisma.production.findMany({
    where: { archived: false },
    select: {
      name: true, announcementStatus: true, color: true, internalStatus: true, venue: true, venueRef: { select: { name: true, city: true } },
      keyDates: { where: span, select: { type: true, label: true, startDate: true, endDate: true } },
      tourStops: {
        where: { OR: [{ loadInDate: { gte: from, lte: to } }, { endDate: { gte: from, lte: to } }, { performanceStart: { lte: to }, performanceEnd: { gte: from } }] },
        select: { loadInDate: true, endDate: true, performanceStart: true, performanceEnd: true, venue: { select: { name: true, city: true } } },
      },
    },
  });
  const dates: TvDate[] = [];
  for (const p of prods) {
    const pencil = p.internalStatus === "pencil";
    // Shows under NDA are never named on a wall screen
    const hide = p.announcementStatus === "nda";
    const show = hide ? PRIVATE : p.name;
    const home = hide ? null : p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue;
    for (const k of p.keyDates) {
      dates.push({ show, what: k.label || KEY_DATE_LABELS[k.type] || k.type, type: k.type, venue: home, color: p.color, pencil, from: londonDay(k.startDate), to: londonDay(k.endDate ?? k.startDate) });
    }
    for (const t of p.tourStops) {
      const v = hide || !t.venue ? null : [t.venue.name, t.venue.city].filter(Boolean).join(", ");
      if (t.loadInDate) dates.push({ show, what: "Get-in", type: "load_in", venue: v, color: p.color, pencil, from: londonDay(t.loadInDate), to: londonDay(t.loadInDate) });
      if (t.performanceStart) dates.push({ show, what: "Playing", type: "performance", venue: v, color: p.color, pencil, from: londonDay(t.performanceStart), to: londonDay(t.performanceEnd ?? t.performanceStart) });
      if (t.endDate) dates.push({ show, what: "Get-out", type: "get_out", venue: v, color: p.color, pencil, from: londonDay(t.endDate), to: londonDay(t.endDate) });
    }
  }
  const days = buildWeek(dates.filter(d => d.to >= week[0] && d.from <= week[6]), week);
  return { days, ins: days[0].lines.filter(l => l.mark === "in").length, outs: days[0].lines.filter(l => l.mark === "out").length };
}

/** Crew & staff out: who's working on which job today (crew bookings, show crew, staff on shows), and staff off. */
export async function crewPage(now: Date) {
  const today = londonDay(now);
  const [crew, staff] = await Promise.all([crewItems(null, today, today, null), staffItems(null, today, today, null)]);
  const onDay = (it: { from: string; to: string; days?: string[] | null }) => (it.days?.length ? it.days.includes(today) : it.from <= today && it.to >= today);
  const nda = await ndaGroups();
  const [crewNames, staffNames] = await Promise.all([
    crew.size ? prisma.crew.findMany({ where: { id: { in: [...crew.keys()] } }, select: { id: true, name: true } }) : [],
    staff.size ? prisma.user.findMany({ where: { id: { in: [...staff.keys()] }, deactivatedAt: null }, select: { id: true, name: true, email: true } }) : [],
  ]);
  const cName = new Map(crewNames.map(c => [c.id, c.name]));
  const sName = new Map(staffNames.map(u => [u.id, u.name || u.email.split("@")[0]]));
  const work: Parameters<typeof buildCrew>[0] = [];
  const off: Parameters<typeof buildCrew>[1] = [];
  // Staff activities are typed in capitals ("GET IN"): calmer on a wall as "Get in" (short ones like LX stay)
  const calm = (t: string) => (t === t.toUpperCase() && /[A-Z]{2}/.test(t) && /\s/.test(t) ? t.charAt(0) + t.slice(1).toLowerCase() : t);
  const role = (sub: string | null | undefined) => (sub ?? "").split(" · ").filter(s => s && s !== "pencil").map(calm).join(" · ") || null;
  for (const [id, items] of crew) {
    const name = cName.get(id);
    if (!name) continue;
    for (const it of items) if (onDay(it)) work.push({ job: nda.has(it.group) ? PRIVATE : it.label, group: it.group, name, role: role(it.sub), pencil: !!it.pending });
  }
  for (const [id, items] of staff) {
    const name = sName.get(id);
    if (!name) continue;
    for (const it of items) {
      if (!onDay(it)) continue;
      if (it.kind === "leave") { if (!it.pending) off.push({ name, note: it.sub ?? null }); continue; }
      work.push({ job: nda.has(it.group) ? PRIVATE : it.label, group: it.group, name, role: role(it.sub), pencil: !!it.pending });
    }
  }
  return buildCrew(work, off);
}

/** The planner groups (p<production>, cp<crew booking>) of shows under NDA, so their names stay off the wall. */
async function ndaGroups() {
  const prods = await prisma.production.findMany({ where: { announcementStatus: "nda" }, select: { id: true, crewPlans: { select: { id: true } } } });
  return new Set(prods.flatMap(p => [`p${p.id}`, ...p.crewPlans.map(c => `cp${c.id}`)]));
}
