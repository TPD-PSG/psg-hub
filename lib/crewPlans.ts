// Replacing TeamTrack, stage 2a (7 Dec 2026): crew bookings on the server. A booking (CrewPlan) is a
// job's crew plan with its details: linked show, hire or TWS build (its number is the job number),
// venue, company, PM and status. Templates are bookings marked isTemplate, with no dates. Anyone with
// the Crew area changes them (the proxy checks); Productions can look. Company limits apply.
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { myCompanyLimit, inScope } from "@/lib/companyScope";
import { rateFor } from "@/lib/crewPayCardCore";
import { positionKey } from "@/lib/crewBooking";
import { DEFAULT_SAFE, type SafeRules } from "@/lib/crewPayRules";
import { rateCard } from "@/lib/crewPayCard";
import { overnightUplift, safeRules } from "@/lib/crewPay";
import { parseContent as parseCoster } from "@/lib/staffingCosterServer";
import { fromCoster, fromCrewLines, mergeQuoteIntoPlan, planChecks, planSummary, readPlan, type PlanContent, type RoleRate } from "@/lib/crewPlanCore";
import { FILLS } from "@/lib/crewPickCore";
import { readDayIds } from "@/lib/crewAvailCore";
import { syncFreelancerPosQuietly } from "@/lib/freelancerPos";

export const PLAN_INCLUDE = {
  production: { select: { id: true, name: true, entityId: true, job: { select: { number: true } } } },
  hire: { select: { id: true, number: true, title: true, entityId: true } },
  job: { select: { id: true, number: true, title: true, entityId: true } },
  venue: { select: { id: true, name: true, city: true } },
  entity: { select: { id: true, name: true, shortName: true } },
  pm: { select: { id: true, name: true } },
  updatedBy: { select: { name: true } },
} as const;

type PlanRow = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;
export const loadPlan = (id: number) => prisma.crewPlan.findUnique({ where: { id }, include: PLAN_INCLUDE });

/** The company a booking belongs to: its own, else its show's, hire's or build's. */
export const planEntity = (p: Pick<PlanRow, "entityId" | "production" | "hire" | "job">) => p.entityId ?? p.hire?.entityId ?? p.job?.entityId ?? p.production?.entityId ?? null;
/** The job number: the hire's (CR- for a crew quote), the build's, or the show's job; else the booking's own CR- number. */
export const planNumber = (p: Pick<PlanRow, "production" | "hire" | "job" | "number">) => p.hire?.number ?? p.job?.number ?? p.production?.job?.number ?? p.number ?? null;

/** The rate card as role rates, keyed by position (trimmed, lower case), for the page's live summary. */
export async function rateMap(): Promise<Record<string, RoleRate>> {
  const card = await rateCard();
  const out: Record<string, RoleRate> = {};
  for (const c of card) {
    const r = rateFor(c.position, [], card);
    if (r) out[positionKey(c.position)] = { dayRate: r.dayRate, halfDayRate: r.halfDayRate, overtimeAfter: r.overtimeAfter, overtimeRate: r.overtimeRate, hourRate: r.hourRate, minHours: r.minHours, position: c.position, workerType: c.workerType,
      charge: { chargeUnit: c.chargeUnit, chargeRate: c.chargeRate, chargeHalfDayRate: c.chargeHalfDayRate, chargeHours: c.chargeHours } };
  }
  return out;
}

