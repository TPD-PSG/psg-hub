// Replacing TeamTrack, stage 5d (7 Dec 2026): crew ratings on the server. The PM (anyone with the Crew
// permission) rates from the booking; the crew chief rates their crew from the crew app's job page and
// sees only the ratings they gave. One rating per person per job per rater: rating again changes it.
// Staff picked onto a booking aren't rated here. Rules: lib/crewRatingCore.ts.
import { prisma } from "@/lib/prisma";
import { readPlan } from "@/lib/crewPlanCore";
import { chiefRole } from "@/lib/crewPickCore";
import { inPack } from "@/lib/crewInfoPackCore";
import { RATEABLE, averageOf, ratingLabel, readRating } from "@/lib/crewRatingCore";

const roleName = (content: ReturnType<typeof readPlan>, roleId: string) => content.roles.find(r => r.id === roleId)?.role ?? "Crew";

/** Everyone on a booking who can be rated, with every rating given on this job (for the Hub). */
export async function planRatings(planId: number) {
  const plan = await prisma.crewPlan.findUnique({ where: { id: planId }, select: { content: true } });
  if (!plan) return null;
  const content = readPlan(plan.content);
  const picks = await prisma.crewPlanPick.findMany({
    where: { planId, crewId: { not: null }, status: { in: RATEABLE } },
    select: { id: true, roleId: true, crewId: true, crew: { select: { name: true } }, ratings: { orderBy: { updatedAt: "desc" }, select: { id: true, score: true, note: true, byName: true, byKey: true, updatedAt: true } } },
    orderBy: { id: "asc" },
  });
  return picks.map(k => ({
    pickId: k.id, crewId: k.crewId!, name: k.crew?.name ?? "Crew", role: roleName(content, k.roleId),
    ratings: k.ratings.map(r => ({ id: r.id, score: r.score, label: ratingLabel(r.score), note: r.note, by: r.byName, byChief: r.byKey.startsWith("c"), at: r.updatedAt.toISOString(), byKey: r.byKey })),
  }));
}

async function save(pick: { id: number; planId: number; crewId: number }, byKey: string, byName: string, body: unknown) {
  const r = readRating(body);
  if ("error" in r) return r;
  await prisma.crewRating.upsert({
    where: { pickId_byKey: { pickId: pick.id, byKey } },
    create: { planId: pick.planId, pickId: pick.id, crewId: pick.crewId, byKey, byName, score: r.score, note: r.note },
    update: { score: r.score, note: r.note, byName },
  });
  return { ok: true as const };
}

/** The PM (Crew permission) rates someone on the booking. */
export async function rateFromHub(planId: number, pickId: number, user: { id: number; name: string | null }, body: unknown) {
  const k = await prisma.crewPlanPick.findFirst({ where: { id: pickId, planId, crewId: { not: null }, status: { in: RATEABLE } }, select: { id: true, planId: true, crewId: true } });
  if (!k) return { error: "Only people booked on this job can be rated" };
  return save({ ...k, crewId: k.crewId! }, `u${user.id}`, user.name || "PM", body);
}

/** The chief's own place on a job, if they're its crew chief (booked and sent). */
async function chiefPick(chiefCrewId: number, chiefPickId: number) {
  const k = await prisma.crewPlanPick.findFirst({
    where: { id: chiefPickId, crewId: chiefCrewId, plan: { isTemplate: false } },
    select: { id: true, planId: true, roleId: true, status: true, plan: { select: { content: true, status: true } } },
  });
  if (!k || !inPack(k.status) || k.plan.status === "cancelled") return null;
  const content = readPlan(k.plan.content);
  return chiefRole(content)?.id === k.roleId ? { ...k, content } : null;
}

