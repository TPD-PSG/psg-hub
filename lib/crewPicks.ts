// Replacing TeamTrack, stage 2b (7 Dec 2026): picking people for a crew booking and sending it, on the
// server. The picker shows who does the role, whose tickets are in date, who can't work and who's
// busy elsewhere (warn, never block). Sending emails them a private link (and tells their Hub login),
// and every message goes in the booking's sent log. When someone says they can't do it, the place
// opens again and the booking's PM is told.
import { stayLine } from "@/lib/crewStayCore";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { notify } from "@/lib/clientPortal";
import { crewItems, staffItems } from "@/lib/plannerServer";
import { loadPlan, planInScope } from "@/lib/crewPlans";
import { readSkills } from "@/lib/crewCore";
import { ratingSummaries } from "@/lib/crewRatings";
import { cellKey, readPlan, type PlanContent } from "@/lib/crewPlanCore";
import { readDayIds, readFree, type AvailView } from "@/lib/crewAvailCore";
import { BUSY, FILLS, blockedDates, chiefRole, datesOf, doesRole, outOfDate, places, readIds, roleDays, type PickStatus } from "@/lib/crewPickCore";

/** A booking (not a template) the signed-in person can see, from the route's id. */
export async function findPlan(ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  const p = Number.isInteger(id) ? await loadPlan(id) : null;
  return p && !p.isTemplate && (await planInScope(p)) ? p : null;
}

export const newPickToken = () => crypto.randomBytes(24).toString("base64url");
const ORIGIN = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export const PICK_INCLUDE = {
  crew: { select: { id: true, name: true, email: true, phone: true, workerType: true, discipline: true, userId: true } },
  user: { select: { id: true, name: true, email: true } },
} as const;
type PickRow = NonNullable<Awaited<ReturnType<typeof loadPick>>>;
export const loadPick = (id: number) => prisma.crewPlanPick.findUnique({ where: { id }, include: PICK_INCLUDE });

export const pickName = (k: { crew: { name: string } | null; user: { name: string | null; email: string } | null }) => k.crew?.name ?? k.user?.name ?? k.user?.email ?? "Someone";
export const pickType = (k: { crew: { workerType: string } | null; userId: number | null }) => (k.userId ? "staff" : k.crew?.workerType === "crew" ? "crew" : "freelancer");

export function pickView(k: PickRow) {
  return {
    id: k.id, roleId: k.roleId, crewId: k.crewId, userId: k.userId, name: pickName(k), type: pickType(k),
    phone: k.crew?.phone ?? null, email: k.crew?.email ?? k.user?.email ?? null,
    dayIds: readIds(k.dayIds), status: k.status, hotel: k.hotel, hotelNote: k.hotelNote,
    toldAt: k.toldAt?.toISOString() ?? null, answer: k.answer, answeredAt: k.answeredAt?.toISOString() ?? null, reply: k.reply, token: k.token,
  };
}

/** Everything on the Pick people and Send steps: the picks, open places, the crew chief and the sent log. */
export async function peopleView(planId: number, content: PlanContent) {
  const [picks, pos, messages] = await Promise.all([
    prisma.crewPlanPick.findMany({ where: { planId }, include: PICK_INCLUDE, orderBy: { id: "asc" } }),
    // Freelancers' POs on this booking (Send for PO, 8 Dec 2026)
    prisma.purchaseOrder.findMany({ where: { crewPlanId: planId, status: { not: "cancelled" } }, select: { crewId: true, number: true, status: true, sentBackNote: true } }),
    prisma.crewPlanMessage.findMany({ where: { planId }, orderBy: { sentAt: "desc" }, take: 200, include: { by: { select: { name: true } }, pick: { select: { crew: { select: { name: true } }, user: { select: { name: true, email: true } } } } } }),
  ]);
  const views = picks.map(pickView);
  const chiefId = chiefRole(content)?.id; // only a job that needs a crew chief has one (8 Dec 2026)
  const chief = chiefId ? views.find(v => v.roleId === chiefId && FILLS.includes(v.status as PickStatus)) ?? null : null;
  return {
    pos: pos.filter(x => x.crewId).map(x => ({ crewId: x.crewId!, number: x.number, status: x.status, sentBack: x.status === "draft" ? x.sentBackNote : null })),
    picks: views, places: places(content, views), needsChief: !!chiefId, chief: chief ? { name: chief.name, phone: chief.phone } : null,
    messages: messages.map(m => ({ id: m.id, kind: m.kind, channel: m.channel, to: m.toText, subject: m.subject, sentAt: m.sentAt.toISOString(), by: m.by?.name ?? null, who: m.pick ? pickName(m.pick) : null })),
  };
}