/** Day rates and the rest for each role, from the rate card (own rates come in when people are picked). */
export async function roleRates() {
  const map = await rateMap();
  return (role: string): RoleRate | null => map[positionKey(role)] ?? null;
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

const readGaps = (raw: string | null) => { try { const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? (v as { role: string; date: string | null }[]) : []; } catch { return []; } };

export function planView(p: PlanRow, rates: (role: string) => RoleRate | null, uplift = 0, safe: SafeRules = DEFAULT_SAFE) {
  const content = readPlan(p.content);
  const dates = content.days.map(d => d.date).filter(Boolean) as string[];
  return {
    id: p.id, name: p.name, status: p.status, isTemplate: p.isTemplate, number: planNumber(p),
    production: p.production ? { id: p.production.id, name: p.production.name } : null,
    hire: p.hire ? { id: p.hire.id, number: p.hire.number, title: p.hire.title } : null,
    job: p.job ? { id: p.job.id, number: p.job.number, title: p.job.title } : null,
    venue: p.venue, venueText: p.venueText, entity: p.entity, pm: p.pm,
    notes: p.notes, wear: p.wear, briefing: p.briefing ?? null, quoted: p.quoted, startedFrom: p.startedFrom,
    quoteGaps: readGaps(p.quoteGaps), // on the booking with people on it, but off its crew quote (11 Dec 2026)
    content, summary: planSummary(content, rates, p.quoted, uplift, safe), checks: planChecks(content, safe),
    firstDay: dates[0] ?? null, lastDay: dates[dates.length - 1] ?? null,
    updatedAt: p.updatedAt.toISOString(), updatedBy: p.updatedBy?.name ?? null,
  };
}

/** Who's signed in (0 if nobody), for "the booking's PM can always see it". */
async function meId() {
  const session = await auth();
  return Number((session?.user as { id?: string } | undefined)?.id) || 0;
}

/** Bookings the signed-in person can see (company limits, plus any they're the PM of: 9 Dec 2026),
 *  newest first; and the templates. */
export async function listPlans() {
  const [limit, me] = await Promise.all([myCompanyLimit(), meId()]);
  const [rows, rates, uplift, safe] = await Promise.all([prisma.crewPlan.findMany({ include: PLAN_INCLUDE, orderBy: { updatedAt: "desc" }, take: 500 }), roleRates(), overnightUplift(), safeRules()]);
  const seen = rows.filter(p => p.isTemplate || inScope(limit, planEntity(p)) || (me > 0 && p.pm?.id === me));
  const views = seen.map(p => planView(p, rates, uplift, safe));
  const strip = (v: ReturnType<typeof planView>) => { const o: Partial<typeof v> = { ...v }; delete o.content; delete o.checks; return { ...o, warnings: v.checks.length }; };
  return { plans: views.filter(v => !v.isTemplate).map(strip), templates: views.filter(v => v.isTemplate).map(v => ({ id: v.id, name: v.name, days: v.content.days.length, roles: v.content.roles.length })) };
}

/** Can the signed-in person see this booking? Its PM always can, whichever company it's for. */
export async function planInScope(p: PlanRow) {
  if (p.isTemplate || inScope(await myCompanyLimit(), planEntity(p))) return true;
  const me = await meId();
  return me > 0 && p.pm?.id === me;
}

/** Where a new booking can start from: a show's signed-off coster or a confirmed hire's crew lines, with what was quoted. */
export async function quoteStart(kind: "coster" | "hire", id: number, opts: { early?: boolean } = {}): Promise<{ content: PlanContent; quoted: number; productionId?: number; hireId?: number; name: string; entityId: number | null; venueId: number | null; venueText?: string | null } | { error: string }> {
  if (kind === "coster") {
    const c = await prisma.staffingCoster.findUnique({ where: { id }, select: { status: true, content: true, signedTotal: true, name: true, productionId: true, production: { select: { name: true, entityId: true, venueId: true } } } });
    if (!c) return { error: "That staffing coster isn't there" };
    if (c.status !== "signed_off") return { error: "Only a signed-off staffing coster can start a booking" };
    const content = fromCoster(parseCoster(c.content));
    if (!content.days.length) return { error: "That coster has no dated days" };
    return { content, quoted: c.signedTotal ?? 0, productionId: c.productionId, name: `${c.production.name} – ${c.name}`, entityId: c.production.entityId, venueId: c.production.venueId };
  }
  const h = await prisma.rentalHire.findUnique({
    where: { id },
    select: { status: true, number: true, title: true, entityId: true, outDate: true, deliveryTo: true, sections: { select: { id: true, outDate: true } }, charges: { where: { crewRole: { not: null } }, select: { crewRole: true, crewPeople: true, crewDays: true, crewDate: true, crewStart: true, crewEnd: true, sectionId: true, unitPrice: true, quantity: true } } },
  });
  if (!h) return { error: "That hire isn't there" };
  if (!["confirmed", "out"].includes(h.status) && !(opts.early && h.status === "quote")) return { error: "Only a confirmed hire's crew lines can start a booking" };
  if (!h.charges.length) return { error: "That hire has no crew lines" };
  const lines = h.charges.map(c => {
    const sec = c.sectionId != null ? h.sections.find(s => s.id === c.sectionId) : null;
    return { role: c.crewRole!, people: c.crewPeople ?? 1, days: c.crewDays ?? 1, first: day(c.crewDate ?? sec?.outDate ?? h.outDate)!, call: c.crewStart, end: c.crewEnd };
  });
  const quoted = Math.round(h.charges.reduce((s, c) => s + c.unitPrice * c.quantity, 0) * 100) / 100;
  return { content: fromCrewLines(lines), quoted, hireId: id, name: `${h.number} ${h.title}`, entityId: h.entityId, ...(await venueFromSite(h.deliveryTo)) };
}

/**
 * The hire's "Venue / site" as the booking's venue (11 Dec 2026, Toby: it wasn't coming over). Picked from
 * Venues it starts with the venue's name, so a venue of that name (the one whose town or postcode is in the
 * text, when there are several) is linked; otherwise the text itself goes in as the venue.
 */
export async function venueFromSite(site: string | null | undefined): Promise<{ venueId: number | null; venueText: string | null }> {
  const text = (site ?? "").trim();
  if (!text) return { venueId: null, venueText: null };
  const first = text.split(/\n/)[0].trim();
  const named = await prisma.venue.findMany({ where: { name: first }, select: { id: true, city: true, postcode: true } });
  const all = named.length ? named : (await prisma.venue.findMany({ select: { id: true, name: true, city: true, postcode: true }, take: 5000 })).filter(v => v.name.trim().toLowerCase() === first.toLowerCase());
  const low = text.toLowerCase();
  const fits = all.length > 1 ? all.filter(v => (v.postcode && low.includes(v.postcode.toLowerCase())) || (v.city && low.includes(v.city.toLowerCase()))) : all;
  if (fits.length === 1) return { venueId: fits[0].id, venueText: null };
  return { venueId: null, venueText: text.split(/\n/).map(l => l.trim()).filter(Boolean).join(", ").slice(0, 200) };
}

/**
 * Confirming a crew quote (8 Dec 2026, Toby): its crew lines start a booking in Crew › Bookings on their
 * own, at Quote (nobody's told), linked to the hire. Only once: a hire that already has a booking keeps
 * it, and a hire with no crew lines gets none. Returns the new booking's id, or null.
 * 11 Dec 2026: `early` sends a crew quote over before it's confirmed (Send to Crew bookings), so people
 * can be pencilled. Confirming later sets that booking to Confirmed (`confirmed` in the result).
 */
export async function bookingFromHire(hireId: number, userId: number | null, opts: { early?: boolean } = {}): Promise<number | null> {
  return (await bookingForHire(hireId, userId, opts)).id;
}
export async function bookingForHire(hireId: number, userId: number | null, opts: { early?: boolean } = {}): Promise<{ id: number | null; confirmed: boolean; error?: string }> {
  const had = await prisma.crewPlan.findFirst({ where: { hireId, isTemplate: false }, orderBy: { id: "asc" }, select: { id: true, status: true } });
  if (had) {
    if (opts.early) return { id: had.id, confirmed: false };
    await syncBookingsFromHire(hireId, userId);
    if (had.status === "quote" || had.status === "pencil") {
      await prisma.crewPlan.update({ where: { id: had.id }, data: { status: "confirmed", updatedById: userId || null } });
      return { id: had.id, confirmed: true };
    }
    return { id: null, confirmed: false };
  }
  const q = await quoteStart("hire", hireId, opts);
  if ("error" in q) return { id: null, confirmed: false, error: q.error };
  const made = await prisma.crewPlan.create({
    data: {
      name: q.name.slice(0, 120), content: JSON.stringify(q.content), quoted: q.quoted,
      startedFrom: opts.early ? "the crew quote, before it was confirmed (it follows the quote's changes)" : "the confirmed quote's crew lines (made when it was confirmed)",
      status: "quote", hireId, entityId: q.entityId, venueId: q.venueId, venueText: q.venueText ?? null, pmId: userId || null, createdById: userId || null, updatedById: userId || null,
    },
  });
  return { id: made.id, confirmed: false };
}

/**
 * The crew quote changed (11 Dec 2026, Toby): its booking follows it, quietly (people hear when someone
 * presses Send). Days, roles, numbers, times, the quoted total and a blank venue come from the quote; a
 * role and day someone is still on stays and is listed in quoteGaps. A cancelled booking is left alone.
 */
export async function syncBookingsFromHire(hireId: number, userId: number | null) {
  const plans = await prisma.crewPlan.findMany({ where: { hireId, isTemplate: false, status: { not: "cancelled" } }, select: { id: true, content: true, venueId: true, venueText: true } });
  if (!plans.length) return;
  const q = await quoteStart("hire", hireId, { early: true });
  if ("error" in q) return;
  for (const p of plans) {
    const picks = await prisma.crewPlanPick.findMany({ where: { planId: p.id, status: { in: FILLS } }, select: { roleId: true, dayIds: true } });
    const held = picks.map(k => ({ roleId: k.roleId, dayIds: readDayIds(k.dayIds) }));
    const { content, gone } = mergeQuoteIntoPlan(readPlan(p.content), q.content, held);
    const venue = !p.venueId && !p.venueText?.trim() ? { venueId: q.venueId, venueText: q.venueText ?? null } : {};
    await prisma.crewPlan.update({ where: { id: p.id }, data: { content: JSON.stringify(content), quoted: q.quoted, quoteGaps: gone.length ? JSON.stringify(gone) : null, ...venue, updatedById: userId || null } });
    await syncFreelancerPosQuietly(p.id);
  }
}

/** The crew quote was cancelled: so is its booking (11 Dec 2026). People on it are released and told from the booking, as now. */
export async function cancelBookingsForHire(hireId: number, userId: number | null) {
  await prisma.crewPlan.updateMany({ where: { hireId, isTemplate: false, status: { not: "cancelled" } }, data: { status: "cancelled", updatedById: userId || null } });
}

/** What the details form can pick from: shows, confirmed hires, builds, venues, companies and PMs. */
export async function planOptions() {
  const limit = await myCompanyLimit();
  const ent = limit === null ? {} : { entityId: { in: limit } };
  const [productions, hires, jobs, venues, entities, pms, costers] = await Promise.all([
    prisma.production.findMany({ where: { ...ent, archived: false }, select: { id: true, name: true, entityId: true, venueId: true }, orderBy: { name: "asc" }, take: 300 }),
    prisma.rentalHire.findMany({ where: { ...ent, status: { in: ["quote", "confirmed", "out"] } }, select: { id: true, number: true, title: true, status: true, entityId: true }, orderBy: { outDate: "desc" }, take: 300 }),
    prisma.job.findMany({ where: { ...ent, productionId: null }, select: { id: true, number: true, title: true, entityId: true }, orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.venue.findMany({ select: { id: true, name: true, city: true }, orderBy: { name: "asc" }, take: 2000 }),
    prisma.entity.findMany({ where: limit === null ? {} : { id: { in: limit } }, select: { id: true, name: true, shortName: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.staffingCoster.findMany({ where: { status: "signed_off", production: ent }, select: { id: true, name: true, production: { select: { name: true } } }, orderBy: { updatedAt: "desc" }, take: 200 }),
  ]);
  return {
    productions, jobs, venues, entities, pms,
    hires: hires.map(h => ({ id: h.id, label: `${h.number} ${h.title}`, status: h.status, entityId: h.entityId })),
    costers: costers.map(c => ({ id: c.id, label: `${c.production.name} – ${c.name}` })),
  };
}
