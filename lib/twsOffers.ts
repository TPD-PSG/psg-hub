// Replacing TeamTrack, TWS stage part c (7 Dec 2026): workshop offers through the crew app. From a
// build's Staffing, "Send offer" splits the booking into weeks of workshop days and sends it to the
// person's crew app (anyone with an email: someone not yet in the crew directory is added as TWS-only).
// They answer each week. Toby's answers: they keep the weeks they accept, their days go down to match,
// and the build lead, the build's PM and the workshop managers hear which weeks are unfilled.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { workshopManagers } from "@/lib/workshopCalendar";
import { linkProfile, addToDirectory } from "@/lib/twsLink";
import { offerWeeks, offerState, weekLabel, type WeekAnswer } from "@/lib/twsOfferCore";
import { workshopDay } from "@/lib/workshopCrew";
import { workshopHours } from "@/lib/workshopDayCore";
import { departmentLabel } from "@/lib/staffing";
import { syncTwsPoQuietly } from "@/lib/twsPay";
import { londonToday } from "@/lib/today";

const d10 = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const at = (s: string) => new Date(`${s}T00:00:00Z`);

/** Make the booking's weeks match its dates: new weeks offered, answered weeks kept, weeks now outside dropped. */
async function syncWeeks(bookingId: number, start: string, end: string) {
  const want = offerWeeks(start, end);
  const have = await prisma.buildStaffWeek.findMany({ where: { bookingId } });
  const wanted = new Set(want.map(w => w.monday));
  await prisma.buildStaffWeek.deleteMany({ where: { bookingId, id: { in: have.filter(h => !wanted.has(d10(h.monday)!)).map(h => h.id) } } });
  for (const w of want) {
    const h = have.find(x => d10(x.monday) === w.monday);
    if (!h) await prisma.buildStaffWeek.create({ data: { bookingId, monday: at(w.monday), days: w.days.length } });
    else if (h.days !== w.days.length) await prisma.buildStaffWeek.update({ where: { id: h.id }, data: { days: w.days.length, ...(h.status === "accepted" && w.days.length > h.days ? { status: "offered", answeredAt: null } : {}) } });
  }
  return want.length;
}

/** The booking's status and days from its weeks. */
async function settle(bookingId: number) {
  const weeks = await prisma.buildStaffWeek.findMany({ where: { bookingId }, select: { monday: true, days: true, status: true } });
  const s = offerState(weeks.map(w => ({ monday: d10(w.monday)!, days: w.days, status: w.status as WeekAnswer })));
  await prisma.buildStaff.update({ where: { id: bookingId }, data: { status: s.status, ...(s.answered ? { days: s.days } : {}) } });
  await syncTwsPoQuietly(bookingId); // TWS stage part d: the TWS PO follows the accepted weeks
  return s;
}

/** Send (or re-send after a change of dates) a booking as an offer to the crew app. */
export async function sendOffer(bookingId: number, byUserId?: number) {
  const b = await prisma.buildStaff.findUnique({
    where: { id: bookingId },
    select: { id: true, startDate: true, endDate: true, profile: { select: { id: true, name: true, email: true, crewId: true } }, job: { select: { number: true, title: true, status: true } } },
  });
  if (!b) return { error: "Not found", status: 404 };
  if (b.job.status !== "active") return { error: "This build isn't active", status: 400 };
  if (!b.startDate || !b.endDate) return { error: "Give them a start and end date first", status: 400 };
  if (!b.profile.email) return { error: `${b.profile.name} has no email: book them by hand, or add their email on Staff`, status: 400 };
  // Into the crew directory (one record, one login): the same email there, else new as TWS-only
  let crewId = b.profile.crewId;
  if (!crewId) {
    const same = await prisma.crew.findFirst({ where: { email: b.profile.email.toLowerCase() }, select: { id: true } });
    const r = same ? await linkProfile(b.profile.id, same.id) : await addToDirectory(b.profile.id);
    if ("error" in r) return r;
    crewId = same?.id ?? (await prisma.staffProfile.findUnique({ where: { id: b.profile.id }, select: { crewId: true } }))?.crewId ?? null;
  }
  const n = await syncWeeks(b.id, d10(b.startDate)!, d10(b.endDate)!);
  if (!n) return { error: "There are no workshop days between those dates (weekends and bank holidays don't count)", status: 400 };
  await prisma.buildStaff.update({ where: { id: b.id }, data: { offeredAt: new Date(), ...(byUserId ? { offeredById: byUserId } : {}) } });
  const s = await settle(b.id);
  const login = (await prisma.crew.findUnique({ where: { id: crewId! }, select: { userId: true } }))?.userId ?? null;
  if (login && s.waiting) await notify([login], { kind: "crew_booking", title: `Workshop offer: ${b.job.number} ${b.job.title}`, body: `${s.waiting} week${s.waiting === 1 ? "" : "s"} to answer. You can take each week separately.`, link: "/crew-app" }).catch(() => null);
  return { ok: true as const, weeks: n, waiting: s.waiting, hasLogin: !!login };
}

/** After a booking's dates change on Staffing: keep its offer in step (only if it was sent). */
export async function resyncOffer(bookingId: number) {
  const b = await prisma.buildStaff.findUnique({ where: { id: bookingId }, select: { offeredAt: true, startDate: true, endDate: true } });
  if (!b?.offeredAt || !b.startDate || !b.endDate) return;
  await syncWeeks(bookingId, d10(b.startDate)!, d10(b.endDate)!);
  await settle(bookingId);
}