/** Busy days elsewhere for the picker and the warning: every company's work counts, only the labels show. */
async function busyDates(who: { crewId?: number; userId?: number }, dates: string[], planId: number) {
  if (!dates.length) return [] as { date: string; label: string }[];
  const from = dates[0], to = dates[dates.length - 1];
  const items = who.crewId ? (await crewItems([who.crewId], from, to, null)).get(who.crewId) ?? [] : who.userId ? (await staffItems([who.userId], from, to, null)).get(who.userId) ?? [] : [];
  const out: { date: string; label: string }[] = [];
  for (const it of items) {
    if (it.group === `cp${planId}`) continue; // this booking itself
    for (const d of dates) if ((it.days ? it.days.includes(d) : it.from <= d && d <= it.to)) out.push({ date: d, label: it.kind === "leave" ? `${it.label}${it.pending ? " (waiting)" : ""}` : it.label });
  }
  return out;
}

export type Candidate = {
  kind: "crew" | "staff"; id: number; name: string; type: string; discipline: string | null;
  doesRole: boolean; expired: string[]; cantWork: string[]; busy: { date: string; label: string }[]; picked: boolean; free: boolean;
  rating?: { avg: number | null; count: number; noRebook?: number } | null; // stage 5d: their average rating; noRebook: shows that said don't book again
  skill?: { level: number; ok: boolean } | null; // skill ratings part B: their rating on the role's skill
  avail?: AvailView | null; // availability checks (8 Dec 2026): asked if they're free, and what they said
};

/** Who could fill a role: the crew directory (and staff for a staff role), best first. */
export async function candidates(plan: { id: number; content: string }, roleId: string): Promise<{ role: string; days: string[]; people: Candidate[]; needs?: { skill: string; min: number } | null } | null> {
  const content = readPlan(plan.content);
  const role = content.roles.find(r => r.id === roleId);
  if (!role) return null;
  const dates = datesOf(content, roleDays(content, roleId)).sort();
  const lastDay = dates[dates.length - 1] ?? null, firstDay = dates[0] ?? null;
  const picked = await prisma.crewPlanPick.findMany({ where: { planId: plan.id, roleId, status: { in: FILLS } }, select: { crewId: true, userId: true } });
  const span = firstDay && lastDay ? { startDate: { lte: new Date(`${lastDay}T00:00:00Z`) }, endDate: { gte: new Date(`${firstDay}T00:00:00Z`) } } : null;
  const [crew, staff, crewBusy, staffBusy] = await Promise.all([
    prisma.crew.findMany({
      where: { worksFor: { in: ["psg", "both"] } },
      select: { id: true, name: true, discipline: true, skills: true, workerType: true, insuranceExpiry: true, qualifications: { select: { title: true, expiresAt: true } }, unavailable: span ? { where: span, select: { startDate: true, endDate: true } } : { take: 0, select: { startDate: true, endDate: true } } },
      orderBy: { name: "asc" }, take: 2000,
    }),
    role.type === "staff" ? prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    firstDay && lastDay ? crewItems(null, firstDay, lastDay, null) : Promise.resolve(new Map()),
    firstDay && lastDay && role.type === "staff" ? staffItems(null, firstDay, lastDay, null) : Promise.resolve(new Map()),
  ]);
  const ratings = await ratingSummaries(crew.map(c => c.id));
  // Availability checks: who's been asked about this role, and what they said (as dates)
  const asks = new Map((await prisma.crewAvailAsk.findMany({ where: { planId: plan.id, roleId }, select: { crewId: true, dayIds: true, freeDayIds: true, answeredAt: true, note: true, sentAt: true } })).map(a => {
    const free = readFree(a.freeDayIds);
    return [a.crewId, { asked: datesOf(content, readDayIds(a.dayIds)).sort(), free: free == null ? null : datesOf(content, free).sort(), answeredAt: a.answeredAt?.toISOString() ?? null, note: a.note, sentAt: a.sentAt.toISOString() } satisfies AvailView];
  }));
  // Skill ratings part B: the role's skill and everyone's level on it
  const needSkill = role.skillId ? await prisma.skill.findUnique({ where: { id: role.skillId }, select: { name: true } }) : null;
  const min = role.minLevel ?? 1;
  const lv = needSkill ? new Map((await prisma.crewSkillLevel.findMany({ where: { skillId: role.skillId! }, select: { crewId: true, level: true } })).map(l => [l.crewId, l.level])) : null;
  const busyOn = (items: { group: string; kind: string; label: string; pending?: boolean; days?: string[] | null; from: string; to: string }[] | undefined) => {
    const out: { date: string; label: string }[] = [];
    for (const it of items ?? []) {
      if (it.group === `cp${plan.id}`) continue;
      for (const d of dates) if (it.days ? it.days.includes(d) : it.from <= d && d <= it.to) out.push({ date: d, label: it.kind === "leave" ? `${it.label}${it.pending ? " (waiting)" : ""}` : it.label });
    }
    return out;
  };
  const people: Candidate[] = [
    ...crew.map(c => {
      const expired = outOfDate(lastDay, c.qualifications, c.insuranceExpiry, true); // insurance is needed from everyone (8 Dec 2026)
      const cantWork = blockedDates(dates, c.unavailable), busy = busyOn(crewBusy.get(c.id));
      const does = doesRole(role.role, c.discipline, readSkills(c.skills));
      return { kind: "crew" as const, id: c.id, name: c.name, type: c.workerType, discipline: c.discipline, doesRole: does, expired, cantWork, busy, picked: picked.some(p => p.crewId === c.id), free: !cantWork.length && !busy.length, rating: ratings.get(c.id) ?? null,
        skill: lv ? { level: lv.get(c.id) ?? 0, ok: (lv.get(c.id) ?? 0) >= min } : null, avail: asks.get(c.id) ?? null };
    }),
    ...staff.map(u => {
      const busy = busyOn(staffBusy.get(u.id));
      return { kind: "staff" as const, id: u.id, name: u.name ?? u.email, type: "staff", discipline: "Staff", doesRole: true, expired: [], cantWork: [], busy, picked: picked.some(p => p.userId === u.id), free: !busy.length };
    }),
  ];
  const saidNo = (c: Candidate) => !!c.avail?.free && c.avail.free.length === 0; // answered: can't do any of the days
  const score = (c: Candidate) => (c.skill && !c.skill.ok ? 16 : 0) + (c.picked ? 8 : 0) + (c.free && !saidNo(c) ? 0 : 4) + (c.doesRole ? 0 : 2) + (c.expired.length ? 1 : 0);
  people.sort((a, b) => score(a) - score(b) || (role.type === a.type ? 0 : 1) - (role.type === b.type ? 0 : 1) || a.name.localeCompare(b.name));
  // Higher-rated first among equals when the role needs a skill
  if (lv) people.sort((a, b) => score(a) - score(b) || (b.skill?.level ?? 0) - (a.skill?.level ?? 0) || (role.type === a.type ? 0 : 1) - (role.type === b.type ? 0 : 1) || a.name.localeCompare(b.name));
  return { role: role.role, days: dates, people, needs: needSkill ? { skill: needSkill.name, min } : null };
}