/** For the crew chief's job page: their crew to rate, with only the ratings they gave. Null if not the chief. */
export async function chiefRatings(chiefCrewId: number, chiefPickId: number) {
  const c = await chiefPick(chiefCrewId, chiefPickId);
  if (!c) return null;
  const picks = await prisma.crewPlanPick.findMany({
    where: { planId: c.planId, crewId: { not: null, notIn: [chiefCrewId] }, status: { in: RATEABLE } },
    select: { id: true, roleId: true, crew: { select: { name: true } }, ratings: { where: { byKey: `c${chiefCrewId}` }, select: { score: true, note: true } } },
    orderBy: { id: "asc" },
  });
  return picks.map(k => ({ pickId: k.id, name: k.crew?.name ?? "Crew", role: roleName(c.content, k.roleId), mine: k.ratings[0] ?? null }));
}

/** The crew chief rates someone on their job. */
export async function rateFromChief(chief: { id: number; name: string }, chiefPickId: number, pickId: number, body: unknown) {
  const c = await chiefPick(chief.id, chiefPickId);
  if (!c) return { error: "Only the crew chief can rate the crew on this job", status: 403 };
  const k = await prisma.crewPlanPick.findFirst({ where: { id: pickId, planId: c.planId, crewId: { not: null, notIn: [chief.id] }, status: { in: RATEABLE } }, select: { id: true, planId: true, crewId: true } });
  if (!k) return { error: "Only people booked on this job can be rated", status: 400 };
  const r = await save({ ...k, crewId: k.crewId! }, `c${chief.id}`, `${chief.name} (crew chief)`, body);
  return "error" in r ? { ...r, status: 400 } : r;
}

/** Averages for the picker and the directory: crew id → {avg, count}. */
export async function ratingSummaries(crewIds: number[]) {
  const out = new Map<number, { avg: number | null; count: number; noRebook: number }>();
  if (!crewIds.length) return out;
  // Crew job ratings, and ratings from shows' close-downs (14 Dec 2026), with how many said don't book again
  const [rows, shows] = await Promise.all([
    prisma.crewRating.findMany({ where: { crewId: { in: crewIds } }, select: { crewId: true, score: true } }),
    prisma.showCrewRating.findMany({ where: { crewId: { in: crewIds } }, select: { crewId: true, score: true, rebook: true } }),
  ]);
  for (const id of crewIds) {
    const s = [...rows, ...shows].filter(r => r.crewId === id).map(r => r.score);
    if (s.length) out.set(id, { avg: averageOf(s), count: s.length, noRebook: shows.filter(r => r.crewId === id && r.rebook === "no").length });
  }
  return out;
}

/** Someone's ratings for their directory profile, newest first. */
export async function crewRatingList(crewId: number) {
  const rows = await prisma.crewRating.findMany({
    where: { crewId }, orderBy: { updatedAt: "desc" }, take: 100,
    select: { id: true, score: true, note: true, byName: true, updatedAt: true, plan: { select: { id: true, name: true } }, pick: { select: { roleId: true } } },
  });
  // Ratings from shows' close-downs too (14 Dec 2026), with "would we book them again"
  const shows = await prisma.showCrewRating.findMany({ where: { crewId }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, score: true, note: true, rebook: true, byName: true, updatedAt: true, production: { select: { id: true, name: true } } } });
  const list = [
    ...rows.map(r => ({ id: `j${r.id}`, score: r.score, label: ratingLabel(r.score), note: r.note, by: r.byName, at: r.updatedAt.toISOString(), job: r.plan.name, href: `/crew/bookings/${r.plan.id}`, rebook: null as string | null })),
    ...shows.map(r => ({ id: `s${r.id}`, score: r.score, label: ratingLabel(r.score), note: r.note, by: r.byName, at: r.updatedAt.toISOString(), job: r.production.name, href: `/productions/${r.production.id}?section=closedown`, rebook: r.rebook })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  return {
    avg: averageOf(list.map(r => r.score)), count: list.length,
    rebook: { yes: shows.filter(r => r.rebook === "yes").length, maybe: shows.filter(r => r.rebook === "maybe").length, no: shows.filter(r => r.rebook === "no").length },
    list,
  };
}