/** Who hears about unfilled weeks: the department's build lead, the build's PM, the workshop managers. */
async function teamFor(jobId: number, department: string, entityId: number) {
  const [lead, job, managers] = await Promise.all([
    prisma.buildStaff.findFirst({ where: { jobId, department, head: true }, select: { profile: { select: { email: true } } } }),
    prisma.job.findUnique({ where: { id: jobId }, select: { pmUserId: true } }),
    workshopManagers(entityId),
  ]);
  const leadUser = lead?.profile.email ? await prisma.user.findUnique({ where: { email: lead.profile.email.toLowerCase() }, select: { id: true } }) : null;
  return [...new Set([leadUser?.id, job?.pmUserId, ...managers].filter((x): x is number => !!x))];
}

/** Their answer, week by week, from the crew app. Only weeks still waiting can be answered. */
export async function answerOffer(crewId: number, bookingId: number, answers: Record<string, "accepted" | "declined">) {
  const b = await prisma.buildStaff.findFirst({
    where: { id: bookingId, profile: { crewId }, offeredAt: { not: null } },
    select: { id: true, jobId: true, department: true, profile: { select: { name: true } }, job: { select: { number: true, title: true, entityId: true, status: true } }, weeks: { select: { id: true, monday: true, status: true } } },
  });
  if (!b) return { error: "Not found", status: 404 };
  if (b.job.status !== "active") return { error: "This build isn't going ahead any more", status: 400 };
  const newlyDeclined: string[] = [];
  for (const [monday, answer] of Object.entries(answers)) {
    const w = b.weeks.find(x => d10(x.monday) === monday);
    if (!w || !answer) return { error: "That week isn't on the offer", status: 400 };
    if (w.status !== "offered") return { error: `You've already answered ${weekLabel(monday)}: ask the workshop to change it`, status: 409 };
  }
  for (const [monday, answer] of Object.entries(answers)) {
    const w = b.weeks.find(x => d10(x.monday) === monday)!;
    await prisma.buildStaffWeek.update({ where: { id: w.id }, data: { status: answer, answeredAt: new Date() } });
    if (answer === "declined") newlyDeclined.push(monday);
  }
  const s = await settle(b.id);
  if (newlyDeclined.length && b.job.entityId) {
    const who = await teamFor(b.jobId, b.department, b.job.entityId);
    const weeks = newlyDeclined.sort().map(weekLabel).join(", ");
    await notify(who, {
      kind: "crew_booking",
      title: s.status === "contacted" ? `${b.profile.name} can't do ${b.job.number} ${b.job.title}` : `${b.profile.name} can't do ${weeks} on ${b.job.number} ${b.job.title}`,
      body: `${departmentLabel(b.department)}: ${weeks} ${newlyDeclined.length === 1 ? "is" : "are"} unfilled.`,
      link: `/spaces/${(await prisma.entity.findUnique({ where: { id: b.job.entityId }, select: { slug: true } }))?.slug}/jobs/${b.jobId}`,
    }).catch(() => null);
  }
  return { ok: true as const, state: s };
}

/** The crew app's workshop section: offers waiting and workshop jobs they're on, with the job page details. */
export async function myWorkshopJobs(crewId: number, todayRaw?: string) {
  const today = todayRaw ?? londonToday();
  const rows = await prisma.buildStaff.findMany({
    where: { profile: { crewId, archived: false }, offeredAt: { not: null }, endDate: { gte: at(today) }, job: { status: "active" }, weeks: { some: { status: { in: ["offered", "accepted"] } } } },
    select: {
      id: true, jobId: true, department: true, head: true, startDate: true, notes: true,
      profile: { select: { dayRate: true, weekRate: true } },
      weeks: { select: { monday: true, days: true, status: true }, orderBy: { monday: "asc" } },
      job: { select: { number: true, title: true, entityId: true, entity: { select: { name: true, slug: true } }, forProduction: { select: { name: true } }, pmUser: { select: { name: true } } } },
    },
    orderBy: { startDate: "asc" },
  });
  return Promise.all(rows.map(async r => {
    const entityId = r.job.entityId!;
    const [day, team] = await Promise.all([
      workshopDay(entityId),
      prisma.buildStaff.findMany({ where: { jobId: r.jobId, status: "booked", id: { not: r.id } }, select: { department: true, head: true, profile: { select: { name: true, phone: true } } }, orderBy: [{ head: "desc" }] }),
    ]);
    const lead = team.find(t => t.head && t.department === r.department) ?? team.find(t => t.head);
    return {
      id: r.id, company: "TWS" as const,
      job: { number: r.job.number, title: r.job.title, show: r.job.forProduction?.name ?? null, workshop: r.job.entity?.name ?? "The workshop", slug: r.job.entity?.slug ?? null },
      role: departmentLabel(r.department), youLead: r.head,
      weeks: r.weeks.map(w => ({ monday: d10(w.monday)!, label: weekLabel(d10(w.monday)!), days: w.days, status: w.status })),
      day: { ...day, hours: workshopHours(day) },
      reportTo: r.head ? null : lead ? { name: lead.profile.name, phone: lead.profile.phone, role: `Build lead, ${departmentLabel(lead.department)}` } : r.job.pmUser ? { name: r.job.pmUser.name, phone: null, role: "Build PM" } : null,
      notes: r.notes,
      // Their own TWS rate (theirs to see; PSG never sees it)
      pay: { dayRate: r.profile.dayRate, weekRate: r.profile.weekRate },
      team: team.map(t => ({ name: t.profile.name, role: t.head ? `Build lead, ${departmentLabel(t.department)}` : departmentLabel(t.department) })),
    };
  }));
}