/** The warning before picking someone who can't work or is busy: null when all's clear. */
export async function pickWarning(who: { crewId?: number; userId?: number }, content: PlanContent, dayIds: string[], planId: number) {
  const dates = datesOf(content, dayIds).sort();
  const busy = await busyDates(who, dates, planId);
  const blocks = who.crewId ? await prisma.crewUnavailable.findMany({ where: { crewId: who.crewId }, select: { startDate: true, endDate: true } }) : [];
  const cant = blockedDates(dates, blocks);
  const parts = [
    ...cant.map(d => `can't work ${dayWords(d)}`),
    ...[...new Set(busy.map(b => b.label))].map(l => `is on ${l} (${busy.filter(b => b.label === l).map(b => dayWords(b.date)).join(", ")})`),
  ];
  return parts.length ? parts : null;
}

type PlanForMail = { id: number; name: string; wear: string | null; notes: string | null; venue: { name: string; city: string | null } | null; venueText: string | null; pmId: number | null; content: string };

/** The days, times and role of a pick, as lines for a message. */
export function pickLines(content: PlanContent, roleId: string, dayIds: string[]) {
  return content.days.filter(d => dayIds.includes(d.id)).map(d => {
    const c = content.cells[cellKey(roleId, d.id)];
    const t = c?.call ? `${c.call}${c.end ? `–${c.end}` : ""}${c.split?.call ? `, then ${c.split.call}–${c.split.end ?? ""}` : ""}` : "times to follow";
    return `${d.date ? dayWords(d.date) : "Day"}${d.label ? ` (${d.label})` : ""}: ${t}`;
  });
}

const SUBJECT = { pencil: "Pencilled", confirmed: "You're booked", changed: "Changes", released: "Change of plan" } as const;
export type TellKind = keyof typeof SUBJECT;

/**
 * Tell someone about their place on a booking: an email with their link (when there's an address and
 * the Hub can send) and a notification on their Hub login. Logged in the booking's sent log either way.
 */
export async function tellPick(kind: TellKind, k: PickRow, plan: PlanForMail, byId: number | null) {
  const content = readPlan(plan.content);
  const role = content.roles.find(r => r.id === k.roleId)?.role ?? "Crew";
  const dayIds = readIds(k.dayIds), dates = datesOf(content, dayIds).sort();
  const when = dates.length ? (dates.length === 1 ? dayWords(dates[0]) : `${dayWords(dates[0])} to ${dayWords(dates[dates.length - 1])}`) : "";
  const subject = `${SUBJECT[kind]}: ${role}, ${plan.name}${when ? `, ${when}` : ""}`;
  const where = plan.venue ? `${plan.venue.name}${plan.venue.city ? `, ${plan.venue.city}` : ""}` : plan.venueText;
  const line = kind === "pencil" ? "We'd like to pencil you in for this. Can you hold these dates? Tap the button to say yes, or tell us if you can't."
    : kind === "confirmed" ? "You're booked for this. Please tap the button to accept, or tell us if you can't do it."
      : kind === "changed" ? "Something has changed on this job. The latest is below and on your link."
        : "We no longer need you for this one. Sorry for the change, and thank you.";
  const link = `${ORIGIN()}/crew-booking/${k.token}`;
  const name = pickName(k), email = k.crew?.email ?? k.user?.email ?? null;
  let emailed = false;
  if (email && mailConfigured() && !k.userId) {
    // Their own hotel stays (accommodation, 8 Dec 2026): hotel, dates, ref, breakfast, van parking, address
    const stays = kind === "released" ? [] : await (await import("@/lib/crewStays")).myStays(k.id);
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px">
      <p>Hi ${esc(name.split(/\s+/)[0])},</p><p>${esc(line)}</p>
      <table style="border-collapse:collapse;margin:12px 0">${([["Job", role], ["For", plan.name], where ? ["Where", where] : null, plan.wear ? ["Wear", plan.wear] : null, ...stays.map(x => ["Hotel", [stayLine(x), x.address].filter(Boolean).join(". ")] as [string, string])] as ([string, string] | null)[]).filter(Boolean).map(r => `<tr><td style="padding:4px 12px 4px 0;color:#5f626a">${esc(r![0])}</td><td style="padding:4px 0;font-weight:bold">${esc(r![1])}</td></tr>`).join("")}</table>
      ${kind !== "released" ? `<ul style="margin:0 0 12px;padding-left:18px">${pickLines(content, k.roleId, dayIds).map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
      ${kind !== "released" && plan.notes ? `<p style="white-space:pre-wrap">${esc(plan.notes)}</p>` : ""}
      <p><a href="${link}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${kind === "released" ? "See the details" : kind === "changed" ? "See what's changed" : kind === "pencil" ? "Say if you can hold the dates" : "Accept the booking"}</a></p>
      <p style="color:#5f626a;font-size:12px">Production Solutions Group. This link is just for you.</p></div>`;
    try { await sendEmail({ to: email, subject, html }); emailed = true; } catch (e) { console.error("[crew bookings] email", e instanceof Error ? e.message : e); }
  }
  const loginId = k.userId ?? k.crew?.userId ?? null;
  if (loginId) await notify([loginId], { title: subject, body: when || null, link: `/crew-booking/${k.token}`, kind: "crew_booking" }).catch(() => null);
  const channel = emailed && loginId ? "email+hub" : emailed ? "email" : loginId ? "hub" : "none";
  await prisma.crewPlanMessage.create({ data: { planId: plan.id, pickId: k.id, kind, channel, toText: emailed ? `${name} <${email}>` : name, subject, byId } });
  return channel;
}

/** Tell the booking's PM (or whoever made it) when someone answers. */
export async function tellPm(plan: { id: number; name: string; pmId: number | null; createdById: number | null }, k: PickRow, answer: "accepted" | "declined", reply: string | null, role: string) {
  const to = plan.pmId ?? plan.createdById;
  const name = pickName(k);
  const subject = answer === "declined" ? `${name} can't do ${role} on ${plan.name}: the place is open again` : `${name} accepted ${role} on ${plan.name}`;
  if (to) await notify([to], { kind: "crew_booking_answered", title: subject, body: reply, link: `/crew/bookings/${plan.id}#people` }).catch(() => null);
  await prisma.crewPlanMessage.create({ data: { planId: plan.id, pickId: k.id, kind: answer, channel: to ? "hub" : "none", toText: `From ${name}`, subject } });
}

export { BUSY };
